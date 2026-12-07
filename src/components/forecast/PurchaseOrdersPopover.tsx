import { format } from 'date-fns';
import { Pencil } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import type { PurchaseOrderSelection } from './EditPurchaseOrderDialog';
export interface ForecastPurchaseOrder { id:string;day:string;supplier:string;qty:number;orderDate:string|null;status:string }
const fmt=(v:number)=>v.toLocaleString('ro-RO',{maximumFractionDigits:2});
export default function PurchaseOrdersPopover({name,unit,orders,quantity,label,onEdit}:{name:string;unit:string;orders:ForecastPurchaseOrder[];quantity:number;label:string;onEdit:(order:PurchaseOrderSelection)=>void}) {
 const totals=new Map<string,number>();orders.forEach(o=>totals.set(o.supplier,(totals.get(o.supplier)||0)+o.qty));
 return <Popover><PopoverTrigger asChild><Button variant="link" size="sm" className="h-auto p-0 text-xs tabular-nums" aria-label={label}>{fmt(quantity)}</Button></PopoverTrigger>
 <PopoverContent className="w-80 max-w-[calc(100vw-2rem)] max-h-[60vh] overflow-y-auto text-xs space-y-2"><div className="font-semibold">Comandat — {name}</div>
 {[...totals].map(([supplier,qty])=><div key={supplier} className="flex justify-between gap-3 font-medium"><span>{supplier}</span><span className="tabular-nums whitespace-nowrap">{fmt(qty)} {unit}</span></div>)}
 <div className="border-t pt-1 space-y-1">{orders.map(o=><Button key={o.id} variant="ghost" className="h-auto w-full justify-start items-start gap-2 p-2 text-left whitespace-normal" aria-label={`Editează comanda ${name} de la ${o.supplier}`} onClick={()=>onEdit({id:o.id,name,unit})}><span className="flex-1 min-w-0 text-xs"><span className="font-medium">{o.supplier}</span><span className="block text-muted-foreground">Livrare {format(new Date(`${o.day}T12:00:00`),'dd.MM.yyyy')}{o.orderDate?` · comandat ${format(new Date(`${o.orderDate}T12:00:00`),'dd.MM')}`:''}</span></span><span className="text-xs tabular-nums whitespace-nowrap">{fmt(o.qty)} {unit}</span><Pencil className="h-3.5 w-3.5 shrink-0"/></Button>)}</div>
 </PopoverContent></Popover>;
}
