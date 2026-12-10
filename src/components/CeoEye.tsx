import React, { useCallback, useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Eye, Loader2, Send, Check, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/contexts/AuthContext";
import { ceoAi, describeClick, flushCeoEvents, KIND_LABEL, trackCeoEvent, type CeoAlert, type CeoMe } from "@/lib/ceoAi";
import { cn } from "@/lib/utils";

const sevClass = (s: CeoAlert["severity"]) =>
  s === "critic" ? "border-l-destructive" : s === "atentie" ? "border-l-amber-500" : "border-l-sky-500";

/** The CEO AI eye: records page visits and clicks, shows guidance, and chats with authorised users. */
const CeoEye: React.FC = () => {
  const { user, profile } = useAuth() as any;
  const location = useLocation();
  const navigate = useNavigate();
  const [me, setMe] = useState<CeoMe | null>(null);
  const [open, setOpen] = useState(false);
  const [chat, setChat] = useState<{ role: "user" | "assistant"; content: string }[]>([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const name = (profile?.name || user?.email || null) as string | null;
  const pathRef = useRef(location.pathname);
  pathRef.current = location.pathname;

  const load = useCallback(async () => {
    try { setMe(await ceoAi<CeoMe>("me")); } catch { /* eye stays neutral */ }
  }, []);

  useEffect(() => {
    if (!user) return;
    void load();
    const id = window.setInterval(() => { if (document.visibilityState === "visible") void load(); }, 5 * 60_000);
    return () => clearInterval(id);
  }, [user, load]);

  useEffect(() => {
    if (user && me?.enabled) trackCeoEvent(location.pathname, "A deschis pagina", name);
  }, [location.pathname, user, me?.enabled]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!user) return;
    const onClick = (e: MouseEvent) => { if (!me?.enabled) return; const a = describeClick(e.target); if (a) trackCeoEvent(pathRef.current, a, name); };
    const onHide = () => { if (document.visibilityState === "hidden") void flushCeoEvents(); };
    document.addEventListener("click", onClick, true);
    document.addEventListener("visibilitychange", onHide);
    return () => { document.removeEventListener("click", onClick, true); document.removeEventListener("visibilitychange", onHide); };
  }, [user, name, me?.enabled]);

  if (!user) return null;
  const unread = me?.enabled ? (me.mine ?? []).filter((a) => a.status === "nou") : [];
  const state = unread.some((a) => a.severity !== "info") ? "alert" : unread.length ? "note" : "calm";

  const respond = async (a: CeoAlert, status: "citit" | "urmat" | "ignorat") => {
    try { await ceoAi("respond", { alert_id: a.id, status, path: location.pathname }); await load(); }
    catch (e: any) { setError(e?.message ?? "Nu s-a putut salva."); }
  };

  const send = async () => {
    const text = draft.trim();
    if (!text || busy) return;
    const next = [...chat, { role: "user" as const, content: text }];
    setChat(next); setDraft(""); setBusy(true); setError(null);
    try {
      const r = await ceoAi<{ answer: string }>("chat", { messages: next.slice(-20), path: location.pathname });
      setChat([...next, { role: "assistant", content: r.answer }]);
    } catch (e: any) { setError(e?.message ?? "CEO AI nu a răspuns."); setDraft(text); setChat(chat); }
    finally { setBusy(false); }
  };

  return (
    <Popover open={open} onOpenChange={(o) => { setOpen(o); if (o) void load(); }}>
      <PopoverTrigger asChild>
        <Button variant="outline" size="sm" data-ceo-ignore aria-label="CEO AI" title={me?.enabled ? "CEO AI — urmărește și te îndrumă" : "CEO AI — oprit"} className="relative">
          <Eye className={cn("h-4 w-4", state === "alert" && "text-amber-500 animate-pulse", state === "note" && "text-sky-500")} />
          {unread.length > 0 && (
            <span className="absolute -top-1 -right-1 h-4 min-w-4 px-1 rounded-full bg-amber-500 text-[10px] leading-4 text-white">{unread.length}</span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent data-ceo-ignore align="end" className="w-[min(92vw,380px)] p-0">
        <div className="p-3 border-b">
          <div className="font-semibold flex items-center gap-2"><Eye className="h-4 w-4" /> CEO AI</div>
          <p className="text-xs text-muted-foreground">{me?.enabled ? "Vede ce se lucrează în aplicație și te atenționează dacă ceva pare greșit." : "Este oprit și nu consumă credite AI."}</p>
        </div>
        <div className="max-h-[50vh] overflow-y-auto p-3 space-y-2">
          {me && !me.enabled && <p className="text-sm text-muted-foreground">CEO AI este oprit. Un administrator îl poate porni din pagina CEO AI.</p>}
          {me?.enabled && (me.mine ?? []).length === 0 && <p className="text-sm text-muted-foreground">Nicio îndrumare pentru tine acum.</p>}
          {(me?.enabled ? me.mine : []).map((a) => (
            <div key={a.id} className={cn("border border-l-4 rounded-md p-2 text-sm", sevClass(a.severity), a.status !== "nou" && "opacity-70")}>
              <div className="text-[11px] text-muted-foreground">{KIND_LABEL[a.kind]} · {new Date(a.created_at).toLocaleString("ro-RO", { timeZone: "Europe/Bucharest", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}</div>
              <div className="font-medium">{a.title}</div>
              <p className="whitespace-pre-wrap">{a.body}</p>
              <div className="flex flex-wrap gap-1 mt-2">
                <Button size="sm" variant="secondary" onClick={() => respond(a, "urmat")}><Check className="h-3 w-3 mr-1" />Am urmat sfatul</Button>
                <Button size="sm" variant="ghost" onClick={() => respond(a, "ignorat")}><X className="h-3 w-3 mr-1" />Am decis altfel</Button>
                {a.status === "nou" && <Button size="sm" variant="ghost" onClick={() => respond(a, "citit")}>Citit</Button>}
              </div>
            </div>
          ))}
          {me?.receivesReports && (
            <Button variant="link" size="sm" className="px-0" onClick={() => { setOpen(false); navigate("/administrativ/ceo-ai"); }}>
              Vezi briefinguri, alerte și rapoartele despre echipă →
            </Button>
          )}
          {me?.enabled && me.canChat && chat.map((m, i) => (
            <div key={i} className={cn("rounded-md p-2 text-sm whitespace-pre-wrap", m.role === "user" ? "bg-muted ml-6" : "bg-primary/10 mr-6")}>{m.content}</div>
          ))}
          {error && <p className="text-sm text-destructive">{error}</p>}
        </div>
        {me?.enabled && me.canChat && (
          <div className="p-3 border-t flex gap-2">
            <Textarea value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Întreabă CEO AI…" rows={2} className="min-h-0"
              onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void send(); } }} />
            <Button size="icon" onClick={send} disabled={busy || !draft.trim()} aria-label="Trimite">{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}</Button>
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
};

export default CeoEye;
