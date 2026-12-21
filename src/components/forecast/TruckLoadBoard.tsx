import React, { useMemo, useState } from 'react';
import { DndContext, DragOverlay, KeyboardSensor, PointerSensor, TouchSensor, useDraggable, useDroppable, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core';
import { ArrowLeft, ArrowRight, GripVertical, Plus, RotateCcw, Scissors, Truck, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { cn } from '@/lib/utils';
import { orderDocumentProducts } from '@/lib/purchaseDocumentOrder';
import type { ManifestGoods } from '@/lib/achizitii/truckOrigins';
import { distributeLoad, moveLoad, planFromLoading, MAX_TRUCKS, TRUCK_CAPACITY, type LoadPlan, type LoadedLine, type TruckLoad } from '@/lib/achizitii/truckLoads';

const n = (v: number, d = 1) => v.toLocaleString('ro-RO', { maximumFractionDigits: d });
type Line = LoadedLine<ManifestGoods>;
const dragId = (truck: number, key: string) => `${truck}::${key}`;

const Goods: React.FC<{ line: Line; overlay?: boolean }> = ({ line, overlay }) => (
  <div className={cn('min-w-0 flex-1', overlay && 'pr-2')}>
    <div className="truncate text-sm font-medium">{line.name}{line.proposed && <span className="font-normal text-muted-foreground"> · propus</span>}</div>
    <div className="truncate text-xs text-muted-foreground">{line.supplier}{line.code ? ` · ${line.code}` : ''}</div>
  </div>
);

const Row: React.FC<{ line: Line; truck: number; count: number; disabled: boolean; onMove: (to: number, qty?: number) => void }> = ({ line, truck, count, disabled, onMove }) => {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: dragId(truck, line.key), disabled });
  const [open, setOpen] = useState(false);
  const [part, setPart] = useState('');
  const others = Array.from({ length: count }, (_, i) => i).filter((i) => i !== truck);
  return (
    <div ref={setNodeRef} className={cn('flex items-center gap-1 rounded-md border bg-card px-1.5 py-1', isDragging && 'opacity-40')}>
      <button type="button" {...attributes} {...listeners} disabled={disabled} aria-label={`Trage ${line.name}`}
        className="touch-none cursor-grab rounded p-1 text-muted-foreground hover:bg-muted active:cursor-grabbing"><GripVertical className="h-4 w-4" /></button>
      <Goods line={line} />
      <div className="text-right text-xs tabular-nums">
        <div>{n(line.qty, 0)} {line.unit}</div>
        <div className="text-muted-foreground">{line.pallets === null ? 'fără normă' : `${n(line.pallets)} pal`}</div>
      </div>
      <Popover open={open} onOpenChange={(o) => { setOpen(o); if (o) setPart(''); }}>
        <PopoverTrigger asChild><Button size="icon" variant="ghost" className="h-7 w-7" disabled={disabled} aria-label={`Împarte ${line.name}`}><Scissors className="h-3.5 w-3.5" /></Button></PopoverTrigger>
        <PopoverContent className="w-64 space-y-2" align="end">
          <p className="text-sm font-medium">Mută doar o parte din {line.name}</p>
          <div className="flex items-center gap-2">
            <Input type="number" min={0} max={line.qty} value={part} onChange={(e) => setPart(e.target.value)} aria-label={`Cantitate de mutat (${line.unit})`} placeholder={`din ${n(line.qty, 0)}`} />
            <span className="text-sm text-muted-foreground">{line.unit}</span>
          </div>
          <div className="flex flex-wrap gap-2">
            {[...others, ...(count < MAX_TRUCKS ? [count] : [])].map((to) => (
              <Button key={to} size="sm" variant="outline" disabled={!(Number(part) > 0)} onClick={() => { onMove(to, Math.min(Number(part), line.qty)); setOpen(false); }}>
                pe camionul {to + 1}
              </Button>))}
          </div>
        </PopoverContent>
      </Popover>
      {truck > 0 && <Button size="icon" variant="ghost" className="h-7 w-7" disabled={disabled} aria-label={`Mută ${line.name} pe camionul ${truck}`} onClick={() => onMove(truck - 1)}><ArrowLeft className="h-3.5 w-3.5" /></Button>}
      {truck + 1 < MAX_TRUCKS && <Button size="icon" variant="ghost" className="h-7 w-7" disabled={disabled} aria-label={`Mută ${line.name} pe camionul ${truck + 2}`} onClick={() => onMove(truck + 1)}><ArrowRight className="h-3.5 w-3.5" /></Button>}
    </div>
  );
};

const Column: React.FC<{ truck: TruckLoad<ManifestGoods>; count: number; disabled: boolean; onMove: (key: string, from: number, to: number, qty?: number) => void; onRemove?: () => void }> = ({ truck, count, disabled, onMove, onRemove }) => {
  const { setNodeRef, isOver } = useDroppable({ id: `truck-${truck.index}` });
  const over = truck.pallets - TRUCK_CAPACITY;
  const lines = useMemo(() => orderDocumentProducts(truck.lines, (l) => l), [truck.lines]);
  return (
    <section ref={setNodeRef} aria-label={`Camion ${truck.index + 1}`}
      className={cn('rounded-md border-2 p-2 transition-colors', over > 0.01 ? 'border-destructive/70' : 'border-border', isOver && 'border-primary bg-primary/5')}>
      <div className="mb-2 flex items-center gap-2">
        <Truck className="h-4 w-4" /><h4 className="font-semibold">Camion {truck.index + 1}</h4>
        {onRemove && <Button size="icon" variant="ghost" className="h-6 w-6" aria-label={`Scoate camionul ${truck.index + 1}`} onClick={onRemove}><X className="h-3.5 w-3.5" /></Button>}
        <span className={cn('ml-auto text-lg font-semibold tabular-nums', over > 0.01 && 'text-destructive')}>{n(truck.pallets)}<span className="text-xs font-normal"> / {n(TRUCK_CAPACITY)} pal</span></span>
      </div>
      <div className="mb-2 h-1.5 overflow-hidden rounded bg-muted">
        <div className={cn('h-full', over > 0.01 ? 'bg-destructive' : 'bg-primary')} style={{ width: `${Math.min(100, truck.pallets / TRUCK_CAPACITY * 100)}%` }} />
      </div>
      {over > 0.01 && <p className="mb-2 text-xs font-medium text-destructive">Cu {n(over)} paleți peste — încape doar cu paleți mai înalți.</p>}
      <div className="space-y-1">
        {lines.map((l, i) => <Row key={`${l.key}-${i}`} line={l} truck={truck.index} count={count} disabled={disabled} onMove={(to, qty) => onMove(l.key, truck.index, to, qty)} />)}
        {lines.length === 0 && <p className="rounded-md border border-dashed p-4 text-center text-sm text-muted-foreground">Trage marfa aici</p>}
      </div>
    </section>
  );
};

/** Trucks of one arrival day side by side; goods move between them by drag and drop (or the arrow buttons). */
const TruckLoadBoard: React.FC<{ lines: ManifestGoods[]; plan: LoadPlan | null | undefined; onSave: (plan: LoadPlan | null) => void; disabled?: boolean; error?: string | null }> = ({ lines, plan, onSave, disabled = false, error }) => {
  const loading = useMemo(() => distributeLoad(lines, plan), [lines, plan]);
  const [dragging, setDragging] = useState<Line | null>(null);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 150, tolerance: 8 } }),
    useSensor(KeyboardSensor),
  );
  const move = (key: string, from: number, to: number, qty?: number) => onSave(moveLoad(loading, key, from, to, qty));
  const onDragEnd = (e: DragEndEvent) => {
    setDragging(null);
    const [from, key] = String(e.active.id).split('::');
    const to = e.over ? Number(String(e.over.id).replace('truck-', '')) : NaN;
    if (Number.isInteger(to) && to !== Number(from)) move(key, Number(from), to);
  };
  const count = loading.trucks.length;
  const overOne = loading.pallets - TRUCK_CAPACITY;
  if (!lines.some((l) => l.qty > 0)) return null;
  return (
    <div className="space-y-2">
      {loading.state === 'ask' && (
        <div className="rounded-md border border-crm-warning bg-crm-warning/10 p-3" role="alert">
          <p className="text-sm font-medium">Marfa are {n(loading.pallets)} paleți — cu {n(overOne)} peste un camion ({n(TRUCK_CAPACITY)}). Cum o încarci?</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <Button size="sm" disabled={disabled} onClick={() => onSave({ mode: 'split', trucks: count, split: {} })}>Restul merge pe camionul 2</Button>
            <Button size="sm" variant="outline" disabled={disabled} onClick={() => onSave({ mode: 'forced', trucks: 1, split: {} })}>Forțează tot în camionul 1 (paleți mai înalți)</Button>
          </div>
          <p className="mt-2 text-xs text-muted-foreground">Mai jos vezi cum ar arăta împărțirea pe două camioane. Poți muta marfa și de mână.</p>
        </div>)}
      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        <span>{loading.state === 'forced' ? 'Tot într-un camion, cu paleți mai înalți (ales de tine).'
          : loading.state === 'split' ? 'Împărțit automat: ce nu încape trece pe camionul următor.'
          : loading.state === 'manual' ? 'Aranjat de tine. Marfa nouă intră pe camionul 1.'
          : loading.state === 'single' ? 'Încape într-un camion.' : 'Încă nu ai ales.'}</span>
        <span className="ml-auto flex flex-wrap gap-2">
          {count < MAX_TRUCKS && loading.state !== 'ask' && <Button size="sm" variant="outline" disabled={disabled} onClick={() => onSave(planFromLoading(loading, count + 1))}><Plus className="mr-1 h-3.5 w-3.5" />Adaugă camion</Button>}
          {plan && <Button size="sm" variant="ghost" disabled={disabled} onClick={() => onSave(null)}><RotateCcw className="mr-1 h-3.5 w-3.5" />Revino la împărțirea automată</Button>}
        </span>
      </div>
      {error && <p className="text-sm text-destructive" role="alert">Aranjarea nu s-a salvat: {error}</p>}
      <DndContext sensors={sensors} onDragStart={(e) => { const [t, key] = String(e.active.id).split('::'); setDragging(loading.trucks[Number(t)]?.lines.find((l) => l.key === key) || null); }}
        onDragEnd={onDragEnd} onDragCancel={() => setDragging(null)}>
        <div className={cn('grid gap-3', count > 1 && 'md:grid-cols-2')}>
          {loading.trucks.map((t) => (
            <Column key={t.index} truck={t} count={count} disabled={disabled} onMove={move}
              onRemove={loading.state === 'manual' && t.index > 0 && t.index === count - 1 && t.lines.length === 0 ? () => onSave(count - 1 > 1 ? planFromLoadingTrim(loading) : null) : undefined} />))}
        </div>
        <DragOverlay>{dragging && <div className="flex items-center gap-2 rounded-md border bg-card px-2 py-1 shadow-lg"><Goods line={dragging} overlay /><span className="text-xs tabular-nums">{n(dragging.qty, 0)} {dragging.unit}</span></div>}</DragOverlay>
      </DndContext>
    </div>
  );
};
/** Drop the last, empty truck and keep the rest as arranged. */
function planFromLoadingTrim(loading: ReturnType<typeof distributeLoad<ManifestGoods>>): LoadPlan {
  const plan = planFromLoading({ ...loading, trucks: loading.trucks.slice(0, -1) });
  return { ...plan, trucks: loading.trucks.length - 1 };
}
export default TruckLoadBoard;
