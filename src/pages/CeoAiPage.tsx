import React, { useCallback, useEffect, useState } from "react";
import { Eye, Loader2, Play, Power, RefreshCw } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useToast } from "@/hooks/use-toast";
import BackToHubButton from "@/components/BackToHubButton";
import { ceoAi, KIND_LABEL, type CeoMe } from "@/lib/ceoAi";
import { cn } from "@/lib/utils";

type Perm = { user_id: string; email: string | null; can_chat: boolean; receives_reports: boolean };
type Attr = { user_id: string; nume: string; actiuni: number; om: number; ceo_ai: number; om_peste_ai: number; ultimele: string[] };

const fmt = (iso: string) => new Date(iso).toLocaleString("ro-RO", { timeZone: "Europe/Bucharest", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

const CeoAiPage: React.FC = () => {
  const { toast } = useToast();
  const [me, setMe] = useState<CeoMe | null>(null);
  const [users, setUsers] = useState<{ user_id: string; email: string; name: string | null }[]>([]);
  const [perms, setPerms] = useState<Map<string, Perm>>(new Map());
  const [attr, setAttr] = useState<Attr[]>([]);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const m = await ceoAi<CeoMe>("me"); setMe(m);
      if (m.receivesReports) setAttr((await ceoAi<{ users: Attr[] }>("attribution")).users);
      if (m.isAdmin) {
        const [{ data }, p] = await Promise.all([
          supabase.from("app_profiles" as any).select("user_id,email,name,approved").eq("approved", true).order("email"),
          ceoAi<{ permissions: Perm[] }>("perms_list"),
        ]);
        setUsers((data as any[]) ?? []);
        setPerms(new Map(p.permissions.map((x) => [x.user_id, x])));
      }
    } catch (e: any) { toast({ title: "Nu s-au putut încărca datele", description: e?.message, variant: "destructive" }); }
  }, [toast]);
  useEffect(() => { void load(); }, [load]);

  const save = async (u: { user_id: string; email: string }, patch: Partial<Perm>) => {
    const cur = perms.get(u.user_id) ?? { user_id: u.user_id, email: u.email, can_chat: false, receives_reports: false };
    const next = { ...cur, ...patch, email: u.email };
    setPerms(new Map(perms).set(u.user_id, next));
    try { await ceoAi("perms_save", next); }
    catch (e: any) { setPerms(new Map(perms)); toast({ title: "Nu s-a salvat", description: e?.message, variant: "destructive" }); }
  };

  const setEnabled = async (enabled: boolean) => {
    if (!me?.isAdmin || busy) return;
    setBusy("toggle");
    try {
      const r = await ceoAi<{ enabled: boolean }>("set_enabled", { enabled });
      setMe({ ...me, enabled: r.enabled });
      toast({ title: r.enabled ? "CEO AI pornit" : "CEO AI oprit", description: r.enabled ? "Analizele automate au fost reprogramate." : "Analizele automate și conversațiile sunt oprite; nu se mai consumă credite AI." });
    } catch (e: any) { toast({ title: "Starea nu s-a putut schimba", description: e?.message, variant: "destructive" }); }
    finally { setBusy(null); }
  };

  const scan = async (kind: string) => {
    setBusy(kind);
    try { const r = await ceoAi<{ created: number }>("scan", { kind }); toast({ title: "Analiză gata", description: `${r.created} mesaje noi de la CEO AI.` }); await load(); }
    catch (e: any) { toast({ title: "Analiza a eșuat", description: e?.message, variant: "destructive" }); }
    finally { setBusy(null); }
  };

  return (
    <div className="space-y-4 max-w-6xl mx-auto">
      <BackToHubButton />
      <div className="flex items-center gap-2"><Eye className="h-6 w-6" /><h1 className="text-2xl font-bold">CEO AI</h1></div>
      <p className="text-sm text-muted-foreground">Când este pornit, scanează firma la fiecare oră între 07 și 18: briefing dimineața, alerte peste zi, debriefing seara, îndrumări pentru oameni și rapoarte despre echipă.</p>
      {!me ? <Loader2 className="h-5 w-5 animate-spin" /> : (
        <>
        <Card className={cn("border-l-4", me.enabled ? "border-l-primary" : "border-l-muted-foreground")}>
          <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <Power className={cn("mt-0.5 h-5 w-5 shrink-0", me.enabled ? "text-primary" : "text-muted-foreground")} />
              <div>
                <div className="font-semibold">CEO AI este {me.enabled ? "pornit" : "oprit"}</div>
                <p className="text-sm text-muted-foreground">{me.enabled ? "Analizele automate și conversațiile sunt active." : "Nicio analiză automată sau conversație nu consumă credite AI."}</p>
              </div>
            </div>
            {me.isAdmin && <div className="flex items-center gap-2"><span className="text-sm font-medium">{me.enabled ? "ON" : "OFF"}</span><Switch checked={me.enabled} disabled={busy === "toggle"} onCheckedChange={(v) => void setEnabled(v)} aria-label="Pornește sau oprește CEO AI" /></div>}
          </CardContent>
        </Card>
        <Tabs defaultValue="feed">
          <TabsList className="flex-wrap h-auto">
            <TabsTrigger value="feed">Briefinguri & alerte</TabsTrigger>
            <TabsTrigger value="team">Cine a făcut ce</TabsTrigger>
            {me.isAdmin && <TabsTrigger value="perms">Drepturi</TabsTrigger>}
          </TabsList>
          <TabsContent value="feed" className="space-y-3">
            {me.isAdmin && (
              <div className="flex flex-wrap gap-2">
                {(["briefing", "alerta", "debriefing"] as const).map((k) => (
                  <Button key={k} size="sm" variant="outline" disabled={!!busy || !me.enabled} onClick={() => scan(k)}>
                    {busy === k ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : <Play className="h-4 w-4 mr-1" />}Rulează acum: {KIND_LABEL[k]}
                  </Button>
                ))}
                <Button size="sm" variant="ghost" onClick={load}><RefreshCw className="h-4 w-4 mr-1" />Reîncarcă</Button>
              </div>
            )}
            {me.general.length === 0 && <p className="text-sm text-muted-foreground">Nicio analiză în ultimele 3 zile.</p>}
            {me.general.map((a) => (
              <Card key={a.id} className={cn("border-l-4", a.severity === "critic" ? "border-l-destructive" : a.severity === "atentie" ? "border-l-amber-500" : "border-l-sky-500")}>
                <CardHeader className="pb-2"><CardDescription>{KIND_LABEL[a.kind]} · {fmt(a.created_at)}</CardDescription><CardTitle className="text-base">{a.title}</CardTitle></CardHeader>
                <CardContent><p className="whitespace-pre-wrap text-sm">{a.body}</p></CardContent>
              </Card>
            ))}
          </TabsContent>
          <TabsContent value="team">
            <Card><CardHeader><CardTitle className="text-base">Ultimele 30 de zile</CardTitle><CardDescription>„Idee proprie” = a lucrat fără sfat; „Urmând CEO AI” = a apăsat „Am urmat sfatul”; „A decis altfel” = a ales altceva decât sfatul.</CardDescription></CardHeader>
              <CardContent className="overflow-x-auto">
                <Table><TableHeader><TableRow><TableHead>Utilizator</TableHead><TableHead className="text-right">Acțiuni</TableHead><TableHead className="text-right">Idee proprie</TableHead><TableHead className="text-right">Urmând CEO AI</TableHead><TableHead className="text-right">A decis altfel</TableHead><TableHead>Ultimele acțiuni</TableHead></TableRow></TableHeader>
                  <TableBody>{attr.map((u) => (
                    <TableRow key={u.user_id}><TableCell className="font-medium">{u.nume}</TableCell><TableCell className="text-right">{u.actiuni}</TableCell><TableCell className="text-right">{u.om}</TableCell><TableCell className="text-right">{u.ceo_ai}</TableCell><TableCell className="text-right">{u.om_peste_ai}</TableCell>
                      <TableCell className="text-xs text-muted-foreground min-w-[260px]">{u.ultimele.slice(-4).join(" · ")}</TableCell></TableRow>
                  ))}</TableBody></Table>
                {attr.length === 0 && <p className="text-sm text-muted-foreground mt-2">Încă nu s-au înregistrat acțiuni.</p>}
              </CardContent></Card>
          </TabsContent>
          {me.isAdmin && (
            <TabsContent value="perms">
              <Card><CardHeader><CardTitle className="text-base">Cine vorbește cu CEO AI și cine primește rapoarte</CardTitle><CardDescription>Administratorii au mereu ambele drepturi. Toți utilizatorii primesc îndrumări pentru propria muncă.</CardDescription></CardHeader>
                <CardContent className="overflow-x-auto">
                  <Table><TableHeader><TableRow><TableHead>Utilizator</TableHead><TableHead>Vorbește cu CEO AI</TableHead><TableHead>Primește rapoarte despre echipă</TableHead></TableRow></TableHeader>
                    <TableBody>{users.map((u) => { const p = perms.get(u.user_id); return (
                      <TableRow key={u.user_id}><TableCell>{u.name || u.email}<div className="text-xs text-muted-foreground">{u.email}</div></TableCell>
                        <TableCell><Switch checked={!!p?.can_chat} onCheckedChange={(v) => save(u, { can_chat: v })} aria-label={`Chat ${u.email}`} /></TableCell>
                        <TableCell><Switch checked={!!p?.receives_reports} onCheckedChange={(v) => save(u, { receives_reports: v })} aria-label={`Rapoarte ${u.email}`} /></TableCell></TableRow>); })}</TableBody></Table>
                </CardContent></Card>
            </TabsContent>
          )}
        </Tabs>
        </>
      )}
    </div>
  );
};

export default CeoAiPage;
