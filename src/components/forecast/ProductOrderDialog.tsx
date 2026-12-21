import React, { useEffect, useState } from 'react';
import { DndContext, KeyboardSensor, PointerSensor, TouchSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core';
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { ArrowDown, ArrowUp, GripVertical, Loader2 } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { isListTail, productOrderKey } from '@/lib/purchaseDocumentOrder';

interface Item { key: string; name: string }
interface Group { group: string; items: Item[] }

const SortRow: React.FC<{ item: Item; first: boolean; last: boolean; onStep: (by: number) => void }> = ({ item, first, last, onStep }) => {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: item.key });
  return (
    <div ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }}
      className={`flex items-center gap-1 rounded-md border bg-card px-1.5 py-1 ${isDragging ? 'relative z-10 shadow-lg' : ''}`}>
      <button type="button" {...attributes} {...listeners} aria-label={`Trage ${item.name}`} className="touch-none cursor-grab rounded p-1 text-muted-foreground hover:bg-muted"><GripVertical className="h-4 w-4" /></button>
      <span className="flex-1 truncate text-sm">{item.name}</span>
      <Button size="icon" variant="ghost" className="h-7 w-7" disabled={first} aria-label={`Mută ${item.name} mai sus`} onClick={() => onStep(-1)}><ArrowUp className="h-3.5 w-3.5" /></Button>
      <Button size="icon" variant="ghost" className="h-7 w-7" disabled={last} aria-label={`Mută ${item.name} mai jos`} onClick={() => onStep(1)}><ArrowDown className="h-3.5 w-3.5" /></Button>
    </div>
  );
};

/** The buyer arranges the products of each group once; the projection and the order documents keep that order. */
const ProductOrderDialog: React.FC<{
  open: boolean; onOpenChange: (open: boolean) => void; groups: { group: string; items: { name: string }[] }[];
  saved: string[]; saving: boolean; error?: string | null; onSave: (order: string[]) => void;
}> = ({ open, onOpenChange, groups, saved, saving, error, onSave }) => {
  const [draft, setDraft] = useState<Group[]>([]);
  useEffect(() => {
    if (open) setDraft(groups.map((g) => ({ group: g.group, items: g.items.filter((i) => !isListTail(i.name)).map((i) => ({ key: productOrderKey(i.name), name: i.name })) })).filter((g) => g.items.length));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 150, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const reorder = (group: string, from: number, to: number) => setDraft((d) => d.map((g) => g.group === group ? { ...g, items: arrayMove(g.items, from, to) } : g));
  const onDragEnd = (group: Group) => (e: DragEndEvent) => {
    if (!e.over || e.active.id === e.over.id) return;
    reorder(group.group, group.items.findIndex((i) => i.key === e.active.id), group.items.findIndex((i) => i.key === e.over!.id));
  };
  const submit = () => {
    const shown = draft.flatMap((g) => g.items.map((i) => i.key));
    // Products not on screen now (no demand in this period) keep the place they had, after the visible ones.
    onSave([...shown, ...saved.filter((k) => !shown.includes(k))]);
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl max-h-[90dvh] flex flex-col">
        <DialogHeader>
          <DialogTitle>Ordinea produselor</DialogTitle>
          <DialogDescription>Trage produsele în ordinea dorită, în fiecare grupă. Ordinea rămâne aceeași în fiecare zi, pentru toată echipa, și apare la fel în comenzi și manifest. Lolo Biondo, Test și Test2 rămân la final.</DialogDescription>
        </DialogHeader>
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto pr-1">
          {draft.map((g) => (
            <section key={g.group} className="space-y-1">
              <h3 className="text-sm font-semibold">{g.group}</h3>
              <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd(g)}>
                <SortableContext items={g.items.map((i) => i.key)} strategy={verticalListSortingStrategy}>
                  <div className="space-y-1">{g.items.map((item, i) => (
                    <SortRow key={item.key} item={item} first={i === 0} last={i === g.items.length - 1} onStep={(by) => reorder(g.group, i, i + by)} />))}</div>
                </SortableContext>
              </DndContext>
            </section>))}
          {!draft.length && <p className="text-sm text-muted-foreground">Nu există produse de aranjat.</p>}
        </div>
        {error && <p className="text-sm text-destructive" role="alert">Ordinea nu s-a salvat: {error}</p>}
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Renunță</Button>
          <Button onClick={submit} disabled={saving || !draft.length}>{saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Salvează ordinea</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
export default ProductOrderDialog;
