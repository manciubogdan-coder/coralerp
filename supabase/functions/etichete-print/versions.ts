import { seniorSqlAll } from '../_shared/senior.ts';
import { pickVersions } from '../_shared/recipeCaseRules.ts';
import { loadHorecaGroups } from '../_shared/horecaGroupConfig.ts';
import { createHorecaClientLookup } from '../_shared/horecaRules.ts';
import { recipeLabels, recipeLabelKind, alignLabelKinds, splitLegacyVersions, labelStream, type RecipeLabel } from './labelStreams.ts';
import { labelSnapshot, labelChange, nextLabelFingerprint, labelVersionState, labelQuantityBalance, labelPartner } from '../_shared/labelPrintRules.ts';
import { resolveStorePackaging } from '../_shared/packagingRules.ts';

export async function pageAll(make: () => any) {
  const rows: any[] = [];
  for (;;) {
    const { data, error } = await make().range(rows.length, rows.length + 999);
    if (error) throw error;
    if (!data?.length) return rows;
    rows.push(...data);
  }
}

export async function liveLabels(legacy: any, cloud: any, orders: any[]) {
  const mappings = await pageAll(() => legacy.from('erp_mapping_produse').select('id,produs_id,cod_extern').order('id'));
  const ids = new Set(orders.map(o => o.produs_id));
  const relevant = mappings.filter(m => ids.has(m.produs_id));
  const codes = [...new Set(relevant.map(m => String(m.cod_extern || '').trim()).filter(Boolean))];
  const labels = new Map<string, RecipeLabel[]>();
  for (let i = 0; i < codes.length; i += 60) {
    const literals = codes.slice(i, i + 60).map(c => `N'${c.replace(/'/g, "''")}'`).join(',');
    const rows = await seniorSqlAll(cloud, `SELECT v.ArticolId pa,p.Cod pcode,p.Denumire pname,v.PKArticoleCompuseHVersiuni vid,CAST(v.Cantitate AS float) vq,CAST(v.IsImplicit AS int) impl,CONVERT(char(10),v.DataStart,120) ds,d.ArticolId id,a.Denumire name,CAST(d.Cantitate AS float) q,um.Cod um FROM dbo.DArticoleCompuseHVersiuni v WITH (NOLOCK) JOIN dbo.DArticoleCompuseD d WITH (NOLOCK) ON d.FKArticoleCompuseHVersiuni=v.PKArticoleCompuseHVersiuni JOIN dbo.D_Articole p WITH (NOLOCK) ON p.Articol_ID=v.ArticolId JOIN dbo.D_Articole a WITH (NOLOCK) ON a.Articol_ID=d.ArticolId LEFT JOIN dbo.D_Articole_UM um WITH (NOLOCK) ON um.UM_ID=d.UMId WHERE p.Cod IN (${literals}) AND v.IsActiv=1 AND d.ArticolId<>v.ArticolId AND ISNULL(d.IsProdusPrincipal,0)=0`, 'v.PKArticoleCompuseHVersiuni,d.ArticolId,d.Cantitate');
    for (const picked of pickVersions(rows).values()) {
      labels.set(String(picked[0].pcode).trim(), recipeLabels(picked));
    }
  }
  alignLabelKinds(labels.values());
  const byProduct = new Map<string, RecipeLabel[]>();
  for (const id of ids) {
    const values = [...new Set(relevant.filter(m => m.produs_id === id).map(m => JSON.stringify(labels.get(String(m.cod_extern).trim()) || [])))];
    if (values.length === 1) byProduct.set(String(id), JSON.parse(values[0]));
    else if (values.length > 1) byProduct.set(String(id), [{ id: 'ambiguous', name: 'Mapare Senior ambiguă — verifică rețeta' }]);
  }
  return byProduct;
}

export async function enrichOrders(legacy: any, cloud: any, orders: any[], oldMarks: Map<string, any>) {
  const [labels, config, clients, packaging] = await Promise.all([
    liveLabels(legacy, cloud, orders), loadHorecaGroups(cloud),
    pageAll(() => legacy.from('productie_clienti').select('id,nume_magazin,punct_livrare,nickname').order('id')),
    pageAll(() => cloud.from('productie_baxare_magazine').select('produs_id,magazin_key,magazin,senior_units,manual_units').order('produs_id').order('magazin_key')),
  ]);
  const lookup = createHorecaClientLookup(clients, config.groups);
  const readVersions = async () => {
    const rows: any[] = [];
    for (let i = 0; i < orders.length; i += 100) rows.push(...await pageAll(() => cloud.from('etichete_comenzi_versiuni').select('*').in('comanda_id', orders.slice(i, i + 100).map(o => o.id)).order('creat_la').order('id')));
    return rows;
  };
  const saveVersions = async (rows: any[]) => {
    for (let i = 0; i < rows.length; i += 100) {
      const { error } = await cloud.from('etichete_comenzi_versiuni').upsert(rows.slice(i, i + 100), { onConflict: 'comanda_id,amprenta', ignoreDuplicates: true });
      if (error) throw error;
    }
  };
  let existing = await readVersions();
  const copies = orders.flatMap(order => splitLegacyVersions(existing.filter(v => v.comanda_id === order.id), labels.get(String(order.produs_id)) || []));
  if (copies.length) {
    const known = new Set(existing.map(v => `${v.comanda_id}|${v.amprenta}`));
    await saveVersions(copies.filter(v => !known.has(`${v.comanda_id}|${v.amprenta}`)));
    existing = await readVersions();
  }
  const current = [];
  for (const order of orders) {
    const product = Array.isArray(order.productie_produse) ? order.productie_produse[0] : order.productie_produse;
    const recipe = labels.get(String(order.produs_id)) || [];
    const streams = [...recipe];
    const past = existing.filter(v => v.comanda_id === order.id && v.continut.eticheta_id !== undefined);
    // Removed recipe labels retain their printed quantities as surplus, not hidden history.
    for (const v of past) if (!streams.some(l => l.id === v.continut.eticheta_id)) streams.push({ id: v.continut.eticheta_id, name: v.continut.eticheta });
    if (!streams.length) streams.push({ id: 'name:', name: '' });
    for (const label of streams) {
      const removed = !(label.id === 'name:' && recipe.length === 0) && !recipe.some(l => l.id === label.id);
      const snapshot = labelSnapshot({ ...order, baxare: resolveStorePackaging(order.produs_id, order.magazin, packaging) ?? order.baxare, cantitate: removed ? 0 : order.cantitate, eticheta: label.name, eticheta_id: label.id, unitate_masura: product?.unitate_masura || 'buc' });
      const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(snapshot))))].map(n => n.toString(16).padStart(2, '0')).join('');
      current.push({ order, product, snapshot, hash, label });
    }
  }
  // Reverting A→B→A is still a new change, never the old printed A.
  for (const c of current) {
    const last = labelStream(existing.filter(v => v.comanda_id === c.order.id), String(c.snapshot.eticheta_id)).at(-1);
    c.hash = nextLabelFingerprint(c.snapshot, c.hash, last);
  }
  const known = new Set(existing.map(v => `${v.comanda_id}|${v.amprenta}`));
  const inserts = current.filter(c => !known.has(`${c.order.id}|${c.hash}`)).map(c => {
    const old = existing.some(v => v.comanda_id === c.order.id) ? null : oldMarks.get(c.order.id);
    return { comanda_id: c.order.id, amprenta: c.hash, continut: c.snapshot, tiparita_la: old?.tiparita_la || null, tiparita_de: old?.tiparita_de || null, cantitate_tiparita: old ? snapshotQuantity(c.snapshot) : 0, ultima_tiparire_la: old?.tiparita_la || null };
  });
  await saveVersions(inserts);
  const versions = await readVersions();
  return current.map(({ order, product, snapshot, hash, label }) => {
    const history = labelStream(versions.filter(v => v.comanda_id === order.id), String(snapshot.eticheta_id));
    const latest = history.find(v => v.amprenta === hash)!;
    const { base, reference, changed } = labelVersionState(history, latest);
    const istoric = history.map(v => ({ id: v.id, cantitate: v.continut.cantitate, eticheta: v.continut.eticheta, baxare: v.continut.baxare, tiparita_la: v.tiparita_la, tiparita_de: v.tiparita_de, cantitate_tiparita: Number(v.cantitate_tiparita || 0), ultima_tiparire_la: v.ultima_tiparire_la || v.tiparita_la }));
    const horecaGroup = lookup(order);
    const modification = changed ? {
      ...labelChange(reference.continut, snapshot), versiune_id: latest.id, tiparita: !!latest.tiparita_la,
      tiparita_la: latest.tiparita_la, tiparita_de: latest.tiparita_de,
      cantitate_tiparita: Number(latest.cantitate_tiparita || 0), ultima_tiparire_la: latest.ultima_tiparire_la || latest.tiparita_la,
      cantitate_anterioara: Number(reference.continut.cantitate || 0), cantitate_actuala: snapshot.cantitate,
      eticheta_anterioara: String(reference.continut.eticheta || ''), eticheta_actuala: snapshot.eticheta,
    } : null;
    return { id: `${order.id}:${snapshot.eticheta_id}`, comanda_id: order.id, eticheta_id: snapshot.eticheta_id, numar_comanda: String(order.numar_comanda || ''), magazin: order.magazin, punct_livrare: order.punct_livrare, produs_id: order.produs_id, produs_nume: product?.nume || 'Produs neprecizat', unitate_masura: snapshot.unitate_masura, cantitate: snapshot.cantitate, baxare: snapshot.baxare, status: order.status, data_productie: order.data_productie, eticheta: snapshot.eticheta, tip_eticheta: label.kind || recipeLabelKind(label.name), etichete_per_bucata: label.perUnit ?? null, partener: labelPartner({ magazin: order.magazin, horeca_group: horecaGroup }), horeca_group: horecaGroup, versiune_id: base.id, tiparita: !!base.tiparita_la, tiparita_la: base.tiparita_la, tiparita_de: base.tiparita_de, cantitate_tiparita: Number(base.cantitate_tiparita || 0), ultima_tiparire_la: base.ultima_tiparire_la || base.tiparita_la, modificare: modification, istoric, bilant: labelQuantityBalance(istoric, snapshot) };
  }).filter(order => order.cantitate > 0 || order.tiparita || order.bilant.tiparite > 0);
}

function snapshotQuantity(snapshot: ReturnType<typeof labelSnapshot>) {
  return Math.max(0, Number(snapshot.cantitate) || 0);
}
