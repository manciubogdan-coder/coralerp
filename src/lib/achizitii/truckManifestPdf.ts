import { PDFDocument, rgb, type PDFPage } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import { loadPurchaseOrderPdfAssets, purchaseOrderFilePart, type PdfLanguage, type PurchaseOrderPdfAssets } from '../purchaseOrderPdf';
import { PURCHASE_ORDER_COMPANY } from '../purchaseOrderIdentity';
import type { ManifestCountry } from './truckOrigins';
import { orderDocumentProducts } from '../purchaseDocumentOrder';
import { documentProductName } from './productTranslations';
const ink=rgb(.075,.145,.125), green=rgb(.075,.29,.22), pale=rgb(.935,.965,.94), muted=rgb(.36,.43,.39);
const COPY = {
 ro:{title:'MANIFEST DE ÎNCĂRCARE',arrival:'Sosire la sediul Coral Biogreens (descărcare)',supplier:'Furnizor',product:'Marfă / cod',qty:'Cantitate',pallets:'Paleți',total:'TOTAL PALEȚI',subtotal:'Subtotal furnizor',unknown:'articole fără normă de palet',proposal:'propus',ordered:'comandat',truck:'Camion'},
 it:{title:'DISTINTA DI CARICO',arrival:'Arrivo presso la sede Coral Biogreens (scarico)',supplier:'Fornitore',product:'Merce / codice',qty:'Quantità',pallets:'Pallet',total:'TOTALE PALLET',subtotal:'Subtotale fornitore',unknown:'articoli senza coefficiente pallet',proposal:'proposto',ordered:'ordinato',truck:'Camion'},
 en:{title:'LOADING MANIFEST',arrival:'Arrival at Coral Biogreens premises (unloading)',supplier:'Supplier',product:'Goods / code',qty:'Quantity',pallets:'Pallets',total:'TOTAL PALLETS',subtotal:'Supplier subtotal',unknown:'items without pallet coefficient',proposal:'proposed',ordered:'ordered',truck:'Truck'},
};
const num=(n:number)=>n.toLocaleString('ro-RO',{maximumFractionDigits:2});
export async function buildTruckManifestPdf(groups: ManifestCountry[], day:string, language:PdfLanguage, assets:PurchaseOrderPdfAssets) {
 const pdf=await PDFDocument.create();pdf.registerFontkit(fontkit);const regular=await pdf.embedFont(assets.regularFont),bold=await pdf.embedFont(assets.boldFont),logo=await pdf.embedPng(assets.logo);const copy=COPY[language];
 pdf.setTitle(`${copy.title} ${day}`);pdf.setAuthor(PURCHASE_ORDER_COMPANY.name);
 let page:PDFPage;let y=0;
 const wrap=(text:string,width:number,size=9)=>{const lines:string[]=[];let line='';for(const ch of text){if(regular.widthOfTextAtSize(line+ch,size)>width){lines.push(line);line='';}line+=ch;}if(line)lines.push(line);return lines;};
 const newPage=(country:string)=>{page=pdf.addPage([595.28,841.89]);page.drawImage(logo,{x:42,y:770,width:48,height:48});page.drawText(PURCHASE_ORDER_COMPANY.name,{x:105,y:805,font:bold,size:12,color:green});page.drawText(`CUI ${PURCHASE_ORDER_COMPANY.cui}`,{x:105,y:789,font:regular,size:9,color:muted});page.drawText(PURCHASE_ORDER_COMPANY.address,{x:105,y:775,font:regular,size:8,color:muted});page.drawText(copy.title,{x:42,y:735,font:bold,size:20,color:green});page.drawText(`${country} · ${copy.arrival}: ${day.split('-').reverse().join('.')}`,{x:42,y:710,font:bold,size:11,color:ink});y=680;};
 const text=(t:string,x:number,yy:number,strong=false,size=9)=>page.drawText(t,{x,y:yy,font:strong?bold:regular,size,color:ink});
 for(const group of groups){
  // One section per truck when the buyer split the day across trucks; otherwise the whole country as before.
  const loads=group.trucks&&group.trucks.length>1?group.trucks:[{index:-1,lines:group.lines,pallets:group.pallets}];
  for(const load of loads){const place=load.index<0?group.country:`${group.country} · ${copy.truck} ${load.index+1}/${loads.length}`;newPage(place);const orderedLines=orderDocumentProducts(load.lines, l=>l);
  const header=()=>{page.drawRectangle({x:42,y:y-25,width:511,height:25,color:pale});text(copy.product,50,y-16,true);text(copy.supplier,265,y-16,true);text(copy.qty,405,y-16,true);text(copy.pallets,505,y-16,true);y-=31;};header();
  for(const l of orderedLines){
   const names=wrap(`${documentProductName(l.name,language)}${l.code?' · '+l.code:''}${l.proposed?' · '+copy.proposal:''}`,205);
   const supplier=wrap(l.supplier,130);
   const h=Math.max(28,Math.max(names.length,supplier.length)*12+8);
   if(y-h<65){newPage(place);header();}
   names.forEach((n,i)=>text(n,50,y-13-i*12));supplier.forEach((n,i)=>text(n,265,y-13-i*12));
   text(`${num(l.qty)} ${l.unit}`,405,y-13);text(l.pallets===null?'—':num(l.pallets),505,y-13);
   page.drawLine({start:{x:42,y:y-h},end:{x:553,y:y-h},thickness:.4,color:pale});y-=h;
  }
  y-=16;
  for(const supplier of [...new Set(orderedLines.map(l=>l.supplier))]){
   const subtotal=orderedLines.filter(l=>l.supplier===supplier).reduce((s,l)=>s+(l.pallets??0),0);
   for(const line of wrap(`${copy.subtotal} · ${supplier}: ${num(subtotal)}`,505)){
    if(y<85)newPage(place);text(line,42,y,true);y-=14;
   }
  }
  y-=16;
  if(y<120)newPage(place);page.drawRectangle({x:42,y:y-48,width:511,height:48,color:pale});text(`${copy.total} · ${place}: ${num(load.pallets)}`,55,y-29,true,14);y-=68;
  if(load===loads[loads.length-1]){if(loads.length>1){text(`${copy.total} · ${group.country}: ${num(group.pallets)}`,42,y,true,11);y-=18;}if(group.unknown)text(`${group.unknown} ${copy.unknown}`,42,y,false,9);}
  }
 }
 return pdf.save();
}
export async function prepareTruckManifestPdf(groups:ManifestCountry[],day:string,language:PdfLanguage){const bytes=await buildTruckManifestPdf(groups,day,language,await loadPurchaseOrderPdfAssets());return {blob:new Blob([new Uint8Array(bytes)],{type:'application/pdf'}),filename:`Camion_${day}_${purchaseOrderFilePart(groups.map(g=>g.country).join('_'))}_${language}.pdf`};}
