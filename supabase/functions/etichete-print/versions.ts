import { seniorSqlAll } from '../_shared/senior.ts';
import { pickVersions } from '../_shared/recipeCaseRules.ts';
import { loadHorecaGroups } from '../_shared/horecaGroupConfig.ts';
import { createHorecaClientLookup } from '../_shared/horecaRules.ts';
import { labelSnapshot, labelChange, nextLabelFingerprint, labelVersionState, labelQuantityBalance, labelPartner } from '../_shared/labelPrintRules.ts';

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
  const labels = new Map<string, string>();
  for (let i = 0; i < codes.length; i += 60) {
    const literals = codes.slice(i, i + 60).map(c => `N'${c.replace(/'/g, "''")}'`).join(',');
    const rows = await seniorSqlAll(cloud, `SELECT v.ArticolId pa,p.Cod pcode,p.Denumire pname,v.PKArticoleCompuseHVersiuni vid,CAST(v.Cantitate AS float) vq,CAST(v.IsImplicit AS int) impl,CONVERT(char(10),v.DataStart,120) ds,d.ArticolId id,a.Denumire name,CAST(d.Cantitate AS float) q,um.Cod um FROM dbo.DArticoleCompuseHVersiuni v WITH (NOLOCK) JOIN dbo.DArticoleCompuseD d WITH (NOLOCK) ON d.FKArticoleCompuseHVersiuni=v.PKArticoleCompuseHVersiuni JOIN dbo.D_Articole p WITH (NOLOCK) ON p.Articol_ID=v.ArticolId JOIN dbo.D_Articole a WITH (NOLOCK) ON a.Articol_ID=d.ArticolId LEFT JOIN dbo.D_Articole_UM um WITH (NOLOCK) ON um.UM_ID=d.UMId WHERE p.Cod IN (${literals}) AND v.IsActiv=1 AND d.ArticolId<>v.ArticolId AND ISNULL(d.IsProdusPrincipal,0)=0`, 'v.PKArticoleCompuseHVersiuni,d.ArticolId,d.Cantitate');
    for (const picked of pickVersions(rows).values()) {
      const names = [...new Set(picked.filter(r => /ETICHET/i.test(r.name)).map(r => r.name.trim()))].sort();
      labels.set(String(picked[0].pcode).trim(), names.join(' · '));
    }
  }
  const byProduct = new Map<string, string>();
  for (const id of ids) {
    const values = [...new Set(relevant.filter(m => m.produs_id === id).map(m => labels.get(String(m.cod_extern).trim()) || ''))];
    if (values.length === 1) byProduct.set(String(id), values[0]);
    else if (values.length > 1) byProduct.set(String(id), 'Mapare Senior ambiguă — verifică rețeta');
  }
  return byProduct;
}

export async function enrichOrders(legacy: any, cloud: any, orders: any[], oldMarks: Map<string, any>) {
  const [labels, config, clients] = await Promise.all([
    liveLabels(legacy, cloud, orders), loadHorecaGroups(cloud),
    pageAll(() => legacy.from('productie_clienti').select('id,nume_magazin,punct_livrare,nickname').order('id')),
  ]);
  const lookup = createHorecaClientLookup(clients, config.groups);
  const current = [];
  for (const order of orders) {
    const product = Array.isArray(order.productie_produse) ? order.productie_produse[0] : order.productie_produse;
    const snapshot = labelSnapshot({ ...order, eticheta: labels.get(String(order.produs_id)) || '', unitate_masura: product?.unitate_masura || 'buc' });
    const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(snapshot))))].map(n => n.toString(16).padStart(2, '0')).join('');
    current.push({ order, product, snapshot, hash });
  }
  const existing: any[] = [];
  for (let i = 0; i < orders.length; i += 100) existing.push(...await pageAll(() => cloud.from('etichete_comenzi_versiuni').select('*').in('comanda_id', orders.slice(i, i + 100).map(o => o.id)).order('creat_la').order('id')));
  // Reverting A→B→A is still a new change, never the old printed A.
  for (const c of current) {
    const last = existing.filter(v => v.comanda_id === c.order.id).at(-1);
    c.hash = nextLabelFingerprint(c.snapshot, c.hash, last);
  }
  const known = new Set(existing.map(v => `${v.comanda_id}|${v.amprenta}`));
  const inserts = current.filter(c => !known.has(`${c.order.id}|${c.hash}`)).map(c => {
    const old = existing.some(v => v.comanda_id === c.order.id) ? null : oldMarks.get(c.order.id);
    return { comanda_id: c.order.id, amprenta: c.hash, continut: c.snapshot, tiparita_la: old?.tiparita_la || null, tiparita_de: old?.tiparita_de || null, cantitate_tiparita: old ? snapshotQuantity(c.snapshot) : 0, ultima_tiparire_la: old?.tiparita_la || null };
  });
  for (let i = 0; i < inserts.length; i += 100) {
    const { error } = await cloud.from('etichete_comenzi_versiuni').upsert(inserts.slice(i, i + 100), { onConflict: 'comanda_id,amprenta', ignoreDuplicates: true });
    if (error) throw error;
  }
  const versions: any[] = [];
  for (let i = 0; i < orders.length; i += 100) versions.push(...await pageAll(() => cloud.from('etichete_comenzi_versiuni').select('*').in('comanda_id', orders.slice(i, i + 100).map(o => o.id)).order('creat_la').order('id')));
  return current.map(({ order, product, snapshot, hash }) => {
    const history = versions.filter(v => v.comanda_id === order.id);
    const latest = history.find(v => v.amprenta === hash)!;
    const { base, reference, changed } = labelVersionState(history, latest);
    const istoric = history.map(v => ({ id: v.id, cantitate: v.continut.cantitate, eticheta: v.continut.eticheta, tiparita_la: v.tiparita_la, tiparita_de: v.tiparita_de, cantitate_tiparita: Number(v.cantitate_tiparita || 0), ultima_tiparire_la: v.ultima_tiparire_la || v.tiparita_la }));
    const horecaGroup = lookup(order);
    const modification = changed ? {
      ...labelChange(reference.continut, snapshot), versiune_id: latest.id, tiparita: !!latest.tiparita_la,
      tiparita_la: latest.tiparita_la, tiparita_de: latest.tiparita_de,
      cantitate_tiparita: Number(latest.cantitate_tiparita || 0), ultima_tiparire_la: latest.ultima_tiparire_la || latest.tiparita_la,
      cantitate_anterioara: Number(reference.continut.cantitate || 0), cantitate_actuala: snapshot.cantitate,
      eticheta_anterioara: String(reference.continut.eticheta || ''), eticheta_actuala: snapshot.eticheta,
    } : null;
    return { id: order.id, comanda_id: order.id, numar_comanda: String(order.numar_comanda || ''), magazin: order.magazin, punct_livrare: order.punct_livrare, produs_id: order.produs_id, produs_nume: product?.nume || 'Produs neprecizat', unitate_masura: snapshot.unitate_masura, cantitate: snapshot.cantitate, baxare: order.baxare, status: order.status, data_productie: order.data_productie, eticheta: snapshot.eticheta, partener: labelPartner({ magazin: order.magazin, horeca_group: horecaGroup }), horeca_group: horecaGroup, versiune_id: base.id, tiparita: !!base.tiparita_la, tiparita_la: base.tiparita_la, tiparita_de: base.tiparita_de, cantitate_tiparita: Number(base.cantitate_tiparita || 0), ultima_tiparire_la: base.ultima_tiparire_la || base.tiparita_la, modificare: modification, istoric, bilant: labelQuantityBalance(istoric, snapshot) };
  }).filter(order => order.cantitate > 0 || order.tiparita || order.bilant.tiparite > 0);
}

function snapshotQuantity(snapshot: ReturnType<typeof labelSnapshot>) {
  return Math.max(0, Number(snapshot.cantitate) || 0);
}
