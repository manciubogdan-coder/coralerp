import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { LocateFixed, RefreshCw, Search, Truck, X } from 'lucide-react';
import { useInventoryType } from '@/context/inventory-type';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { readFleet, readFleetRoute, type FleetVehicle } from '@/lib/fleet';

export default function WarehouseFleetMap() {
  const { inventoryType } = useInventoryType();
  const [selected, setSelected] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const host = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const layer = useRef<L.LayerGroup | null>(null);
  const fitted = useRef(false);
  const query = useQuery({ queryKey: ['warehouse-fleet', inventoryType], queryFn: () => readFleet(inventoryType), staleTime: 30_000, refetchInterval: 60_000, refetchIntervalInBackground: false, retry: false });
  const route = useQuery({ queryKey: ['warehouse-fleet-route', inventoryType, selected, query.data?.fetchedAt], queryFn: () => readFleetRoute(inventoryType, selected ?? ''), enabled: Boolean(selected && query.data?.destination), staleTime: 60_000, retry: false });
  const vehicles = query.data?.vehicles ?? [];
  const visible = vehicles.filter(v => v.plate.toLowerCase().includes(search.toLowerCase()));
  const vehicle = vehicles.find(v => v.plate === selected);

  function fit() {
    const points = visible.filter(v => v.lat !== null && v.lon !== null).map(v => [v.lat, v.lon] as [number, number]);
    if (query.data?.destination) points.push([query.data.destination.lat, query.data.destination.lon]);
    if (map.current && points.length) map.current.fitBounds(points, { padding: [45, 45], maxZoom: 12 });
  }
  useEffect(() => {
    if (!host.current) return;
    const m = L.map(host.current, { minZoom: 3, maxZoom: 18, scrollWheelZoom: true }).setView([46.2, 23.5], 6);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { attribution: '© OpenStreetMap contributors', maxZoom: 19 }).addTo(m);
    map.current = m;
    layer.current = L.layerGroup().addTo(m);
    const observer = new ResizeObserver(() => m.invalidateSize());
    observer.observe(host.current);
    return () => { observer.disconnect(); m.remove(); map.current = null; fitted.current = false; };
  }, []);

  useEffect(() => {
    const g = layer.current, m = map.current;
    if (!g || !m) return;
    g.clearLayers();
    for (const v of visible) {
      if (v.lat === null || v.lon === null) continue;
      const marker = L.marker([v.lat, v.lon], { icon: L.divIcon({ className: 'fleet-marker-host', html: `<span class="fleet-pin ${!v.fresh ? 'fleet-pin-stale' : v.speed > 3 ? 'fleet-pin-moving' : 'fleet-pin-stopped'} ${v.plate === selected ? 'fleet-pin-selected' : ''}"></span>`, iconSize: [22, 22], iconAnchor: [11, 11] }) });
      const label = document.createElement('span'); label.textContent = v.plate;
      marker.bindTooltip(label, { permanent: true, direction: 'right', className: 'fleet-tooltip', offset: [10, 0] });
      marker.on('click', () => setSelected(v.plate)); marker.addTo(g);
    }
    if (query.data?.destination) {
      const d = query.data.destination;
      const label = document.createElement('strong'); label.textContent = 'Coral Biogreens · descărcare';
      L.marker([d.lat, d.lon], { icon: L.divIcon({ className: 'fleet-marker-host', html: '<span class="fleet-destination">C</span>', iconSize: [26, 26] }) }).bindTooltip(label).addTo(g);
    }
    if (route.data?.route) L.polyline(route.data.route.coordinates.map(([lon, lat]) => [lat, lon] as [number, number]), { className: 'fleet-route', weight: 4 }).addTo(g);
    if (!fitted.current && visible.length) { fit(); fitted.current = true; }
  }, [query.data, search, selected, route.data]);

  function choose(v: FleetVehicle) {
    setSelected(v.plate);
    if (v.lat !== null && v.lon !== null) map.current?.setView([v.lat, v.lon], 10);
  }
  const trip = route.data?.route;
  const hm = (m: number) => `${Math.floor(m / 60)} h ${m % 60} min`;
  return <section className="relative isolate w-full min-w-0" aria-label="Hartă camioane LRD">
    <div className="mb-2 flex items-center gap-2">
      <div className="relative min-w-0 flex-1 max-w-xs"><Search className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" /><Input className="pl-8" aria-label="Caută mașina" placeholder="Număr mașină" value={search} onChange={e => setSearch(e.target.value)} /></div>
      <span className="hidden sm:block text-xs text-muted-foreground">iTrack · {vehicles.length} mașini · {query.data ? new Date(query.data.fetchedAt).toLocaleTimeString('ro-RO') : 'Se încarcă'}</span>
      <Button variant="outline" size="icon" title="Arată toate mașinile" aria-label="Arată toate mașinile" onClick={fit}><LocateFixed className="h-4 w-4" /></Button>
      <Button variant="outline" size="icon" title="Actualizează pozițiile" aria-label="Actualizează pozițiile" disabled={query.isFetching} onClick={() => void query.refetch()}><RefreshCw className={`h-4 w-4 ${query.isFetching ? 'animate-spin' : ''}`} /></Button>
    </div>
    <div className="relative h-[65vh] min-h-[380px] max-h-[800px] overflow-hidden rounded-md border border-border">
      <div ref={host} className="h-full w-full" role="region" aria-label="Pozițiile mașinilor pe hartă" />
      {(query.isPending || query.error || (!query.isPending && !vehicles.length)) && <div role="status" className="absolute inset-x-3 top-3 z-[500] bg-card p-3 text-sm text-card-foreground border border-border rounded-md">{query.error?.message ?? (query.isPending ? 'Se încarcă pozițiile iTrack…' : 'Nu sunt mașini disponibile.')}</div>}
      {vehicle && <div className="absolute bottom-3 left-3 right-3 sm:right-auto sm:w-80 z-[500] rounded-md border border-border bg-card p-3 text-card-foreground shadow-md">
        <div className="flex items-center justify-between gap-2"><strong className="flex items-center gap-2"><Truck className="h-4 w-4" />{vehicle.plate}</strong><Button size="icon" variant="ghost" aria-label="Închide detaliile mașinii" onClick={() => setSelected(null)}><X className="h-4 w-4" /></Button></div>
        <p className="text-sm">{vehicle.status} · {vehicle.speed} km/h</p>
        <p className="mt-1 text-xs text-muted-foreground">Ultima poziție: {vehicle.updatedAt.replace('T', ' ')}</p>
        <div className="mt-2 border-t border-border pt-2 text-sm">
          {!vehicle.fresh ? 'GPS neactualizat · timpul de sosire indisponibil' : !query.data?.destination ? 'Sosire la Coral: așteaptă stabilirea porții de descărcare' : route.isFetching ? 'Se calculează traseul până la Coral…' : route.data?.route ? <><strong>{trip ? `${hm(trip.minutes)} · ${Math.round(trip.km)} km` : ''}</strong>{trip && <p className="text-sm">Sosire estimată: {new Date(Date.now() + trip.minutes * 60_000).toLocaleString('ro-RO', { weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</p>}{trip && <p className="text-xs text-muted-foreground mt-1">Condus {hm(trip.drivingMinutes)} (medie de camion, cel mult 70 km/h){trip.breakMinutes + trip.restMinutes > 0 ? ` + pauze ${hm(trip.breakMinutes)}${trip.restMinutes ? ` + odihnă ${hm(trip.restMinutes)}` : ''}` : ''}.</p>}<p className="text-xs text-muted-foreground mt-1">Până la sediul Coral · un șofer odihnit la plecare, fără vamă, încărcări sau trafic live; nu confirmă destinația cursei.</p></> : route.error?.message ?? route.data?.reason ?? 'Estimare indisponibilă'}
        </div>
      </div>}
    </div>
    <div className="flex gap-1 mt-2 overflow-x-auto pb-1" aria-label="Mașini LRD">{visible.map(v => <Button key={v.plate} size="sm" variant={selected === v.plate ? 'default' : 'outline'} className="shrink-0" onClick={() => choose(v)}><span className={`fleet-dot ${!v.fresh ? 'fleet-pin-stale' : v.speed > 3 ? 'fleet-pin-moving' : 'fleet-pin-stopped'}`} />{v.plate}</Button>)}</div>
  </section>;
}
