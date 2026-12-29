// Comenzi care nu mai există în Senior (șterse sau anulate): puntea nu le mai trimite,
// deci importul nu le-ar mai atinge niciodată. Le găsim comparând comenzile zilelor
// importate cu lista comenzilor CC citite live, apoi desfacem înlocuirile făcute de ele.
import { absorbedStatus } from './absorb.ts';
import { cancellationPatch } from './cancellation.ts';

export type DayRow = { id: string; numar_comanda: string; magazin: string; produs_id: string; data_productie: string; cantitate: number; status: string; linie_id: string | null; tip_comanda?: string | null };
export type AbsorbLink = { old_id: string; new_id: string; old_numar: string | null };

const SAFE_NR = /^[0-9A-Za-z./-]{1,40}$/;
const SAFE_DAY = /^\d{4}-\d{2}-\d{2}$/;
export const safeNumber = (n: unknown) => { const v = String(n ?? '').trim(); return SAFE_NR.test(v) ? v : ''; };

/** Antetele CC neanulate dintre aceste numere (maximum 300 pe interogare, sub plafonul de 500 al punții). */
export function existingOrdersSql(numbers: string[], days: string[]): string | null {
  const nrs = [...new Set(numbers.map(safeNumber).filter(Boolean))];
  const safeDays = days.filter(d => SAFE_DAY.test(d)).sort();
  if (!nrs.length || nrs.length > 300 || !safeDays.length) return null;
  const from = new Date(`${safeDays[0]}T12:00:00Z`);
  from.setUTCDate(from.getUTCDate() - 30);
  const nr = "ISNULL(h.Numar_Document_Primar, CAST(h.H_Id AS varchar(20)))";
  return `SELECT DISTINCT ${nr} AS nr FROM dbo.C_H_Note_Contabile h
    JOIN dbo.C_Tipuri_Document t ON t.Tip_Document_ID = h.Tip_Document_ID AND t.Cod = 'CC'
    WHERE ISNULL(h.Anulat, 0) = 0 AND h.Serie_Document_Primar = 'CC' AND h.Data >= '${from.toISOString().slice(0, 10)}'
      AND ${nr} IN (${nrs.map(n => `N'${n}'`).join(',')})`;
}

export interface VanishedPlan {
  /** Numere care nu mai există în Senior: nu au voie să înlocuiască alte comenzi. */
  vanished: Set<string>;
  /** Rânduri ale căror cantități se întorc pe comanda veche, încă existentă în Senior. */
  restore: { ghost: DayRow; oldId: string; oldNumar: string }[];
  /** Rânduri fără comandă veche de readus: cererea lor dispare. */
  cancel: DayRow[];
  /** Numere dispărute lăsate neatinse (fără înlocuire de desfăcut sau peste limita rulării). */
  held: string[];
  /** Prea multe comenzi „dispărute” deodată: citirea nu e de încredere, nu se schimbă nimic. */
  suspicious: boolean;
}

/**
 * `alive` = numerele confirmate de Senior, dintre comenzile zilei și comenzile vechi din `links`.
 * O comandă dispărută care a înlocuit o comandă încă existentă este desfăcută integral;
 * celelalte comenzi dispărute sunt anulate doar cu `cancelUnlinked`.
 */
export function planVanished(rows: DayRow[], alive: Set<string>, links: AbsorbLink[], opts: { cancelUnlinked: boolean; maxRows: number }): VanishedPlan {
  const plan: VanishedPlan = { vanished: new Set(), restore: [], cancel: [], held: [], suspicious: false };
  const byNumber = new Map<string, DayRow[]>();
  for (const r of rows) {
    const n = safeNumber(r.numar_comanda);
    if (!n || r.tip_comanda || !(Number(r.cantitate) > 0)) continue;
    (byNumber.get(n) ?? byNumber.set(n, []).get(n)!).push(r);
  }
  for (const n of byNumber.keys()) if (!alive.has(n)) plan.vanished.add(n);
  if (byNumber.size >= 10 && plan.vanished.size * 2 > byNumber.size) { plan.suspicious = true; return plan; }
  const linkByGhost = new Map<string, AbsorbLink>();
  for (const l of links) if (l.old_numar && alive.has(safeNumber(l.old_numar))) linkByGhost.set(String(l.new_id), l);
  let used = 0;
  for (const n of [...plan.vanished].sort()) {
    const doc = byNumber.get(n)!;
    const linked = doc.some(r => linkByGhost.has(String(r.id)));
    if ((!linked && !opts.cancelUnlinked) || used + doc.length > opts.maxRows) { plan.held.push(n); continue; }
    used += doc.length;
    for (const ghost of doc) {
      const link = linkByGhost.get(String(ghost.id));
      if (link) plan.restore.push({ ghost, oldId: String(link.old_id), oldNumar: String(link.old_numar) });
      else plan.cancel.push(ghost);
    }
  }
  return plan;
}

const chunks = <T>(list: T[], size: number) => Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, i * size + size));
const DONE = ['finalizata', 'partial'];

/** Aplică planul; fiecare rând e independent, iar un rând cu sesiune în lucru rămâne pentru rularea următoare. */
export async function applyVanished(
  legacy: any, cloud: any, absorbed: Set<string>, plan: VanishedPlan,
  setRestockLot: (id: string, produsId: string, day: string, qty: number) => Promise<void>,
) {
  const done: any[] = [], errors: any[] = [];
  const ids = [...plan.restore.map(r => r.ghost.id), ...plan.cancel.map(r => r.id)];
  if (!ids.length) return { done, errors };
  const produced = new Map<string, number>(), active = new Set<string>();
  for (const part of chunks(ids, 60)) {
    const { data, error } = await legacy.from('productie_sesiuni_lucru').select('comanda_id,cantitate_produsa,status').in('comanda_id', part);
    if (error) throw error;
    for (const s of (data ?? []) as any[]) {
      if (DONE.includes(s.status)) produced.set(s.comanda_id, (produced.get(s.comanda_id) ?? 0) + Number(s.cantitate_produsa || 0));
      else active.add(s.comanda_id);
    }
  }
  const oldRows = new Map<string, any>();
  for (const part of chunks(plan.restore.map(r => r.oldId), 60)) {
    const { data, error } = await legacy.from('productie_comenzi').select('id,linie_id,cantitate,status').in('id', part);
    if (error) throw error;
    for (const r of (data ?? []) as any[]) oldRows.set(String(r.id), r);
  }
  const audit = (ghost: DayRow, changes: Record<string, unknown>, other?: string) => cloud.from('productie_comenzi_audit').insert({
    table_name: 'productie_comenzi', action: 'update', record_ids: other ? [ghost.id, other] : [ghost.id],
    comanda_ids: other ? [ghost.id, other] : [ghost.id], changes, source: 'senior-erp',
  });

  for (const { ghost, oldId, oldNumar } of plan.restore) {
    try {
      const old = oldRows.get(oldId);
      if (!old) throw new Error('comanda veche nu mai există în producție');
      if (active.has(ghost.id)) { errors.push({ comanda_stearsa: ghost.numar_comanda, amanat: 'are o sesiune de lucru deschisă' }); continue; }
      const { error: sErr } = await legacy.from('productie_sesiuni_lucru').update({ comanda_id: oldId }).eq('comanda_id', ghost.id);
      if (sErr) throw sErr;
      for (const t of ['productie_sesiuni_rebut', 'productie_trasabilitate']) {
        const { error } = await cloud.from(t).update({ comanda_id: oldId }).eq('comanda_id', ghost.id);
        if (error) throw error;
      }
      const made = produced.get(ghost.id) ?? 0, qty = Number(ghost.cantitate);
      const linie = ghost.linie_id || old.linie_id || null;
      const { error: oErr } = await legacy.from('productie_comenzi')
        .update({ cantitate: qty, status: absorbedStatus(made, qty, String(ghost.status), linie), linie_id: linie, cantitate_reala_produsa: made }).eq('id', oldId);
      if (oErr) throw oErr;
      const { error: gErr } = await legacy.from('productie_comenzi').update({ ...cancellationPatch(), cantitate_reala_produsa: 0 }).eq('id', ghost.id);
      if (gErr) throw gErr;
      const { error: lErr } = await cloud.from('productie_comenzi_absorbite').delete().eq('old_id', oldId);
      if (lErr) throw lErr;
      absorbed.delete(oldId);
      await audit(ghost, { restaurare: `${ghost.numar_comanda} → ${oldNumar}`, motiv: 'comanda nu mai există în Senior', cantitate: qty, produs_mutat: made }, oldId);
      done.push({ readusa: oldNumar, din: ghost.numar_comanda, cantitate: qty, produs: made });
    } catch (e: any) { errors.push({ comanda_stearsa: ghost.numar_comanda, err: e.message || String(e) }); }
  }

  for (const ghost of plan.cancel) {
    try {
      if (active.has(ghost.id)) { errors.push({ comanda_stearsa: ghost.numar_comanda, amanat: 'are o sesiune de lucru deschisă' }); continue; }
      const made = produced.get(ghost.id) ?? 0;
      if (ghost.status === 'pending' && !made) {
        const { error } = await legacy.from('productie_comenzi').delete().eq('id', ghost.id);
        if (error) throw error;
      } else {
        if (made > 0) await setRestockLot(ghost.id, ghost.produs_id, ghost.data_productie, made);
        const { error } = await legacy.from('productie_comenzi').update(cancellationPatch()).eq('id', ghost.id);
        if (error) throw error;
      }
      await audit(ghost, { anulare: ghost.numar_comanda, motiv: 'comanda nu mai există în Senior', cantitate: Number(ghost.cantitate), produs_in_restoc: made });
      done.push({ anulata: ghost.numar_comanda, cantitate: Number(ghost.cantitate), produs_in_restoc: made });
    } catch (e: any) { errors.push({ comanda_stearsa: ghost.numar_comanda, err: e.message || String(e) }); }
  }
  return { done, errors };
}
