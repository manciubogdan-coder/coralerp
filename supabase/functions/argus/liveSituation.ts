import { z } from 'npm:zod@3.25.76';
import { bucharestDay, fetchAll } from '../_shared/appData.ts';
import { seniorSqlAll } from '../_shared/senior.ts';
import { balanceSchedule, balanceStatus, remainingDelivery, unitTotals, visibleInvoiceBalances, valueStockLot } from '../_shared/liveSituationRules.ts';

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(v => !isNaN(Date.parse(v)) && new Date(v).toISOString().slice(0, 10) === v);
const schema = z.object({ section: z.enum(['orders', 'invoices', 'payables', 'stock', 'deliveries']), from: date, to: date }).refine(v => v.from <= v.to && Date.parse(v.to) - Date.parse(v.from) <= 370 * 86400000, 'Alege o perioadă de cel mult un an.');
const warehouses = [['', 'Materii prime'], ['ambalaje_', 'Ambalaje'], ['etichete_', 'Etichete']];
const doc = "LTRIM(RTRIM(ISNULL(h.Serie_Document_Primar,'')+' '+ISNULL(CAST(h.Numar_Document_Primar AS nvarchar(40)),'')))";
const partner = `(SELECT H_ID, MAX(Partener_Denumire) name FROM dbo.C_H_Note_Contabile_Parteneri WITH (NOLOCK) WHERE TipPartener=1 GROUP BY H_ID)`;

export async function liveSituation(c: any, input: unknown) {
  const parsed = schema.safeParse(input);
  if (!parsed.success) throw new Error(parsed.error.issues.map(i => i.message).join(' '));
  const { section, from, to } = parsed.data, today = bucharestDay();
  const base = { section, from, to, readAt: new Date().toISOString() };
  if (section === 'stock') {
    const lots = (await Promise.all(warehouses.map(async ([p, warehouse]) =>
      (await fetchAll(c.legacy, `${p}inventory`, 'id,name,quantity,unit,lot_number,receipt_date,products:product_id(cod_produs)', q => q.gt('quantity', 0).order('id'))).map(r => ({ ...r, warehouse }))
    ))).flat();
    const prices = lots.length ? await seniorSqlAll(c.cloud, `SELECT id, code, name, unit, price, day FROM (
      SELECT d.Articol_ID id, a.Cod code, a.Denumire name, um.Cod unit,
      CAST(d.Valoare_Neta_Rol AS float)/NULLIF(CAST(d.Cantitate AS float),0) price,
      CONVERT(char(10),h.Data,120) day,
      ROW_NUMBER() OVER (PARTITION BY d.Articol_ID,d.UM_ID ORDER BY h.Data DESC,d.D_ID DESC) rn
      FROM dbo.C_H_Note_Contabile h WITH (NOLOCK)
      JOIN dbo.C_Tipuri_Document t WITH (NOLOCK) ON t.Tip_Document_ID=h.Tip_Document_ID
      JOIN dbo.C_D_Note_Contabile d WITH (NOLOCK) ON d.H_ID=h.H_ID
      JOIN dbo.D_Articole a WITH (NOLOCK) ON a.Articol_ID=d.Articol_ID
      LEFT JOIN dbo.D_Articole_UM um WITH (NOLOCK) ON um.UM_ID=d.UM_ID
      WHERE t.Cod='NIR' AND ISNULL(h.Anulat,0)=0 AND d.Cantitate>0
      AND h.Data<DATEADD(day,1,'${today}')
    ) latest WHERE rn=1`, 'id,unit') : [];
    const valued=lots.map(r=>({...r,...valueStockLot({...r,code:r.products?.cod_produs},prices)}));
    const total=valued.reduce((sum,r)=>sum+(r.value ?? 0),0), missing=valued.filter(r=>r.value==null).length;
    const groups=new Map<string,number>();
    for(const r of valued) groups.set(r.warehouse,(groups.get(r.warehouse)||0)+(r.value ?? 0));
    return { ...base, columns: ['Depozit', 'Produs', 'Lot', 'Data recepției', 'Cantitate', 'UM','Preț evaluare (lei/UM)','Valoare stoc (lei)','Data prețului NIR'], rows: valued.map(r => [r.warehouse, r.name, r.lot_number, r.receipt_date?.slice(0,10), Number(r.quantity), r.unit,r.price,r.value,r.day]), totals: [{unit:'lei valoare stoc evaluat',quantity:total},...Array.from(groups,([warehouse,quantity])=>({unit:`lei · ${warehouse}`,quantity})),{unit:'loturi fără preț verificat',quantity:missing}], note: `Stocul scriptic pozitiv actual × prețul net în lei/UM din ultima intrare NIR Senior (fără TVA). Evaluare la ultimul preț, nu valoarea contabilă exactă a fiecărui lot și nu stoc istoric. Potrivire după codul produsului sau denumirea exactă, în aceeași UM; fără conversii presupuse. ${missing ? `Total PARȚIAL: ${missing} loturi fără preț verificat sunt afișate cu „—” și nu intră în valoare.` : 'Toate loturile au preț verificat.'} Selectorul de perioadă nu schimbă stocul actual.` };
  }
  if (section === 'orders') {
    const [production, supplies] = await Promise.all([
      fetchAll(c.legacy, 'productie_comenzi', 'id,numar_comanda,magazin,data_productie,cantitate,status,tip_comanda,productie_produse(nume,unitate_masura)', q => q.in('status', ['pending','assigned','in_progress','partial']).gt('cantitate',0).order('id')),
      Promise.all(warehouses.map(async ([p, warehouse]) => {
        const [orders, products, suppliers] = await Promise.all([
          fetchAll(c.legacy, `${p}product_orders`, 'id,product_id,supplier_id,quantity_ordered,expected_delivery_date,status', q => q.in('status',['pending','ordered']).gt('quantity_ordered',0).order('id')),
          fetchAll(c.legacy, `${p}products`, 'id,name,default_unit', q => q.order('id')),
          fetchAll(c.legacy, `${p}suppliers`, 'id,name', q => q.order('id')),
        ]);
        const pm = new Map(products.map(r => [r.id,r])), sm = new Map(suppliers.map(r => [r.id,r.name]));
        return orders.map(r => [warehouse, sm.get(r.supplier_id) || 'Fără furnizor', r.id, pm.get(r.product_id)?.name || 'Produs necunoscut', r.expected_delivery_date?.slice(0,10), Number(r.quantity_ordered), pm.get(r.product_id)?.default_unit || '—', r.status]);
      })),
    ]);
    const rows = [...production.map(r => ['Producție', r.magazin, r.numar_comanda || r.id, r.productie_produse?.nume || 'Produs necunoscut', r.data_productie, Number(r.cantitate), r.productie_produse?.unitate_masura || '—', `${r.status}${r.tip_comanda ? ' · '+r.tip_comanda : ''}`]), ...supplies.flat()];
    return { ...base, columns: ['Tip / depozit','Partener','Document','Produs','Data planificată','Cantitate planificată','UM','Stare'], rows, totals: [], note: 'Toate comenzile încă deschise acum, indiferent de perioada selectată. Producție: cantitatea planificată, nu restul fizic de produs. Furnizori: cantitatea din comanda cu status pending/ordered, nu un rest calculat după recepții. „Completed” nu este dovadă de expediție; vezi separat Livrări.' };
  }
  if (section === 'invoices' || section === 'payables') {
    const payable = section === 'payables';
    // Senior supplier own balances have the opposite sign to client balances.
    const sign = payable ? '-1 *' : '';
    const balances = await seniorSqlAll(c.cloud, `SELECT s.C_H_Note_Contabile_Scadentar_ID id, ${doc} doc, p.name partner,
      CONVERT(char(10),h.Data,120) day, CONVERT(char(10),s.Data,120) due,
      ${sign} CAST(s.ValoareNerepartizataROL AS float) balance, ${sign} CAST(s.ValoareNerepartizataValuta AS float) currencyBalance, v.Simbol currency
      FROM dbo.C_H_Note_Contabile_Scadentar s WITH (NOLOCK)
      JOIN dbo.C_H_Note_Contabile h WITH (NOLOCK) ON h.H_ID=s.HIDDocument
      JOIN dbo.C_Tipuri_Document t WITH (NOLOCK) ON t.Tip_Document_ID=h.Tip_Document_ID
      LEFT JOIN ${payable ? partner.replace('TipPartener=1', 'TipPartener=2') : partner} p ON p.H_ID=h.H_ID LEFT JOIN dbo.D_Valuta v WITH (NOLOCK) ON v.Valuta_ID=h.Valuta_ID
      WHERE s.IsScadentaProprie=1 AND s.TipSoldId IN (${payable ? '121101,121102' : '111101,111102'}) AND t.Cod IN (${payable ? "'FF','FFI','FFIC'" : "'FC','FCE','FCEC'"})
      AND ISNULL(h.Anulat,0)=0 AND h.Data<DATEADD(day,1,'${today}') AND ABS(s.ValoareNerepartizataROL)>0.01`, 's.C_H_Note_Contabile_Scadentar_ID');
    const rows = visibleInvoiceBalances(balances);
    const totals = balanceSchedule(rows, today);
    rows.sort((a,b) => (a.due || '9999').localeCompare(b.due || '9999') || Number(a.id)-Number(b.id));
    return { ...base, columns: [payable ? 'Furnizor' : 'Client','Factură','Data facturii','Scadență','Sold rămas (lei)','Sold în monedă','Monedă','Situație','Zile întârziere'], rows: rows.map(r => [r.partner,r.doc,r.day,r.due,Number(r.balance),Number(r.currencyBalance),r.currency,balanceStatus(Number(r.balance),r.due,today),r.balance > 0 && r.due ? Math.max(0,Math.round((Date.parse(today)-Date.parse(r.due))/86400000)) : null]), totals: [{ unit:payable ? 'lei de plătit' : 'lei de încasat',quantity:totals.unpaid },{unit:'lei restanți',quantity:totals.overdue},{unit:'lei scadenți azi',quantity:totals.today},{unit:'lei în următoarele 7 zile (fără azi)',quantity:totals.next7},{unit:'lei cu scadență ulterioară',quantity:totals.later},{unit:'lei fără scadență',quantity:totals.unknown},{unit:'lei credite nealocate',quantity:totals.credits}], note: `Soldurile rămase acum din scadențele proprii Senior, toate datele de emitere până azi, inclusiv facturi vechi. Nu sunt facturile emise în perioada selectată. ${payable ? 'Soldul pozitiv înseamnă de plătit furnizorului; semnul soldului Senior este inversat pentru această afișare. Nu include taxe, salarii sau alte obligații fără factură furnizor.' : 'Soldul pozitiv înseamnă de încasat de la client.'} Soldurile de până la 0,05 lei inclusiv (pozitive sau negative) sunt ascunse din listă, totaluri și Excel; evidența contabilă nu este modificată. Creditele nealocate sunt separate, nu sunt compensate automat. Restante, azi, următoarele 7 zile, ulterior și fără scadență sunt categorii distincte ale soldului pozitiv. Nu reprezintă profit sau bani disponibili în bancă.` };
  }
  const lines = await seniorSqlAll(c.cloud, `SELECT d.D_ID id, ${doc} doc, p.name partner, d.Denumire product,
    CONVERT(char(10),COALESCE(h.DataLivrarii,h.Data),120) day, CAST(d.Cantitate_Disponibila AS float) accepted,
    ISNULL(x.dispatched,0) dispatched, um.Cod unit
    FROM dbo.C_H_Note_Contabile h WITH (NOLOCK) JOIN dbo.C_Tipuri_Document t WITH (NOLOCK) ON t.Tip_Document_ID=h.Tip_Document_ID
    JOIN dbo.C_D_Note_Contabile d WITH (NOLOCK) ON d.H_ID=h.H_ID LEFT JOIN ${partner} p ON p.H_ID=h.H_ID
    LEFT JOIN dbo.D_Articole_UM um WITH (NOLOCK) ON um.UM_ID=d.UM_ID
    OUTER APPLY (SELECT SUM(CAST(r.Cantitate AS float)) dispatched FROM dbo.C_Documente_Repartizari r WITH (NOLOCK)
      JOIN dbo.C_D_Note_Contabile dt WITH (NOLOCK) ON dt.D_ID=r.D_Id JOIN dbo.C_H_Note_Contabile ht WITH (NOLOCK) ON ht.H_ID=dt.H_ID
      JOIN dbo.C_Tipuri_Document tt WITH (NOLOCK) ON tt.Tip_Document_ID=ht.Tip_Document_ID
      WHERE r.D_Id_Sursa=d.D_ID AND r.C_Documente_Repartizari_Tipuri_Id=4 AND tt.Cod='AEC' AND ISNULL(ht.Anulat,0)=0) x
    WHERE t.Cod='CC' AND ISNULL(h.Anulat,0)=0 AND d.Cantitate_Disponibila>0
    AND COALESCE(h.DataLivrarii,h.Data)>='${from}' AND COALESCE(h.DataLivrarii,h.Data)<DATEADD(day,1,'${to}') AND d.Cantitate_Disponibila>ISNULL(x.dispatched,0)`, 'd.D_ID');
  const rows = lines.map(r => ({ ...r, quantity: remainingDelivery(r.accepted,r.dispatched) })).filter(r => r.quantity>0);
  return { ...base, columns: ['Client','Comandă Senior','Produs','Data livrării','Acceptat','Pe avize AEC','Rămas de livrat','UM','Situație'], rows: rows.map(r => [r.partner,r.doc,r.product,r.day,Number(r.accepted),Number(r.dispatched),r.quantity,r.unit,r.day < today ? 'Întârziată' : 'În perioada aleasă']), totals: unitTotals(rows), note: `Livrări programate între ${from} și ${to}. Restanțele mai vechi nu sunt incluse: extinde data de început pentru a le verifica. Rămas = cantitate acceptată în CC − cantitate legată explicit de avize AEC neanulate (legătura Senior tip 4). Data livrării din Senior; dacă lipsește, data comenzii. Un aviz dovedește expediția înregistrată, nu primirea la client. Comenzile nelegate nu sunt considerate livrate pe baza numelui sau a producției.` };
}