import { describe, expect, it } from 'bun:test';
import { scopeLiveReport, selectLiveRows, selectionTotals, partnerSubtotals, type LiveRow, type LiveReport } from '../../src/lib/liveSituationView';
const rows: LiveRow[] = [
  ['Furnizor Șapte','F10','2026-12-01','2026-12-14',100,20,'EUR','Întârziată',10],
  ['Furnizor Doi','F2','2026-12-02','2026-12-22',200,200,'RON','Întârziată',2],
  ['Furnizor Șapte','C1','2026-12-03',null,-30,-30,'RON','Credit nealocat',null],
];
describe('Explorare Situație live',()=>{
  it('sortează numeric întreaga selecție crescător și descrescător, golurile mereu ultimele',()=>{
    expect(selectLiveRows(rows,'payables',{sortColumn:8}).map(r=>r[8])).toEqual([2,10,null]);
    expect(selectLiveRows(rows,'payables',{sortColumn:8,descending:true}).map(r=>r[8])).toEqual([10,2,null]);
    expect(rows[0][8]).toBe(10);
  });
  it('combină furnizorul fără diacritice, căutarea, starea și limitele inclusiv',()=>{
    expect(selectLiveRows(rows,'payables',{partner:'sapte',search:'f10',status:'Întârziată',minDays:'10',maxDays:'10'})).toEqual([rows[0]]);
    expect(selectLiveRows(rows,'invoices',{minDays:'3'})).toEqual([rows[0]]);
    expect(selectLiveRows(rows,'payables',{minDays:'11',maxDays:'10'})).toEqual([]);
  });
  it('subtotalurile sunt pentru toate rândurile filtrate, cu credite separate',()=>{
    const selected=selectLiveRows(rows,'payables',{partner:'sapte'});
    expect(selectionTotals(selected,'payables')).toEqual([{unit:'lei de plătit',quantity:100},{unit:'lei credite nealocate',quantity:-30}]);
    expect(partnerSubtotals(selected)).toEqual([{partner:'Furnizor Șapte',count:2,positive:100,credits:-30}]);
  });
  it('nu amestecă UM sau depozite și păstrează sensul cantității pe fiecare secțiune',()=>{
    expect(selectionTotals([['MP','A',null,null,10,'kg'],['MP','B',null,null,2,'buc'],['Ambalaje','C',null,null,3,'buc']],'stock')).toEqual([{unit:'MP · kg',quantity:10},{unit:'MP · buc',quantity:2},{unit:'Ambalaje · buc',quantity:3}]);
    expect(selectionTotals([['Client','CC','A','2026-12-24',100,40,60,'kg','În termen']],'deliveries')).toEqual([{unit:'kg',quantity:60}]);
    expect(selectionTotals([['Producție','Client','CC','A','2026-12-24',100,'buc','pending']],'orders')).toEqual([{unit:'Producție · buc',quantity:100}]);
  });
});
describe('Intervalul ales după scadență',()=>{
  const report: LiveReport={columns:[],rows:[
    ['Client','VECHI','2026-10-01','2026-12-28',100,100,'RON','Scadentă azi',0],
    ['Client','VIITOR','2026-12-28','2026-12-29',200,200,'RON','În următoarele 7 zile',0],
    ['Client','RESTANȚĂ','2026-10-01','2026-12-27',300,300,'RON','Întârziată',1],
    ['Client','IANUARIE','2026-12-28','2027-01-03',400,400,'RON','În următoarele 7 zile',0],
    ['Client','FĂRĂ DATĂ','2026-12-28',null,500,500,'RON','Fără scadență',null],
    ['Client','CREDIT','2026-10-01','2026-12-28',-30,-30,'RON','Credit nealocat',null],
  ],totals:[{unit:'lei',quantity:1500}],note:'',readAt:'2026-12-28'};
  it('Azi include numai scadențele de azi, nu facturile emise azi sau restanțele',()=>{
    for(const section of ['invoices','payables']) {
      const result=scopeLiveReport(report,section,'2026-12-28','2026-12-28','2026-12-28');
      expect(result.rows.map(r=>r[1])).toEqual(['VECHI','CREDIT']);
      expect(result.totals[0].quantity).toBe(100);
      expect(result.totals.find(t=>t.unit==='lei credite nealocate')?.quantity).toBe(-30);
    }
  });
  it('săptămâna luni–duminică include ambele limite, inclusiv trecerea anului',()=>{
    const result=scopeLiveReport(report,'invoices','2026-12-28','2027-01-03','2026-12-28');
    expect(result.rows.map(r=>r[1])).toEqual(['VECHI','VIITOR','IANUARIE','CREDIT']);
    expect(result.totals[0].quantity).toBe(700);
  });
  it('luna include scadențele din lună, fără luna următoare sau scadențele lipsă',()=>{
    const result=scopeLiveReport(report,'payables','2026-12-01','2026-12-31','2026-12-28');
    expect(result.totals[0].quantity).toBe(600);
    expect(result.totals.find(t=>t.unit==='lei restanți')?.quantity).toBe(300);
    expect(scopeLiveReport(report,'invoices','2027-02-01','2027-02-28','2026-12-28').totals[0].quantity).toBe(0);
    expect(report.rows).toHaveLength(6);
  });
  it('comenzile urmează data planificată, iar stocul rămâne actual',()=>{
    const orders={...report,rows:[['MP','A','1','Produs','2026-12-28',10,'kg'],['MP','A','2','Produs','2026-12-29',20,'kg']]};
    const result=scopeLiveReport(orders,'orders','2026-12-28','2026-12-28','2026-12-28');
    expect(result.rows).toHaveLength(1);
    expect(result.totals).toEqual([{unit:'MP · kg',quantity:10}]);
    expect(scopeLiveReport(orders,'stock','2026-12-28','2026-12-28','2026-12-28')).toBe(orders);
  });
});

it('subtotalul valoric folosește doar loturile evaluate, cu lipsuri distincte',()=>{
 const rows:LiveRow[]=[['MP','A','L1',null,10,'kg',4,40,'2026-12-28'],['Ambalaje','B','L2',null,3,'buc',2,6,'2026-12-27'],['MP','C','L3',null,5,'kg',null,null,null]];
 expect(selectionTotals(rows,'stock')).toEqual([{unit:'lei valoare stoc evaluat',quantity:46},{unit:'lei · MP',quantity:40},{unit:'lei · Ambalaje',quantity:6},{unit:'loturi fără preț verificat',quantity:1}]);
 expect(selectionTotals([],'stock')[0].quantity).toBe(0);
});
