import { assertEquals } from "jsr:@std/assert";
import { plannedQuantity } from "../_shared/erpQuantity.ts";
import { canonicalOrders } from "./customerOrders.ts";

const doc = (lines: [string, number, number | null][]) => ({
  nr_aviz: '110243', data_aviz: '2026-12-06', cod_magazin: '1872', nume_magazin: 'AUCHAN',
  linii: lines.map(([cod_produs, cantitate, cantitate_acceptata]) => ({ cod_produs, cantitate, cantitate_acceptata })),
});

Deno.test("dispatch-note copy with zero accepted cannot cancel the customer order", () => {
  const order = doc([['2493', 234, 234], ['2496', 162, 162]]);
  const copy = doc([['2493', 234, 0], ['2496', 162, 0]]);
  for (const docs of [[order, copy], [copy, order]]) {
    const r = canonicalOrders(docs, null);
    assertEquals(r.docs.length, 1);
    assertEquals(r.docs[0].linii.map(l => l.cantitate_acceptata), [234, 162]);
  }
});

Deno.test("a lower accepted quantity on the live customer order replaces the old plan", () => {
  const live = [{ nr: '110243', partener: '1872', cod_produs: '2493', cantitate: 200, cantitate_acceptata: 200 }];
  const r = canonicalOrders([doc([['2493', 234, 234], ['2496', 162, 0]])], live);
  assertEquals(r.docs.length, 1);
  assertEquals(r.docs[0].linii.map(l => [l.cod_produs, l.cantitate_acceptata]), [['2493', 200]]);
  assertEquals(plannedQuantity(234, r.docs[0].linii[0].cantitate_acceptata), 200);
});

Deno.test("zero accepted on the real customer order cancels its remaining demand", () => {
  const live = [{ nr: '110243', partener: '1872', cod_produs: '2493', cantitate: 234, cantitate_acceptata: 0 }];
  const r = canonicalOrders([doc([['2493', 234, 234]])], live);
  assertEquals(r.docs[0].linii[0].cantitate_acceptata, 0);
  assertEquals(plannedQuantity(234, r.docs[0].linii[0].cantitate_acceptata), 0);
});

Deno.test("blank accepted on the real customer order never falls back to ordered quantity", () => {
  const live = [{ nr: '110243', partener: '1872', cod_produs: '2493', cantitate: 234, cantitate_acceptata: null }];
  const r = canonicalOrders([doc([['2493', 234, 234]])], live);
  assertEquals(r.docs[0].linii[0].cantitate_acceptata, null);
  assertEquals(plannedQuantity(234, r.docs[0].linii[0].cantitate_acceptata), 0);
});

Deno.test("a copy without a live customer order is left out instead of zeroing rows", () => {
  const r = canonicalOrders([doc([['2493', 234, 0]])], []);
  assertEquals(r.docs.length, 0);
  assertEquals(r.dropped, ['110243']);
});
