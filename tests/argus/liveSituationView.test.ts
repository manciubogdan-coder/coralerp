import { describe, expect, it } from 'bun:test';
import { selectLiveRows, selectionTotals, partnerSubtotals, type LiveRow } from '../../src/lib/liveSituationView';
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