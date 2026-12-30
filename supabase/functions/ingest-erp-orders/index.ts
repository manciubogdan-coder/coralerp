// Edge function: ingest-erp-orders
// Primește avize din bridge-ul local Senior ERP și creează comenzi client.
// Autentificare: header X-Bridge-Token verificat față de SENIOR_ERP_BRIDGE_TOKEN.
// Notă: se conectează la LEGACY DB (unde trăiește restul aplicației).


// Acoperirea automată din stoc la import e oprită: comenzile rămân nefăcute
// până când operatorul confirmă că ia marfa din stoc (Picking).
const AUTO_STOCK = false;
// Regula proprietarului: orice comandă ștearsă sau anulată în Senior dispare din producție (ce s-a produs trece în restoc).
const CANCEL_UNLINKED_DELETED = true;
import { createClient } from "npm:@supabase/supabase-js@2";
import { applyInheritance, loadInheritanceCatalog, readAll } from '../_shared/productRecipes.ts';
import { packagingStoreKey, packagingUnits } from '../_shared/packagingRules.ts';
import { plannedQuantity } from '../_shared/erpQuantity.ts';
import { cancellationPatch, isErpCancellationApplied } from './cancellation.ts';
import { commandedRow, saveCommandedRows, type CommandedRow } from './commanded.ts';
import { canonicalOrders, customerOrderLinesSql } from './customerOrders.ts';
import { findCarton, expandCarton, type MixedCarton } from '../_shared/mixedCartons.ts';
import { cartonNameUnit } from './cartonUnit.ts';
import { findAbsorbPairs, applyAbsorb } from './absorb.ts';
import { applyVanished, existingOrdersSql, planVanished, safeNumber } from './vanished.ts';
import { loadHorecaRouting, reconcileHorecaRouting } from '../_shared/horecaRouting.ts';
import { loadHorecaGroups } from '../_shared/horecaGroupConfig.ts';

const LEGACY_URL = "https://mfcdlifjxxdrekzdatfb.supabase.co";
const LEGACY_ANON =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im1mY2RsaWZqeHhkcmVremRhdGZiIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NDQyMTg0MTMsImV4cCI6MjA1OTc5NDQxM30.P7molAFqPEpn4hwwEvKzYTEFHRlJhhvQ8GM29CqEDxk";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-bridge-token",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

interface AvizLine {
  resolved_product_id?: string;
  external_key?: string;
  baxare?: string | null;
  cod_produs: string;
  denumire_produs?: string;
  cantitate: number;
  cantitate_acceptata?: number | null; // "Acceptat" din Senior ERP (Cantitate_Disponibila)
  um?: string;
  observatie?: string;
}
interface Aviz {
  nr_aviz: string;
  data_aviz: string; // ISO date
  cod_magazin?: string;
  nume_magazin: string;
  observatie?: string;
  linii: AvizLine[];
}
interface Payload {
  bridge_version?: string;
  bridge_host?: string;
  avize: Aviz[];
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

/**
 * Setează (idempotent) cantitatea din pool pentru o comandă/produs/zi.
 * Dacă lotul există deja, doar îl actualizează — nu mai inserează duplicate
 * la fiecare rulare a sincronizării.
 */
async function setRestockLot(
  supabase: any,
  comandaId: string,
  produsId: string,
  dataOnly: string,
  cantitate: number
) {
  const { data: existent } = await supabase
    .from("productie_restocari")
    .select("id, cantitate_surplus")
    .eq("comanda_originala_id", comandaId)
    .eq("produs_id", produsId)
    .eq("data_productie", dataOnly)
    .eq("status", "disponibil")
    .limit(1)
    .maybeSingle();

  if (existent?.id) {
    if (Number(existent.cantitate_surplus || 0) !== cantitate) {
      await supabase
        .from("productie_restocari")
        .update({ cantitate_surplus: cantitate })
        .eq("id", existent.id);
    }
    return;
  }

  await supabase.from("productie_restocari").insert({
    comanda_originala_id: comandaId,
    produs_id: produsId,
    cantitate_surplus: cantitate,
    data_productie: dataOnly,
    status: "disponibil",
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const token = req.headers.get("x-bridge-token") || "";
  const expected = Deno.env.get("SENIOR_ERP_BRIDGE_TOKEN") || "";
  if (!expected) return json({ error: "Server missing SENIOR_ERP_BRIDGE_TOKEN" }, 500);
  if (token !== expected) return json({ error: "Unauthorized" }, 401);

  let payload: Payload;
  try {
    payload = await req.json();
  } catch {
    return json({ error: "Invalid JSON" }, 400);
  }

  // Rută de reset: șterge toate comenzile importate din Senior ERP
  if ((payload as any)?.action === "reset_all") {
    const sb = createClient(LEGACY_URL, LEGACY_ANON);
    const { count, error } = await sb
      .from("productie_comenzi")
      .delete({ count: "exact" })
      .eq("sursa", "senior-erp");
    if (error) return json({ error: error.message }, 500);
    return json({ ok: true, deleted: count ?? 0 });
  }


  // Rută de curățare retururi: șterge comenzile cu cantitate <= 0
  if ((payload as any)?.action === "cleanup_returns") {
    const sb = createClient(LEGACY_URL, LEGACY_ANON);
    const { count, error } = await sb
      .from("productie_comenzi")
      .delete({ count: "exact" })
      .eq("sursa", "senior-erp")
      .lte("cantitate", 0);
    if (error) return json({ error: error.message }, 500);
    return json({ ok: true, deleted: count ?? 0 });
  }

  if (!payload || !Array.isArray(payload.avize)) {
    return json({ error: "Missing avize[]" }, 400);
  }

  const supabase = createClient(LEGACY_URL, LEGACY_ANON);
  const cloud = createClient(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '');
  const catalog = await loadInheritanceCatalog(supabase, cloud);

  // Senior dispatch notes/production receipts reuse the order's CC number with Acceptat 0;
  // read the real customer-order lines live so those copies never zero the orders.
  const orderNotes: any[] = [];
  const rpc = async (fn: string, args: Record<string, unknown>) => {
    const { data, error } = await cloud.rpc(fn, args);
    if (error) throw new Error(error.message);
    return data;
  };
  const liveSql = async (sql: string): Promise<any[]> => {
    const id = await rpc('erp_live_enqueue', { p_kind: 'sql', p_payload: { sql } });
    for (const until = Date.now() + 25000; Date.now() < until;) {
      await new Promise((r) => setTimeout(r, 500));
      const st = await rpc('erp_live_get', { p_id: id });
      if (st?.status === 'done') return Array.isArray(st.result) ? st.result : [];
      if (st?.status === 'error') throw new Error(st.error || 'Senior read failed');
    }
    throw new Error('Senior live read timed out');
  };
  // Comenzile CC citite live în această rulare: dovada că citirea ajunge la baza corectă.
  let liveRows: any[] | null = null;
  if (payload.avize.length) {
    const sql = customerOrderLinesSql(payload.avize as any);
    if (sql) {
      try {
        const rows: any[] = [];
        for (let off = 0; ; off += 500) {
          const page = await liveSql(`${sql} ORDER BY h.H_Id, l.D_ID OFFSET ${off} ROWS FETCH NEXT 500 ROWS ONLY`);
          rows.push(...page);
          if (page.length < 500) break;
        }
        liveRows = rows;
      } catch (e: any) {
        orderNotes.push({ comenzi_cc: `Citirea live a comenzilor CC a eșuat (${e.message}); copiile aceleiași comenzi au fost unite.` });
      }
    }
    const canonical = canonicalOrders(payload.avize as any, liveRows);
    if (canonical.dropped.length) orderNotes.push({ comenzi_cc_ignorate: canonical.dropped.slice(0, 50) });
    payload.avize = canonical.docs as any;
  }
  // Citiri Cloud reîncercate de 3 ori: o eroare de rețea trecătoare nu mai oprește tot importul.
  const retried = async (read: () => PromiseLike<{ data: any; error: any }>) => {
    let last: { data: any; error: any } = { data: null, error: null };
    for (let attempt = 0; attempt < 3; attempt++) {
      last = await read();
      if (!last.error) return last;
      await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
    }
    return last;
  };
  const cartonDefinitions: MixedCarton[] = [];
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await retried(() => cloud.from('productie_baxuri_mixte').select('*').order('produs_id').range(offset, offset + 999));
    if (error) return json({ error: 'Compozițiile baxurilor nu s-au încărcat; importul a fost oprit.' }, 503);
    cartonDefinitions.push(...(data ?? []) as MixedCarton[]);
    if (!data || data.length < 1000) break;
  }
  const inherited = new Set<string>();
  // Estimări deja absorbite de comenzi ferme: sincronizarea nu le mai redeschide.
  const absorbed = new Set<string>();
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await retried(() => cloud.from('productie_comenzi_absorbite').select('old_id').order('old_id').range(offset, offset + 999));
    if (error) return json({ error: 'Lista comenzilor absorbite nu s-a încărcat; importul a fost oprit.' }, 503);
    (data ?? []).forEach((r: any) => absorbed.add(String(r.old_id)));
    if (!data || data.length < 1000) break;
  }
  const absorptions: any[] = [];
  const vanishedOrders: any[] = [];
  // Absorbția rulează o singură dată la final, pe zilele atinse (fără interogări per linie).
  const absorbDays = new Set<string>();
  const tryAbsorb = async (_id: string, _numar: string, _magazin: string, _produsId: string, day: string, _cantitate: number) => { if (day) absorbDays.add(day); };

  // Normalizare pentru match după denumire (trim, lower, colapsare spații, fără diacritice)
  const norm = (s: string) =>
    String(s || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/\s+/g, " ")
      .trim();

  // Preload: mapări existente + toate produsele/clienții pentru match după nume
  const [
    { data: mapProduseData },
    { data: mapMagData },
    { data: produseData },
    { data: clientiData },
  ] = await Promise.all([
    readAll(supabase, "erp_mapping_produse", "id,cod_extern,produs_id").then(data => ({ data })),
    readAll(supabase, "erp_mapping_magazine", "id,cod_extern,nume_magazin").then(data => ({ data })),
    Promise.resolve({ data: catalog.products }),
    readAll(supabase, "productie_clienti", "id,nume_magazin,punct_livrare").then(data => ({ data })),
  ]);

  const mapProduse = new Map<string, string>();
  (mapProduseData || []).forEach((r: any) =>
    mapProduse.set(String(r.cod_extern).trim().toLowerCase(), r.produs_id)
  );
  const mapMag = new Map<string, string>();
  (mapMagData || []).forEach((r: any) =>
    mapMag.set(String(r.cod_extern).trim().toLowerCase(), r.nume_magazin)
  );

  // Index produse după nume normalizat
  const produseByNume = new Map<string, string>(); // nume_norm -> produs_id
  (produseData || []).forEach((p: any) => {
    const k = norm(p.nume);
    if (k && !produseByNume.has(k)) produseByNume.set(k, p.id);
  });

  // Index clienți după nume magazin normalizat
  const clientiByNume = new Map<string, { id: string; punct: string }>();
  (clientiData || []).forEach((c: any) => {
    const k = norm(c.nume_magazin);
    if (k && !clientiByNume.has(k)) {
      clientiByNume.set(k, { id: c.id, punct: c.punct_livrare || "Standard" });
    }
  });

  let created = 0;
  let lines = 0;
  let skipped = 0;
  const autoCreatedProduse: string[] = [];
  const autoMappedProduse: string[] = [];
  const autoCreatedMagazine: string[] = [];
  const autoMappedMagazine: string[] = [];
  const errors: any[] = [...orderNotes];

  // Data de producție = azi (Europe/Bucharest)
  const todayBucharest = new Date(
    new Date().toLocaleString("en-US", { timeZone: "Europe/Bucharest" })
  )
    .toISOString()
    .slice(0, 10);

  const horecaGroups = (await loadHorecaGroups(cloud)).groups;
  const horecaRouting = await loadHorecaRouting(supabase, horecaGroups);
  // Preîncarc liniile de producție active (pentru auto-distribuire)
  const { data: liniiActive } = await supabase
    .from("productie_linii")
    .select("id, nume, status")
    .eq("status", "activa")
    .order("nume");
  const primaLinieActiva = (liniiActive && liniiActive[0]) || null;

  // Preîncarc reguli distribuire produse->linie
  const { data: reguliData } = await supabase
    .from("productie_reguli_distribuire")
    .select("produs_id, linie_preferata_id, prioritate")
    .order("prioritate");
  const reguliByProdus = new Map<string, string>();
  // HoReCa is client-specific, never a product's general fallback line.
  const liniiActiveIds = new Set((liniiActive || []).filter((l: any) => l.id !== horecaRouting.lineId).map((l: any) => l.id));
  (reguliData || []).forEach((r: any) => {
    if (!reguliByProdus.has(r.produs_id) && liniiActiveIds.has(r.linie_preferata_id)) {
      reguliByProdus.set(r.produs_id, r.linie_preferata_id);
    }
  });

  // Fallback: dacă produsul nu are regulă, folosim ultima linie pe care a fost
  // alocat același produs (istoric). Astfel comenzile noi nu mai rămân "pending".
  const linieByIstoric = new Map<string, string>();
  try {
    const { data: istoric } = await supabase
      .from("productie_comenzi")
      .select("produs_id, linie_id, created_at")
      .not("linie_id", "is", null)
      .order("created_at", { ascending: false })
      .limit(3000);
    for (const row of (istoric || []) as any[]) {
      if (!row.produs_id || !row.linie_id) continue;
      if (linieByIstoric.has(row.produs_id)) continue;
      if (!liniiActiveIds.has(row.linie_id)) continue;
      linieByIstoric.set(row.produs_id, row.linie_id);
    }
  } catch (e: any) {
    errors.push({ istoric_linii: e.message || String(e) });
  }
  const produseFaraLinie: string[] = [];

  // Produse primite gata ambalate: comanda merge direct în Picking, fără linie.
  const directPicking = new Set<string>();
  {
    const { data, error } = await cloud.from('productie_direct_picking').select('produs_id');
    if (error) errors.push({ direct_picking: error.message });
    (data || []).forEach((r: any) => directPicking.add(String(r.produs_id)));
  }



  // Baxarea Senior pe produs+magazin se scrie o singură dată la final (ultima valoare câștigă).
  const packagingRows = new Map<string, Record<string, unknown>>();
  // Cantitatea comandată în Senior, per linie importată: se scrie în bloc la final, ca baxarea.
  const commandedRows = new Map<string, CommandedRow>();

  // Rezolvă (sau creează) un client pornind de la aviz. Returnează { nume, punct } sau null.
  async function resolveMagazin(aviz: Aviz): Promise<{ nume: string; punct: string } | null> {
    const codExtern = (aviz.cod_magazin || "").trim();
    const numeErp = (aviz.nume_magazin || "").trim();
    if (!numeErp && !codExtern) return null;

    // 1) mapping după cod
    if (codExtern) {
      const mapped = mapMag.get(codExtern.toLowerCase());
      if (mapped) {
        const info = clientiByNume.get(norm(mapped));
        if (info) return { nume: mapped, punct: info.punct };
      }
    }

    // 2) match după nume normalizat
    const numeKey = norm(numeErp);
    const found = clientiByNume.get(numeKey);
    if (found) {
      // creează maparea (cod_extern -> nume) pentru viitor
      if (codExtern) {
        const { error: mErr } = await supabase.from("erp_mapping_magazine").insert({
          cod_extern: codExtern,
          denumire_extern: numeErp,
          nume_magazin: numeErp,
        });
        if (!mErr) {
          mapMag.set(codExtern.toLowerCase(), numeErp);
          if (!autoMappedMagazine.includes(numeErp)) autoMappedMagazine.push(numeErp);
        }
      }
      return { nume: numeErp, punct: found.punct };
    }

    // 3) creează client nou + mapping
    const { data: newClient, error: cErr } = await supabase
      .from("productie_clienti")
      .insert({
        nume_magazin: numeErp,
        punct_livrare: "Standard",
        adresa: "",
        telefon: "",
        email: "",
      })
      .select("id, nume_magazin, punct_livrare")
      .maybeSingle();
    if (cErr || !newClient) {
      errors.push({ aviz: aviz.nr_aviz, err: `client nou eșuat: ${cErr?.message}` });
      return null;
    }
    clientiByNume.set(numeKey, { id: newClient.id, punct: "Standard" });
    if (!autoCreatedMagazine.includes(numeErp)) autoCreatedMagazine.push(numeErp);

    if (codExtern) {
      const { error: mErr } = await supabase.from("erp_mapping_magazine").insert({
        cod_extern: codExtern,
        denumire_extern: numeErp,
        nume_magazin: numeErp,
      });
      if (!mErr) mapMag.set(codExtern.toLowerCase(), numeErp);
    }
    return { nume: numeErp, punct: "Standard" };
  }

  // Rezolvă (sau creează) un produs pornind de la linie. Returnează produs_id sau null.
  async function inheritProduct(id: string, name?: string, unit?: string) {
    if (inherited.has(id)) return;
    try {
      const product = catalog.products.find(p => p.id === id) ?? { id, nume: name ?? '', unitate_masura: unit };
      const result = await applyInheritance(supabase, cloud, product, catalog);
      inherited.add(id);
      if (result.reason && result.reason !== 'Rețetă existentă') errors.push({ produs: product.nume, reteta: result.reason });
    } catch (e: any) {
      errors.push({ produs: id, reteta: e.message ?? String(e) });
    }
  }
  async function resolveProdus(linie: AvizLine): Promise<string | null> {
    if (linie.resolved_product_id) return linie.resolved_product_id;
    const cod = String(linie.cod_produs || "").trim();
    const codKey = cod.toLowerCase();
    if (!codKey) return null;

    // 1) mapping după cod
    const mapped = mapProduse.get(codKey);
    if (mapped) { await inheritProduct(mapped); return mapped; }

    const denumire = (linie.denumire_produs || "").trim();
    if (!denumire) return null;
    const numeKey = norm(denumire);

    // 2) match după denumire
    let produsId = produseByNume.get(numeKey);
    if (produsId) {
      const { error: mErr } = await supabase.from("erp_mapping_produse").insert({
        cod_extern: cod,
        denumire_extern: denumire,
        produs_id: produsId,
      });
      if (!mErr) {
        mapProduse.set(codKey, produsId);
        const lbl = `${cod} — ${denumire}`;
        if (!autoMappedProduse.includes(lbl)) autoMappedProduse.push(lbl);
      }
      await inheritProduct(produsId);
      return produsId;
    }

    // 3) creează produs nou + mapping
    const { data: newProd, error: pErr } = await supabase
      .from("productie_produse")
      .insert({
        nume: denumire,
        descriere: `[auto-import Senior ERP · cod ${cod}]`,
        unitate_masura: linie.um || "buc",
      })
      .select("id")
      .maybeSingle();
    if (pErr || !newProd) {
      errors.push({ produs: cod, err: `produs nou eșuat: ${pErr?.message}` });
      return null;
    }
    produseByNume.set(numeKey, newProd.id);
    const { error: mErr } = await supabase.from("erp_mapping_produse").insert({
      cod_extern: cod,
      denumire_extern: denumire,
      produs_id: newProd.id,
    });
    if (!mErr) mapProduse.set(codKey, newProd.id);
    const lbl = `${cod} — ${denumire}`;
    if (!autoCreatedProduse.includes(lbl)) autoCreatedProduse.push(lbl);
    await inheritProduct(newProd.id, denumire, linie.um || 'buc');
    return newProd.id;
  }

  let updated = 0;
  let deleted = 0;

  for (const aviz of payload.avize) {
    try {
      if (!aviz.nr_aviz || !aviz.data_aviz || !aviz.nume_magazin) {
        errors.push({ aviz: aviz.nr_aviz, err: "câmpuri lipsă" });
        continue;
      }

      const mag = await resolveMagazin(aviz);
      if (!mag) continue;
      const numeMagazin = mag.nume;
      const punctLivrare = mag.punct;

      const dataOnly = String(aviz.data_aviz || "").slice(0, 10);
      const currentKeys: string[] = [];

      // O singură citire pentru toate rândurile deja importate din acest aviz
      // (în loc de o interogare per linie, care depășea limita de procesor).
      const { data: existingRows, error: existingRowsError } = await supabase
        .from("productie_comenzi")
        .select("id, extern_nr_aviz, cantitate, status, magazin, punct_livrare, linie_id, data_productie, produs_id, numar_comanda, cantitate_din_restock")
        .eq("sursa", "senior-erp")
        .like("extern_nr_aviz", `${aviz.nr_aviz}::%`);
      if (existingRowsError) throw existingRowsError;
      const existingByKey = new Map<string, any>();
      for (const r of (existingRows || []) as any[]) if (!existingByKey.has(r.extern_nr_aviz)) existingByKey.set(r.extern_nr_aviz, r);

      const sourceKeys = [...new Set((aviz.linii || []).map((l) => `${aviz.nr_aviz}::${l.cod_produs}`))];
      const savedCartons = new Map<string, MixedCarton>();
      if (sourceKeys.length) {
        const { data: savedRows, error: savedError } = await retried(() => cloud.from('productie_baxuri_importuri').select('source_key,definition').in('source_key', sourceKeys));
        if (savedError) throw savedError;
        for (const r of (savedRows || []) as any[]) if (r.definition) savedCartons.set(String(r.source_key), r.definition as MixedCarton);
      }

      const expandedLines: AvizLine[] = [];
      for (const source of aviz.linii || []) {
        const sourceKey = `${aviz.nr_aviz}::${source.cod_produs}`;
        const definition = savedCartons.get(sourceKey) ?? findCarton(cartonDefinitions, mapProduse.get(String(source.cod_produs).trim().toLowerCase()), source.denumire_produs);
        if (!definition) { expandedLines.push(source); continue; }
        const unit = cartonNameUnit(source.um);
        const ordered = expandCarton(definition, Number(source.cantitate), unit);
        const accepted = source.cantitate_acceptata == null ? null : expandCarton(definition, Number(source.cantitate_acceptata), unit);
        for (const part of ordered) if (!catalog.products.some(p => p.id === part.produs_id)) throw new Error(`${part.nume}: produsul component nu există.`);
        // Never reinterpret production already recorded against the old commercial SKU.
        const old = existingByKey.get(sourceKey);
        if (old && Number(old.cantitate) > 0) {
          const { count, error: sessionError } = await supabase.from('productie_sesiuni_lucru').select('id', { count: 'exact', head: true }).eq('comanda_id', old.id);
          if (sessionError) throw sessionError;
          if (count || Number(old.cantitate_din_restock) > 0 || !['pending', 'assigned'].includes(old.status)) throw new Error(`${definition.denumire}: comanda veche are producție/alocări; necesită verificare manuală înainte de desfacere.`);
          const { data: cleared, error: clearError } = await supabase.from('productie_comenzi').update(cancellationPatch()).eq('id', old.id).eq('status', old.status).eq('cantitate', old.cantitate).select('id').maybeSingle();
          if (clearError || !cleared) throw new Error('Comanda veche s-a schimbat; importul baxului a fost oprit.');
          Object.assign(old, cancellationPatch());
        }
        const { error: snapshotError } = await cloud.from('productie_baxuri_importuri').upsert({ source_key: sourceKey, definition, source_quantity: ordered[0]?.cartons ?? 0, updated_at: new Date().toISOString() });
        if (snapshotError) throw snapshotError;
        for (let i = 0; i < ordered.length; i++) {
          const part = ordered[i];
          if (!catalog.products.some(p => p.id === part.produs_id)) throw new Error(`${part.nume}: produsul component nu există.`);
          expandedLines.push({ ...source, resolved_product_id: part.produs_id, external_key: `${sourceKey}::component::${part.produs_id}`, denumire_produs: part.nume, cantitate: part.quantity, cantitate_acceptata: accepted?.[i]?.quantity ?? null, um: 'buc', baxare: String(part.units) });
        }
      }
      for (const linie of expandedLines) {
        // Skip linii care nu sunt produse reale (reduceri, discount-uri, transport etc.)
        const denumireLower = String((linie as any).denumire_produs || "").toLowerCase();
        const codLower = String(linie.cod_produs || "").toLowerCase();
        const nonProductPatterns = ["reducere", "discount", "transport", "rabat", "bonificatie", "bonificație"];
        if (nonProductPatterns.some((p) => denumireLower.includes(p) || codLower.includes(p))) {
          skipped++;
          continue;
        }

        const produsId = await resolveProdus(linie);
        if (!produsId) continue;
        const seniorUnits = packagingUnits(linie.baxare);
        if (seniorUnits && !linie.resolved_product_id) {
          const magazinKey = packagingStoreKey(numeMagazin);
          packagingRows.set(`${produsId}|${magazinKey}`, {
            produs_id: produsId, magazin_key: magazinKey, magazin: numeMagazin,
            senior_units: seniorUnits, senior_code: linie.cod_produs, senior_date: dataOnly,
            synced_at: new Date().toISOString(),
          });
        }

        const externKey = linie.external_key ?? `${aviz.nr_aviz}::${linie.cod_produs}`;
        currentKeys.push(externKey);
        // Cantitatea planificată = „Acceptat" din Senior ERP (Cantitate_Disponibila).
        // Gol/zero = fără cerere; nu revenim niciodată la cantitatea comandată.
        const cantitateComandata = Number(linie.cantitate) || 0;
        const acceptata = linie.cantitate_acceptata != null ? Number(linie.cantitate_acceptata) : NaN;
        const cantitate = plannedQuantity(cantitateComandata, Number.isFinite(acceptata) ? acceptata : null);

        // Verifică dacă rândul există deja (upsert)
        const existing = existingByKey.get(externKey);
        if (existing && absorbed.has(String(existing.id))) { skipped++; continue; }

        // Retain ordered quantity even when accepted is zero; never change the production plan.
        if (existing) {
          const ordered = commandedRow({ id: existing.id, numar: aviz.nr_aviz, produs: produsId, day: dataOnly,
            comandata: cantitateComandata, acceptata });
          if (ordered) commandedRows.set(ordered.comanda_id, ordered);
        }

        // Skip retururi (cantitate <= 0)
        if (cantitate <= 0) {
          if (existing && !isErpCancellationApplied(existing)) {
            const { error } = await supabase.from('productie_comenzi').update(cancellationPatch()).eq('id', existing.id);
            if (error) throw error;
            Object.assign(existing, cancellationPatch());
          }
          skipped++;
          continue;
        }

        if (existing) {
          const ex: any = existing;
          const oldQty = Number(ex.cantitate) || 0;
          const delta = cantitate - oldQty;
          const status = String(ex.status || "pending");
          const isPending = status === "pending";

          const patch: any = {};
          if (!directPicking.has(String(produsId)) && horecaRouting.lookup({ magazin: numeMagazin, punct_livrare: punctLivrare }) &&
              (status !== 'completed' || delta > 0) && ex.linie_id !== horecaRouting.lineId) {
            patch.linie_id = horecaRouting.lineId;
            if (isPending) patch.status = 'assigned';
          }
          if (ex.magazin !== numeMagazin) {
            patch.magazin = numeMagazin;
            patch.punct_livrare = punctLivrare;
          }
          if (String(ex.data_productie || "").slice(0, 10) !== dataOnly) {
            patch.data_productie = dataOnly;
          }
          // Aliniere numar_comanda pe rândurile importate (înlocuiește vechiul backfill global).
          if (ex.numar_comanda !== undefined && String(ex.numar_comanda || "") !== String(aviz.nr_aviz)) {
            patch.numar_comanda = aviz.nr_aviz;
          }

          if (isPending) {
            // pending: simplu update cantitate
            if (oldQty !== cantitate) patch.cantitate = cantitate;
          } else {
            // non-pending (assigned/in_progress/completed): propagăm cu grijă
            if (delta > 0) {
              // Suplimentare: reafișăm delta pe linie
              patch.cantitate = cantitate;
              if (status === "completed") {
                // Redeschidem doar dacă ce s-a produs + restoc nu acoperă noul plan
                // (ex. comandă readusă din 0 după ce fusese deja produsă integral).
                let facut = Number(ex.cantitate_din_restock) || 0;
                try {
                  const { data: ses } = await supabase
                    .from("productie_sesiuni_lucru")
                    .select("cantitate_produsa")
                    .eq("comanda_id", ex.id)
                    .in("status", ["finalizata", "partial"]);
                  for (const s of (ses || []) as any[]) facut += Number(s.cantitate_produsa || 0);
                } catch (_) { facut = 0; }
                if (facut < cantitate - 0.0001) patch.status = "assigned";
              }
            } else if (delta < 0) {
              // Redusă în ERP: actualizăm DOAR cantitatea planificată.
              // cantitate_realizata (sesiuni_lucru) NU se atinge.
              // Diferența produsă în plus față de noul plan → restocări (pool).
              let cantitateFacuta = 0;
              try {
                const { data: sesiuni } = await supabase
                  .from("productie_sesiuni_lucru")
                  .select("cantitate_produsa, status")
                  .eq("comanda_id", ex.id)
                  .in("status", ["finalizata", "partial"]);
                for (const s of (sesiuni || []) as any[]) {
                  cantitateFacuta += Number(s.cantitate_produsa || 0);
                }
              } catch (_) {}
              const excedent = Math.max(0, cantitateFacuta - cantitate);
              if (excedent > 0) {
                try {
                  await setRestockLot(supabase, ex.id, ex.produs_id, dataOnly, excedent);
                } catch (e: any) {
                  errors.push({ aviz: aviz.nr_aviz, produs: linie.cod_produs, restock_reduce: e.message });
                }
              }
              patch.cantitate = cantitate;
              // Recalcul status: realizat >= planificat → rămâne FINALIZAT (nu redevine DE_FACUT);
              // realizat > 0 dar sub plan → IN_LUCRU; realizat = 0 → rămâne cum era (de făcut).
              if (cantitateFacuta >= cantitate - 0.0001) {
                patch.status = "completed";
              } else if (cantitateFacuta > 0 && status === "completed") {
                patch.status = "assigned";
              }
            }
          }

          if (Object.keys(patch).length) {
            const { error: uErr } = await supabase
              .from("productie_comenzi")
              .update(patch)
              .eq("id", ex.id);
            if (uErr) errors.push({ aviz: aviz.nr_aviz, produs: linie.cod_produs, upd: uErr.message });
            else { updated++; Object.assign(ex, patch); }
          } else {
            skipped++;
          }
          const commandedExisting = commandedRow({
            id: ex.id, numar: aviz.nr_aviz, produs: produsId, day: dataOnly,
            comandata: cantitateComandata, acceptata: acceptata,
          });
          if (commandedExisting) commandedRows.set(commandedExisting.comanda_id, commandedExisting);
          await tryAbsorb(String(ex.id), String(aviz.nr_aviz), numeMagazin, String(produsId), dataOnly, cantitate);
          continue;
        }

        // 1) Alocare din restocări (surplus disponibil) - doar la INSERT nou
        let cantitateRamasa = cantitate;
        let cantitateDinRestock = 0;
        // Nu mai acoperim automat din stoc: operatorul decide la pornirea producției.
        if (AUTO_STOCK) try {
          const { data: restocariDisp } = await supabase
            .from("productie_restocari")
            .select("id, cantitate_surplus, status")
            .eq("produs_id", produsId)
            .eq("status", "disponibil")
            .gt("cantitate_surplus", 0)
            .order("created_at");
          for (const r of restocariDisp || []) {
            if (cantitateRamasa <= 0) break;
            const surplus = Number((r as any).cantitate_surplus || 0);
            if (surplus <= 0) continue;
            const folosit = Math.min(cantitateRamasa, surplus);
            cantitateDinRestock += folosit;
            cantitateRamasa -= folosit;
            if (folosit >= surplus) {
              await supabase
                .from("productie_restocari")
                .update({ status: "redistribuit", cantitate_surplus: 0 })
                .eq("id", (r as any).id);
            } else {
              await supabase
                .from("productie_restocari")
                .update({ cantitate_surplus: surplus - folosit })
                .eq("id", (r as any).id);
            }
          }
        } catch (e: any) {
          errors.push({ aviz: aviz.nr_aviz, produs: linie.cod_produs, restocari: e.message });
        }

        // 2) Status + linie
        let statusFinal: string = "pending";
        let linieId: string | null = null;
        if ((cantitateRamasa === 0 && cantitate > 0) || directPicking.has(String(produsId))) {
          statusFinal = "completed";
        } else if (horecaRouting.lookup({ magazin: numeMagazin, punct_livrare: punctLivrare })) {
          linieId = horecaRouting.lineId;
          statusFinal = 'assigned';
        } else {
          const linieRegula = reguliByProdus.get(produsId) || linieByIstoric.get(produsId);
          if (linieRegula) {
            linieId = linieRegula;
            statusFinal = "assigned";
            // memorez pentru liniile următoare din același import
            if (!reguliByProdus.has(produsId)) reguliByProdus.set(produsId, linieRegula);
          } else {
            const nume = (linie.denumire_produs || linie.cod_produs || "").trim();
            if (nume && !produseFaraLinie.includes(nume)) produseFaraLinie.push(nume);
          }
        }


        // 3) INSERT
        const { data: inserted, error } = await supabase
          .from("productie_comenzi")
          .insert({
            numar_comanda: aviz.nr_aviz,
            magazin: numeMagazin,
            punct_livrare: punctLivrare,
            produs_id: produsId,
            cantitate,
            baxare: packagingUnits(linie.baxare) || linie.observatie || null,
            status: statusFinal,
            linie_id: linieId,
            cantitate_din_restock: cantitateDinRestock,
            data_productie: dataOnly,
            created_at: dataOnly,
            sursa: "senior-erp",
            extern_nr_aviz: externKey,
            extern_data_aviz: dataOnly,
          })
          .select("id, extern_nr_aviz, cantitate, status, magazin, data_productie, produs_id, numar_comanda, cantitate_din_restock")
          .maybeSingle();
        if (error) {
          errors.push({ aviz: aviz.nr_aviz, produs: linie.cod_produs, err: error.message });
        } else {
          if (inserted?.id) {
            existingByKey.set(externKey, inserted);
            if (String(inserted.numar_comanda || "") !== String(aviz.nr_aviz) || String(inserted.data_productie || "").slice(0, 10) !== dataOnly) {
              await supabase
                .from("productie_comenzi")
                .update({ numar_comanda: aviz.nr_aviz, data_productie: dataOnly })
                .eq("id", inserted.id);
            }
            const commandedNew = commandedRow({
              id: inserted.id, numar: aviz.nr_aviz, produs: produsId, day: dataOnly,
              comandata: cantitateComandata, acceptata: acceptata,
            });
            if (commandedNew) commandedRows.set(commandedNew.comanda_id, commandedNew);
            await tryAbsorb(String(inserted.id), String(aviz.nr_aviz), numeMagazin, String(produsId), dataOnly, cantitate);
          }
          lines++;
        }
      }

      // Liniile care nu mai există în Senior pentru acest aviz:
      //  - pending → DELETE
      //  - non-pending: păstrăm istoricul, cantitate=0 + status='completed' (acceptat de baza operațională)
      try {
        const disparute = [...existingByKey.values()].filter(
          (r: any) => !currentKeys.includes(r.extern_nr_aviz)
        );
        for (const r of disparute as any[]) {
          // deja procesată la o rulare anterioară — nu o mai reprocesăm
          if (isErpCancellationApplied(r)) continue;
          if (r.status === "pending") {
            const { error: dErr } = await supabase
              .from("productie_comenzi")
              .delete()
              .eq("id", r.id);
            if (!dErr) deleted++;
            continue;
          }
          // non-pending: calculăm cât s-a produs → restocăm
          let cantitateFacuta = 0;
          try {
            const { data: sesiuni } = await supabase
              .from("productie_sesiuni_lucru")
              .select("cantitate_produsa, status")
              .eq("comanda_id", r.id)
              .in("status", ["finalizata", "partial"]);
            for (const s of (sesiuni || []) as any[]) {
              cantitateFacuta += Number(s.cantitate_produsa || 0);
            }
          } catch (_) {}
          if (cantitateFacuta > 0) {
            try {
              await setRestockLot(supabase, r.id, r.produs_id, dataOnly, cantitateFacuta);
            } catch (e: any) {
              errors.push({ aviz: aviz.nr_aviz, restock_delete: e.message });
            }
          }
          const { error: uErr } = await supabase
            .from("productie_comenzi")
            .update(cancellationPatch())
            .eq("id", r.id);
          if (uErr) errors.push({ aviz: aviz.nr_aviz, produs: r.extern_nr_aviz, cancel: uErr.message });
          else deleted++;
        }
      } catch (e: any) {
        errors.push({ aviz: aviz.nr_aviz, del: e.message });
      }

      created++;
    } catch (e: any) {
      errors.push({ aviz: aviz.nr_aviz, err: e.message || String(e) });
    }
  }

  // Baxarea Senior: un singur upsert pe loturi de 500, în loc de unul per linie.
  {
    const rows = [...packagingRows.values()];
    for (let i = 0; i < rows.length; i += 500) {
      const { error } = await retried(() => cloud.from('productie_baxare_magazine').upsert(rows.slice(i, i + 500), { onConflict: 'produs_id,magazin_key' }));
      if (error) errors.push({ baxare: error.message });
    }
  }

  // Cantitatea comandată în Senior: aceeași scriere în bloc, niciodată câte una per linie.
  {
    const rows = [...commandedRows.values()];
    for (const message of await saveCommandedRows(cloud, rows)) errors.push({ comandat: message });
  }

  // ------------------------------------------------------------------
  // Pass final: descarc surplusul din restocări pe comenzile deschise
  // (inclusiv comenzi create anterior care nu au primit alocare la insert).
  // ------------------------------------------------------------------
  let restockAlocat = 0;
  if (AUTO_STOCK) try {
    const { data: restDisp } = await supabase
      .from("productie_restocari")
      .select("id, produs_id, cantitate_surplus")
      .eq("status", "disponibil")
      .gt("cantitate_surplus", 0)
      .order("created_at");

    const restByProdus = new Map<string, any[]>();
    for (const r of (restDisp || []) as any[]) {
      const arr = restByProdus.get(r.produs_id) || [];
      arr.push(r);
      restByProdus.set(r.produs_id, arr);
    }

    if (restByProdus.size > 0) {
      const { data: openOrders } = await supabase
        .from("productie_comenzi")
        .select("id, produs_id, cantitate, cantitate_din_restock, status")
        .in("status", ["pending", "assigned"])
        .in("produs_id", Array.from(restByProdus.keys()))
        .gt("cantitate", 0)
        .order("data_productie", { ascending: true })
        .limit(500);

      for (const o of (openOrders || []) as any[]) {
        const pool = restByProdus.get(o.produs_id) || [];
        let necesar = Number(o.cantitate || 0) - Number(o.cantitate_din_restock || 0);
        if (necesar <= 0) continue;
        let folositTotal = 0;
        for (const r of pool) {
          if (necesar <= 0) break;
          const surplus = Number(r.cantitate_surplus || 0);
          if (surplus <= 0) continue;
          const folosit = Math.min(necesar, surplus);
          r.cantitate_surplus = surplus - folosit;
          necesar -= folosit;
          folositTotal += folosit;
          if (r.cantitate_surplus <= 0) {
            await supabase
              .from("productie_restocari")
              .update({ status: "redistribuit", cantitate_surplus: 0 })
              .eq("id", r.id);
          } else {
            await supabase
              .from("productie_restocari")
              .update({ cantitate_surplus: r.cantitate_surplus })
              .eq("id", r.id);
          }
        }
        if (folositTotal > 0) {
          const nouRestock = Number(o.cantitate_din_restock || 0) + folositTotal;
          const patch: any = { cantitate_din_restock: nouRestock };
          if (nouRestock >= Number(o.cantitate || 0) - 0.0001) patch.status = "completed";
          await supabase.from("productie_comenzi").update(patch).eq("id", o.id);
          restockAlocat += folositTotal;
        }
      }
    }
  } catch (e: any) {
    errors.push({ restock_pass: e.message || String(e) });
  }


  // Estimare → fermă: o singură citire pe zilele importate, perechi găsite în memorie.
  try {
    const rows: any[] = [];
    const days = [...absorbDays];
    for (let offset = 0; days.length; offset += 1000) {
      const { data, error } = await supabase.from('productie_comenzi')
        .select('id,numar_comanda,magazin,produs_id,data_productie,cantitate,status,linie_id,tip_comanda')
        .eq('sursa', 'senior-erp').in('data_productie', days).gt('cantitate', 0).order('id').range(offset, offset + 999);
      if (error) throw error;
      rows.push(...(data ?? []));
      if (!data || data.length < 1000) break;
    }
    // Comenzi șterse/anulate în Senior: puntea nu le mai trimite, deci le căutăm aici.
    // Fără această verificare nu facem nici înlocuiri: o comandă ștearsă ar putea înghiți una reală.
    const canary = safeNumber((liveRows ?? []).map((r: any) => r.nr).find((n: any) => safeNumber(n)));
    if (!days.length || !rows.length) { /* nimic de verificat */ }
    else if (!canary) throw new Error('verificarea comenzilor șterse din Senior nu a putut rula; înlocuirile au fost amânate');
    else {
      const numbers = [...new Set(rows.filter((r: any) => !r.tip_comanda).map((r: any) => safeNumber(r.numar_comanda)).filter(Boolean))];
      const alive = new Set<string>();
      const confirm = async (list: string[]) => {
        for (let i = 0; i < list.length; i += 299) {
          const found = await liveSql(existingOrdersSql([canary, ...list.slice(i, i + 299)], days)!);
          if (!found.some((r: any) => String(r.nr).trim() === canary)) throw new Error('Senior nu a confirmat o comandă abia citită; verificarea comenzilor șterse a fost oprită');
          found.forEach((r: any) => alive.add(String(r.nr).trim()));
        }
      };
      await confirm(numbers);
      const ghostIds = rows.filter((r: any) => !alive.has(safeNumber(r.numar_comanda)) && !r.tip_comanda).map((r: any) => String(r.id));
      const links: any[] = [];
      for (let i = 0; i < ghostIds.length; i += 100) {
        const { data, error } = await retried(() => cloud.from('productie_comenzi_absorbite').select('old_id,new_id,old_numar').in('new_id', ghostIds.slice(i, i + 100)));
        if (error) throw error;
        links.push(...(data ?? []));
      }
      const oldNumbers = [...new Set(links.map((l: any) => safeNumber(l.old_numar)).filter((n) => n && !alive.has(n)))];
      if (oldNumbers.length) await confirm(oldNumbers);
      const plan = planVanished(rows, alive, links, { cancelUnlinked: CANCEL_UNLINKED_DELETED, maxRows: 40 });
      if (plan.suspicious) throw new Error(`${plan.vanished.size} comenzi par șterse din Senior deodată; nu s-a schimbat nimic, verifică citirea`);
      if (plan.vanished.size) {
        const result = await applyVanished(supabase, cloud, absorbed, plan, (id, produsId, day, qty) => setRestockLot(supabase, id, produsId, day, qty));
        vanishedOrders.push(...result.done);
        errors.push(...result.errors);
        if (plan.held.length) errors.push({ comenzi_inexistente_in_senior: plan.held.slice(0, 60) });
        for (let i = rows.length - 1; i >= 0; i--) if (plan.vanished.has(safeNumber(rows[i].numar_comanda))) rows.splice(i, 1);
      }
    }
    for (const { old, neu } of findAbsorbPairs(rows, absorbed)) {
      try {
        const r = await applyAbsorb(supabase, cloud, absorbed, old, neu);
        absorptions.push(r);
        if (r.produced > r.qty) await setRestockLot(supabase, r.id, r.produsId, r.day, r.produced - r.qty);
      } catch (e: any) { errors.push({ absorbtie: `${old.numar_comanda} → ${neu.numar_comanda}`, err: e.message || String(e) }); }
    }
  } catch (e: any) { errors.push({ absorbtie: e.message || String(e) }); }

  // Repair older distributed orders and active sessions, without rewriting finished work.
  let horeca: Awaited<ReturnType<typeof reconcileHorecaRouting>> | null = null;
  try {
    horeca = await reconcileHorecaRouting(supabase, directPicking, [...absorbDays], horecaGroups);
    if (horeca.failures.length) errors.push({ horeca: horeca.failures });
  } catch (e: any) { errors.push({ horeca: e.message || String(e) }); }

  // Log rulare
  await supabase.from("erp_import_log").insert({
    avize_primite: payload.avize.length,
    comenzi_create: created,
    linii_create: lines,
    skipped_duplicat: skipped,
    unmapped_produse: [
      ...autoCreatedProduse.map((s) => `[NOU] ${s}`),
      ...autoMappedProduse.map((s) => `[MAP] ${s}`),
    ],
    unmapped_magazine: [
      ...autoCreatedMagazine.map((s) => `[NOU] ${s}`),
      ...autoMappedMagazine.map((s) => `[MAP] ${s}`),
    ],
    erori: errors,
    bridge_version: payload.bridge_version || null,
    bridge_host: payload.bridge_host || null,
  });

  return json({ absorptions, comenzi_sterse_senior: vanishedOrders, horeca,
    ok: true,
    avize_primite: payload.avize.length,
    comenzi_create: created,
    linii_create: lines,
    linii_actualizate: updated,
    linii_sterse: deleted,
    restock_alocat: restockAlocat,
    produse_fara_linie: produseFaraLinie,

    skipped_duplicat: skipped,
    produse_auto_create: autoCreatedProduse,
    produse_auto_map: autoMappedProduse,
    magazine_auto_create: autoCreatedMagazine,
    magazine_auto_map: autoMappedMagazine,
    unmapped_produse: [],
    unmapped_magazine: [],
    erori: errors,
  });
});
