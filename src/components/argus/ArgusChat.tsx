import React, { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, type UIMessage, type FileUIPart } from "ai";
import * as XLSX from "xlsx";
import { Plus, Trash2, FileSpreadsheet, Loader2, MessageSquare, BookmarkPlus, Zap, Table2, CheckCircle2, Volume2 } from "lucide-react";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { lastSeniorSql, markdownTables, stepLabel } from "@/lib/argus/chatExtras";
import { CreateReportModal } from "./ArgusAgentsDashboard";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { toast } from "@/hooks/use-custom-toast";
import {
  Conversation,
  ConversationContent,
  ConversationEmptyState,
  ConversationScrollButton,
} from "@/components/ai-elements/conversation";
import { Message, MessageContent, MessageResponse } from "@/components/ai-elements/message";
import {
  PromptInput,
  PromptInputFooter,
  PromptInputTextarea,
  PromptInputTools,
} from "@/components/ai-elements/prompt-input";
import { Tool, ToolContent, ToolHeader, ToolInput, ToolOutput } from "@/components/ai-elements/tool";
import { Shimmer } from "@/components/ai-elements/shimmer";
import { ARGUS_URL, argusFetch, argusRequest } from "@/lib/argusApi";
import argusLogo from "@/assets/argus-logo.png";
import { ARGUS_ACCEPT, MAX_FILE_BYTES, prepareArgusFile } from '@/lib/argus/prepareFile';
import { markPending, readPending, clearPending, type PendingState } from '@/lib/argus/backgroundWatch';
import { PendingAttachments, AttachFilesButton, AttachmentSubmit, SentAttachment } from './ArgusAttachments';
import { useArgusVoice } from '@/hooks/useArgusVoice';
import { readySpeech } from '@/lib/argus/voiceRules';
import { ArgusVoiceControls } from './ArgusVoiceControls';
import { argusChatPath, type ArgusMode } from '../../../supabase/functions/_shared/futureConversationRules';

type Thread = { id: string; title: string; updated_at: string; mode?: ArgusMode };
/** What the server reports about a question still waiting for its answer. */
type ServerWork = { state: PendingState; step: string | null };

const TOOL_TITLES: Record<string, string> = {
  "tool-metrici_perioada": "Analiză pe perioadă",
  "tool-interogare_date": "Citire date",
  "tool-genereaza_raport": "Raport Excel",
  "tool-cauta_legislatie_viitor": "Surse legislative și economice",
  "tool-calculeaza_impact_viitor": "Impactul în bani",
  "tool-propune_actiune": "Pregătesc o acțiune",
};

const SUGGESTIONS = [
  "Cum a mers firma săptămâna asta față de săptămâna trecută?",
  "Cine a greșit cel mai mult luna asta și unde?",
  "Care linie de producție e cea mai puțin productivă și de ce?",
  "Fă-mi un raport Excel cu recepțiile de materii prime din ultimele 30 de zile, pe furnizor.",
];

const FUTURE_SUGGESTIONS = [
  "Ce legi și taxe se schimbă anul viitor și care ne afectează firma?",
  "Ce impact are salariul minim asupra costurilor noastre? Verifică legea și cifrele firmei.",
  "Unde suntem vulnerabili anul viitor și ce ar trebui să facem mai întâi?",
  "Ce trebuie să renegociem cu clienții dacă se scumpesc transportul și ambalajele?",
];

function ActionCard({ output }: { output: any }) {
  const [st, setSt] = useState<{ status: string; error?: string; result?: any } | null>(null);
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();
  useEffect(() => {
    if (output?.id) argusFetch("action", {}, { id: output.id, decision: "status" }).then(setSt).catch(() => setSt({ status: "pending" }));
  }, [output?.id]);
  if (!output || output.eroare || !output.id) return null;
  const decide = async (decision: string) => {
    setBusy(true);
    try {
      const r = await argusFetch<any>("action", {}, { id: output.id, decision });
      setSt(r);
      if (r.status === "done") toast({ title: "Gata, s-a salvat în aplicație" });
      if (r.status === "error") toast({ variant: "destructive", title: "Nu s-a putut salva", description: r.error });
    } catch (e: any) {
      toast({ variant: "destructive", title: "Eroare", description: e.message });
    } finally { setBusy(false); }
  };
  const status = st?.status ?? "pending";
  return (
    <div className="my-2 rounded-lg border bg-card p-3 space-y-2">
      <div className="text-xs font-medium uppercase text-muted-foreground">Acțiune propusă</div>
      <div className="text-sm">{output.rezumat}</div>
      {status === "pending" && (
        <div className="flex gap-2">
          <Button size="sm" onClick={() => decide("confirm")} disabled={busy}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : "Confirmă"}
          </Button>
          <Button size="sm" variant="outline" onClick={() => decide("cancel")} disabled={busy}>Anulează</Button>
        </div>
      )}
      {status === "done" && (
        <div className="flex items-center gap-2 text-sm text-primary">
          Salvat.
          {st?.result?.link && <Button size="sm" variant="link" className="h-auto p-0" onClick={() => navigate(st.result.link)}>Deschide</Button>}
        </div>
      )}
      {status === "cancelled" && <div className="text-sm text-muted-foreground">Anulată.</div>}
      {status === "error" && <div className="text-sm text-destructive">Eroare: {st?.error}</div>}
    </div>
  );
}

function ReportCard({ output }: { output: any }) {
  const [busy, setBusy] = useState(false);
  if (!output || output.eroare) return null;
  const download = async () => {
    setBusy(true);
    try {
      const r = await argusFetch<{ randuri: any[] }>("report", {}, { interogare: output.interogare });
      const ws = XLSX.utils.json_to_sheet(
        r.randuri.map((row) =>
          Object.fromEntries(Object.entries(row).map(([k, v]) => [k, typeof v === "object" && v !== null ? JSON.stringify(v) : v])),
        ),
      );
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "Raport");
      XLSX.writeFile(wb, `${String(output.titlu || "raport-argus").replace(/[^\w\- ăâîșțĂÂÎȘȚ]/g, "").slice(0, 60)}.xlsx`);
    } catch (e: any) {
      toast({ variant: "destructive", title: "Raportul nu s-a putut descărca", description: e.message });
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="my-2 flex items-center justify-between gap-3 rounded-lg border bg-card p-3">
      <div className="flex items-center gap-3">
        <FileSpreadsheet className="h-6 w-6 text-primary" />
        <div>
          <div className="font-medium">{output.titlu}</div>
          <div className="text-xs text-muted-foreground">
            {output.descriere} · {output.total_randuri} rânduri
          </div>
        </div>
      </div>
      <Button size="sm" onClick={download} disabled={busy}>
        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : "Descarcă Excel"}
      </Button>
    </div>
  );
}

function ChatWindow({ threadId, initial, onSaved, backgroundPending, serverWork, mode }: { threadId: string; initial: UIMessage[]; onSaved: () => void; backgroundPending?: boolean; serverWork?: ServerWork | null; mode: ArgusMode }) {
  const submitVoice = useRef<(text: string) => void>(() => {});
  const voice = useArgusVoice(text => submitVoice.current(text));
  // Speech of the answer being written: starts on the first finished sentence, not at the end.
  const live = useRef<{ id: string; spoken: number; stream: ReturnType<typeof voice.startStream> } | null>(null);
  const armed = useRef(false);
  const transport = useMemo(
    () =>
      new DefaultChatTransport({
        api: `${ARGUS_URL}?action=chat`,
        fetch: argusRequest,
        body: { threadId },
      }),
    [threadId],
  );
  const { messages, sendMessage, status, stop, error, regenerate, clearError } = useChat({ id: threadId, messages: initial, transport, onFinish: ({ message, isAbort, isError, isDisconnect }) => {
    // A long analysis keeps running on the server; the watcher reloads the thread when the full answer is saved.
    if ((message.metadata as any)?.argusRun) markPending(threadId, 'Analiză lungă');
    // A dropped link is reported as an error on some browsers; refusals are cleared by the error effect below.
    else if (!isAbort && !isError && !isDisconnect) clearPending(threadId);
    onSaved();
    if (mode === 'future' && !isAbort && !isError && !isDisconnect && !(message.metadata as any)?.failed) {
      const answer = message.parts.filter(p => p.type === 'text').map(p => p.type === 'text' ? p.text : '').join('\n');
      const current = live.current;
      if (current && current.id === message.id && current.stream) voice.feed(current.stream, readySpeech(answer, current.spoken, true).chunk, true);
      else if (armed.current) void voice.speak(answer);
    }
    if (mode === 'future') { armed.current = false; if (live.current?.stream) voice.feed(live.current.stream, '', true); live.current = null; }
  } });
  useEffect(() => {
    if (error && !/network|fetch|load failed|terminated|connection|aborted/i.test(error.message)) clearPending(threadId);
  }, [error, threadId]);
  const [text, setText] = useState("");
  const [preparing, setPreparing] = useState(false);
  const [fileProgress, setFileProgress] = useState('');
  const preparedCache = useRef(new Map<string, FileUIPart>());
  const taRef = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (status === "ready") taRef.current?.focus();
  }, [status, threadId]);

  const busy = status === "submitted" || status === "streaming";
  useEffect(() => {
    if (mode !== 'future' || !armed.current || status !== 'streaming' || !voice.enabled) return;
    const m = messages[messages.length - 1];
    if (!m || m.role !== 'assistant') return;
    const answer = m.parts.filter((p: any) => p.type === 'text').map((p: any) => p.text ?? '').join('\n');
    if (!live.current || live.current.id !== m.id) live.current = { id: m.id, spoken: 0, stream: null };
    const { chunk, next } = readySpeech(answer, live.current.spoken, false);
    if (!chunk) return;
    if (!live.current.stream) live.current.stream = voice.startStream();
    voice.feed(live.current.stream, chunk);
    live.current.spoken = next;
  }, [messages, status, mode]); // eslint-disable-line react-hooks/exhaustive-deps
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!busy) { setStartedAt(null); return; }
    setStartedAt((s) => s ?? Date.now());
    const iv = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(iv);
  }, [busy]);

  const send = async (t: string, files: FileUIPart[] = []) => {
    if ((!t.trim() && !files.length) || busy || preparing) return;
    if (mode === 'future') { voice.stopPlayback(); voice.unlockAudio(); armed.current = true; live.current = null; }
    clearError();
    setPreparing(true);
    try {
      const uploaded: FileUIPart[] = [];
      for (let i = 0; i < files.length; i++) {
        const part = files[i];
        const cacheKey = `${part.filename}:${part.url}`;
        const cached = preparedCache.current.get(cacheKey);
        if (cached) { uploaded.push(cached); continue; }
        setFileProgress(`Citesc ${part.filename || 'documentul'} · ${i + 1}/${files.length}`);
        const { file, prepared } = await prepareArgusFile(part);
        const form = new FormData();
        form.append('threadId', threadId); form.append('file', file); form.append('prepared', JSON.stringify(prepared));
        const response = await argusRequest(`${ARGUS_URL}?action=attachment_upload`, { method: 'POST', body: form });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || 'Fișierul nu a putut fi încărcat.');
        const uploadedPart = result as FileUIPart;
        preparedCache.current.set(cacheKey, uploadedPart);
        uploaded.push(uploadedPart);
      }
      setFileProgress('');
      setText('');
      setPreparing(false);
      markPending(threadId, t.trim() || 'Fișiere atașate');
      await sendMessage({ text: t.trim() || 'Citește și interpretează fișierele atașate. Prezintă datele importante și concluziile.', files: uploaded });
      preparedCache.current.clear();
    } catch (error) {
      setText(t);
      toast({ title: 'Fișierul nu a putut fi trimis', description: (error as Error).message, variant: 'destructive' });
      throw error;
    } finally { setPreparing(false); setFileProgress(''); }
  };
  submitVoice.current = (question) => { void send(question).catch(() => undefined); };

  const retry = async () => {
    if (busy || preparing) return;
    if (mode === 'future') { voice.stopPlayback(); voice.unlockAudio(); armed.current = true; live.current = null; }
    clearError();
    await regenerate();
  };

  const last = messages[messages.length - 1];
  const lastIsAssistant = last?.role === "assistant";
  const lastTools = lastIsAssistant ? last.parts.filter((p: any) => typeof p.type === "string" && p.type.startsWith("tool-")).length : 0;
  const lastHasText = lastIsAssistant && last.parts.some((p: any) => p.type === "text" && p.text?.trim());
  const MAX_STEPS = 30;
  const writing = status === "streaming" && lastHasText;
  const pct = writing ? 95 : Math.min(90, Math.round(((lastTools + 1) / MAX_STEPS) * 100) + 5);
  const elapsed = startedAt ? Math.max(0, Math.round((now - startedAt) / 1000)) : 0;
  const lastFailed = lastIsAssistant && (last.metadata as any)?.failed === true;
  const longRun = lastIsAssistant && !!(last.metadata as any)?.argusRun;
  useEffect(() => {
    if (longRun && status === "ready" && !readPending().some((p) => p.threadId === threadId)) markPending(threadId, 'Analiză lungă');
  }, [longRun, status, threadId]);
  // The link to the page can drop (phone asleep, weak signal) while the server keeps working: never call that "no answer".
  const waitingServer = !!backgroundPending && !busy;
  const lost = waitingServer && serverWork?.state === "lost";
  const emptyFinish = !waitingServer && status === "ready" && !error && lastIsAssistant && !lastFailed && !longRun && !lastHasText && !last.parts.some((p: any) => p.type === "tool-genereaza_raport" || p.type === "tool-propune_actiune");

  const textOf = (m: UIMessage) => m.parts.map((p: any) => (p.type === "text" ? p.text : "")).join("\n").trim();
  const lastToolParts: any[] = lastIsAssistant ? last.parts.filter((p: any) => typeof p.type === "string" && p.type.startsWith("tool-")) : [];
  const running = lastToolParts.find((p) => p.state !== "output-available" && p.state !== "output-error");
  const currentStep = running ? stepLabel(running, true) : lastToolParts.length ? "Argus analizează ce a găsit…" : null;
  const doneSteps = lastToolParts.filter((p) => p !== running).map((p) => stepLabel(p, false));
  const tables = useMemo(() => messages.flatMap((m) => (m.role === "assistant" ? markdownTables(textOf(m)).map((t) => ({ ...t, msgId: m.id })) : [])), [messages]);
  const [tablesOpen, setTablesOpen] = useState(false);
  const [liveBusy, setLiveBusy] = useState<string | null>(null);
  const questionBefore = (idx: number) => { for (let i = idx - 1; i >= 0; i--) if (messages[i].role === "user") return textOf(messages[i]); return ""; };
  const saveLive = async (idx: number) => {
    const sql = lastSeniorSql(messages[idx]);
    if (!sql) return;
    const q = questionBefore(idx);
    setLiveBusy(messages[idx].id);
    try {
      const r = await argusFetch<any>("live_save", {}, { kind: "sql", sql, question: q, title: q.slice(0, 80) || "Raport live" });
      toast({ title: "Raport live salvat", description: r.firstRunOk ? "Îl găsești în „Agenți & Rapoarte”. Apasă Actualizează oricând — fără credite AI." : "Salvat, dar prima rulare a eșuat; încearcă Actualizează din „Agenți & Rapoarte”." });
    } catch (e: any) {
      toast({ variant: "destructive", title: "Nu s-a putut salva", description: e.message });
    } finally { setLiveBusy(null); }
  };
  const downloadTable = (t: { headers: string[]; rows: string[][]; title: string }) => {
    const ws = XLSX.utils.aoa_to_sheet([t.headers, ...t.rows.map((r) => r.map((c) => { const n = Number(c.replace(/\s/g, "").replace(/\.(?=\d{3}(\D|$))/g, "").replace(",", ".")); return c.trim() !== "" && Number.isFinite(n) ? n : c; }))]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Tabel");
    XLSX.writeFile(wb, `${t.title.replace(/[^\w\- ăâîșțĂÂÎȘȚ]/g, "").slice(0, 60) || "tabel-argus"}.xlsx`);
  };
  const [agentDraft, setAgentDraft] = useState<any | null>(null);
  const saveAsAgent = (idx: number) => {
    let q = "";
    for (let i = idx - 1; i >= 0; i--) if (messages[i].role === "user") { q = textOf(messages[i]); break; }
    const answer = textOf(messages[idx]);
    const hasTable = /\n\|.*\|/.test(answer);
    setAgentDraft({
      title: q.slice(0, 80) || "Raport din chat",
      description: "Salvat din conversația cu Argus",
      prompt_instructions:
        `Cerința: ${q}\n\nRefă aceeași analiză cu datele actuale, în același format și cu aceleași coloane/indicatori ca în exemplul de mai jos.\n\nExemplu de rezultat dorit:\n${answer.slice(0, 2500)}`,
      preferred_widget_type: hasTable ? "table" : "auto",
      schedule_type: "on_demand",
      is_public: false,
      propose: { question: q, answer: answer.slice(0, 3000) },
    });
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      {waitingServer && !lost && (
        <div role="status" className="flex items-center gap-2 border-b bg-muted px-4 py-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 shrink-0 animate-spin" />
          <span>Argus lucrează pe server la ultima întrebare{serverWork?.step ? ` — ${serverWork.step}` : ""}. Răspunsul apare aici singur și primești notificare; poți închide pagina.</span>
        </div>
      )}
      {lost && (
        <div role="alert" className="flex flex-wrap items-center gap-2 border-b border-destructive/40 bg-destructive/10 px-4 py-2 text-sm">
          <span className="text-destructive">Argus nu mai lucrează la ultima întrebare și nu a salvat un răspuns.</span>
          <Button size="sm" variant="outline" onClick={() => { clearPending(threadId); void retry(); }} disabled={busy || preparing}>Întreabă din nou</Button>
        </div>
      )}
      {tables.length > 0 && (
        <div className="mx-auto flex w-full max-w-3xl justify-end px-3 pt-2">
          <Sheet open={tablesOpen} onOpenChange={setTablesOpen}>
            <SheetTrigger asChild>
              <Button variant="outline" size="sm" className="h-7 text-xs"><Table2 className="mr-1 h-3.5 w-3.5" />Tabele din conversație ({tables.length})</Button>
            </SheetTrigger>
            <SheetContent className="w-full overflow-y-auto sm:max-w-md">
              <SheetHeader><SheetTitle>Tabele din conversație</SheetTitle></SheetHeader>
              <div className="mt-4 space-y-2">
                {tables.map((t, i) => (
                  <div key={i} className="rounded-lg border bg-card p-3">
                    <div className="text-sm font-medium">{t.title}</div>
                    <div className="text-xs text-muted-foreground">{t.headers.length} coloane · {t.rows.length} rânduri</div>
                    <div className="mt-2 flex gap-2">
                      <Button size="sm" variant="secondary" className="h-7 text-xs" onClick={() => { setTablesOpen(false); setTimeout(() => document.getElementById(`msg-${t.msgId}`)?.scrollIntoView({ behavior: "smooth", block: "start" }), 200); }}>Arată în chat</Button>
                      <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => downloadTable(t)}><FileSpreadsheet className="mr-1 h-3.5 w-3.5" />Excel</Button>
                    </div>
                  </div>
                ))}
              </div>
            </SheetContent>
          </Sheet>
        </div>
      )}
      <Conversation className="min-h-0 flex-1">
        <ConversationContent className="mx-auto w-full max-w-3xl">
          {messages.length === 0 ? (
            <ConversationEmptyState
              icon={<img src={argusLogo} alt="Argus" className="h-14 w-14" />}
              title={mode === 'future' ? 'Argus Viitor' : 'Întreabă-l pe Argus'}
              description={mode === 'future' ? undefined : 'Vede tot ce mișcă în firmă: oameni, producție, depozite, greșeli.'}
            >
              <div className="mt-4 flex flex-col items-center gap-3">
                <img src={argusLogo} alt="Argus" className="h-14 w-14" />
                <div className="text-lg font-semibold">{mode === 'future' ? 'Argus Viitor' : 'Întreabă-l pe Argus'}</div>
                <div className="grid w-full max-w-xl gap-2">
                  {(mode === 'future' ? FUTURE_SUGGESTIONS : SUGGESTIONS).map((s) => (
                    <Button
                      key={s}
                      variant="outline"
                      onClick={() => send(s)}
                      className="h-auto justify-start whitespace-normal rounded-md px-3 py-2 text-left text-sm"
                    >
                      {s}
                    </Button>
                  ))}
                </div>
              </div>
            </ConversationEmptyState>
          ) : (
            messages.map((m, idx) => (
              <React.Fragment key={m.id}>
              <div id={`msg-${m.id}`} className="scroll-mt-4" />
              <Message from={m.role}>
                <MessageContent
                  className={cn(m.role === "user" && "bg-primary text-primary-foreground")}
                >
                  {(() => {
                    const tools = m.parts.filter((p: any) => typeof p.type === "string" && p.type.startsWith("tool-"));
                    const liveMsg = busy && idx === messages.length - 1;
                    return (
                      <>
                        {tools.length > 0 && !liveMsg && (
                          <details className="text-xs text-muted-foreground">
                            <summary className="cursor-pointer select-none">Argus a verificat datele de {tools.length} ori · vezi detalii</summary>
                            <div className="mt-2 space-y-2">
                              {tools.map((p: any, i: number) => (
                                <Tool key={i} defaultOpen={false}>
                                  <ToolHeader type={p.type} state={p.state} title={TOOL_TITLES[p.type] ?? p.type} />
                                  <ToolContent>
                                    <ToolInput input={p.input} />
                                    <ToolOutput output={p.output ? JSON.stringify(p.output, null, 2).slice(0, 4000) : undefined} errorText={p.errorText} />
                                  </ToolContent>
                                </Tool>
                              ))}
                            </div>
                          </details>
                        )}
                        {m.parts.map((p: any, i) => {
                          if (p.type === "text") return <MessageResponse key={i}>{p.text}</MessageResponse>;
                          if (p.type === 'file') return <SentAttachment key={i} file={p} threadId={threadId} />;
                          if (p.type === "tool-genereaza_raport" && p.state === "output-available") return <ReportCard key={i} output={p.output} />;
                          if (p.type === "tool-propune_actiune" && p.state === "output-available") return <ActionCard key={i} output={p.output} />;
                          return null;
                        })}
                      </>
                    );
                  })()}
                </MessageContent>
              </Message>
              {m.role === "assistant" && !(idx === messages.length - 1 && busy) && (
                <div className="-mt-2 flex flex-wrap">
                  {mode === 'future' && textOf(m) && <Button variant="ghost" size="icon" className="h-7 w-7 text-muted-foreground" title="Ascultă răspunsul" aria-label="Ascultă răspunsul" disabled={!voice.enabled || voice.recording || voice.transcribing} onClick={() => { voice.unlockAudio(); void voice.speak(textOf(m)); }}><Volume2 className="h-3.5 w-3.5" /></Button>}
                  <Button variant="ghost" size="sm" className="h-7 text-xs text-muted-foreground" onClick={() => saveAsAgent(idx)}>
                    <BookmarkPlus className="mr-1 h-3.5 w-3.5" /> Salvează ca agent
                  </Button>
                  {lastSeniorSql(m) && (
                    <Button variant="ghost" size="sm" className="h-7 text-xs text-primary" disabled={liveBusy === m.id} onClick={() => saveLive(idx)}
                      title="Salvează interogarea; o actualizezi oricând din 2 clicuri, direct din Senior, fără credite AI">
                      {liveBusy === m.id ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" /> : <Zap className="mr-1 h-3.5 w-3.5" />} Salvează ca raport live
                    </Button>
                  )}
                </div>
              )}
              </React.Fragment>
            ))
          )}
          {busy && !writing && (
            <div className="rounded-lg border bg-card p-3">
              <div className="mb-2 flex items-center justify-between text-sm">
                <span className="font-medium">
                  {currentStep ?? "Argus citește întrebarea…"}
                </span>
                <span className="tabular-nums text-muted-foreground">{elapsed}s</span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-muted">
                <div className="h-full rounded-full bg-primary transition-all duration-700" style={{ width: `${pct}%` }} />
              </div>
              {doneSteps.length > 0 && (
                <ul className="mt-2 space-y-0.5 text-xs text-muted-foreground">
                  {doneSteps.slice(-4).map((l, i) => <li key={i} className="flex items-center gap-1.5"><CheckCircle2 className="h-3 w-3 text-primary" />{l}</li>)}
                </ul>
              )}
              <div className="mt-2 text-xs text-muted-foreground">
                Pasul {lastTools} din max {MAX_STEPS}. Citirile din Senior pot dura 20–60 de secunde. Poți apăsa Stop oricând.
              </div>
            </div>
          )}
          {emptyFinish && (
            <div className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm">
              <div className="font-medium text-destructive">Argus a terminat, dar nu a scris un răspuns.</div>
              <div className="mt-1 text-muted-foreground">Nu mai trebuie să aștepți. Încearcă din nou sau reformulează mai precis (perioadă, linie, produs).</div>
              <Button size="sm" className="mt-2" onClick={retry} disabled={busy || preparing}>Încearcă din nou</Button>
            </div>
          )}
          {lastFailed && status === "ready" && !error && (
            <div>
              <Button size="sm" variant="outline" onClick={retry} disabled={busy || preparing}>Încearcă din nou</Button>
            </div>
          )}
          {error && !waitingServer && (
            <div className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
              {error.message}
              <div>
                <Button size="sm" variant="outline" className="mt-2" onClick={retry} disabled={busy || preparing}>Încearcă din nou</Button>
              </div>
            </div>
          )}
        </ConversationContent>
        <ConversationScrollButton />
      </Conversation>
      <div className="mx-auto w-full max-w-3xl p-3">
        {mode === 'future' && (voice.notice || voice.recording || voice.transcribing || voice.playing) && <div role="status" className="mb-2 text-xs text-muted-foreground">{voice.recording ? 'Te ascult…' : voice.transcribing ? 'Transcriu întrebarea…' : voice.playing ? 'Argus vorbește…' : voice.notice}</div>}
        {fileProgress && <div role="status" className="mb-2 flex items-center gap-2 text-xs text-muted-foreground"><Loader2 className="h-3.5 w-3.5 animate-spin" />{fileProgress}</div>}
        <PromptInput onSubmit={(msg) => send(msg.text ?? "", msg.files)} accept={ARGUS_ACCEPT} multiple maxFiles={5} maxFileSize={MAX_FILE_BYTES}
          onError={(err) => toast({ title: 'Fișier neacceptat', description: err.code === 'max_files' ? 'Poți atașa până la 5 fișiere la un mesaj.' : err.code === 'max_file_size' ? 'Fiecare fișier poate avea cel mult 25 MB.' : 'Alege poze JPG/PNG/WebP, PDF, Excel, Word (.docx), CSV sau TXT.', variant: 'destructive' })}>
          <PendingAttachments disabled={busy || preparing || voice.recording || voice.transcribing} />
          <PromptInputTextarea
            ref={taRef}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={mode === 'future' ? 'Ce vrei să afli despre viitorul firmei?' : 'Întreabă-l pe Argus sau atașează un document…'}
            disabled={preparing || voice.recording || voice.transcribing}
            autoFocus
          />
          <PromptInputFooter className="justify-between">
            <PromptInputTools><AttachFilesButton disabled={busy || preparing || voice.recording || voice.transcribing} />{mode === 'future' && <ArgusVoiceControls voice={voice} disabled={busy || preparing} />}</PromptInputTools>
            <AttachmentSubmit status={status} preparing={preparing || voice.recording || voice.transcribing} text={text} onStop={stop} />
          </PromptInputFooter>
        </PromptInput>
      </div>
      <CreateReportModal
        open={!!agentDraft}
        onOpenChange={(o) => !o && setAgentDraft(null)}
        initial={agentDraft}
        onCreated={() => {
          setAgentDraft(null);
          toast({ title: "Agent salvat", description: "Îl găsești în tabul „Agenți & Rapoarte”." });
        }}
      />
    </div>
  );
}

export default function ArgusChat({ threadId, mode = 'general' }: { threadId?: string; mode?: ArgusMode }) {
  const navigate = useNavigate();
  const [threads, setThreads] = useState<Thread[]>([]);
  const [initial, setInitial] = useState<UIMessage[] | null>(null);
  const [loadErr, setLoadErr] = useState<string | null>(null);

  const loadThreads = () => argusFetch<Thread[]>("threads", { mode }).then(setThreads).catch((e) => setLoadErr(e.message));
  const [reloadKey, setReloadKey] = useState(0);
  const [bgPending, setBgPending] = useState(false);
  const [serverWork, setServerWork] = useState<ServerWork | null>(null);
  useEffect(() => {
    setServerWork(null);
    const progress = (e: Event) => { const d = (e as CustomEvent).detail; if (d?.threadId === threadId) setServerWork({ state: d.state, step: d.step }); };
    window.addEventListener("argus-progress", progress);
    return () => window.removeEventListener("argus-progress", progress);
  }, [threadId]);
  useEffect(() => {
    const sync = () => setBgPending(!!threadId && readPending().some((p) => p.threadId === threadId));
    const done = (e: Event) => { if ((e as CustomEvent).detail === threadId) setReloadKey((k) => k + 1); loadThreads(); };
    sync();
    window.addEventListener("argus-pending-changed", sync);
    window.addEventListener("argus-done", done);
    return () => { window.removeEventListener("argus-pending-changed", sync); window.removeEventListener("argus-done", done); };
  }, [threadId]);
  useEffect(() => {
    loadThreads();
  }, []);

  useEffect(() => {
    setInitial(null);
    if (!threadId) return;
    let active = true;
    setLoadErr(null);
    argusFetch<{ messages: UIMessage[]; thread: Thread }>("messages", { id: threadId })
      .then((r) => { if (!active) return; if ((r.thread.mode ?? 'general') !== mode) navigate(argusChatPath(r.thread.mode, threadId), { replace: true }); else setInitial(r.messages ?? []); })
      .catch((e) => {
        if (!active) return;
        if (/nu există/i.test(e.message)) {
          toast({ title: "Conversația nu mai există", description: "Pornește una nouă." });
          navigate(argusChatPath(mode), { replace: true });
        } else setLoadErr(e.message);
      });
    return () => { active = false; };
  }, [threadId, reloadKey, mode]);

  const newThread = async () => {
    try {
      const t = await argusFetch<Thread>("create_thread", {}, { mode });
      setThreads((x) => [t, ...x]);
      navigate(argusChatPath(mode, t.id));
    } catch (e: any) {
      toast({ variant: "destructive", title: "Eroare", description: e.message });
    }
  };
  const del = async (id: string) => {
    try {
      await argusFetch("delete_thread", { id }, {});
      setThreads((x) => x.filter((t) => t.id !== id));
      if (id === threadId) navigate(argusChatPath(mode));
    } catch (error) { toast({ variant: 'destructive', title: 'Conversația nu a fost ștearsă', description: (error as Error).message }); }
  };

  const started = useRef(false);
  useEffect(() => {
    if (mode === 'future' && !threadId && !started.current) { started.current = true; void newThread(); }
  }, [mode, threadId]); // eslint-disable-line react-hooks/exhaustive-deps

  const [showList, setShowList] = useState(false);
  return (
    <div className={cn('relative flex overflow-hidden border bg-background', mode === 'future' ? 'h-[calc(100dvh-255px)] min-h-[330px] rounded-md md:h-[calc(100dvh-225px)] lg:h-[calc(100dvh-165px)]' : 'h-[calc(100vh-190px)] min-h-[520px] rounded-xl')}>
      {showList && <div className="absolute inset-0 z-10 bg-background/60 md:hidden" onClick={() => setShowList(false)} />}
      <aside className={cn(
        "w-64 shrink-0 flex-col border-r bg-muted/30 md:flex md:static",
        showList ? "absolute inset-y-0 left-0 z-20 flex w-[85%] max-w-xs bg-background shadow-xl" : "hidden",
      )}>
        <div className="p-3">
          <Button className="w-full" onClick={() => { setShowList(false); newThread(); }}>
            <Plus className="mr-2 h-4 w-4" /> Conversație nouă
          </Button>
        </div>
        <div className="flex-1 space-y-1 overflow-y-auto px-2 pb-2">
          {threads.map((t) => (
            <div
              key={t.id}
              className={cn(
                "group flex items-center gap-1 rounded-md text-sm",
                t.id === threadId ? "bg-primary/10 text-primary" : "hover:bg-muted",
              )}
            >
              <Button variant="ghost" className="flex h-auto min-w-0 flex-1 items-center justify-start gap-2 px-2 py-2 text-left font-normal" onClick={() => { setShowList(false); navigate(argusChatPath(mode, t.id)); }}>
                <MessageSquare className="h-4 w-4 shrink-0" />
                <span className="truncate">{t.title}</span>
              </Button>
              <Button variant="ghost" size="icon" className="h-8 w-8 shrink-0 md:opacity-0 md:group-hover:opacity-100" onClick={() => del(t.id)} aria-label="Șterge conversația" title="Șterge conversația">
                <Trash2 className="h-4 w-4 text-muted-foreground hover:text-destructive" />
              </Button>
            </div>
          ))}
        </div>
      </aside>
      <section className="flex min-w-0 flex-1 flex-col">
        <div className="flex items-center gap-2 border-b p-2 md:hidden">
          <Button size="sm" variant="outline" onClick={() => setShowList(true)}>
            <MessageSquare className="mr-2 h-4 w-4" /> Conversații ({threads.length})
          </Button>
          <Button size="sm" variant="ghost" onClick={newThread}><Plus className="h-4 w-4" /></Button>
        </div>
        <div className="min-h-0 flex-1">
        {loadErr ? (
          <div className="p-6 text-sm text-destructive">{loadErr}</div>
        ) : !threadId ? (
          <div className="flex h-full flex-col items-center justify-center gap-4 p-6 text-center">
            <img src={argusLogo} alt="Argus" className="h-20 w-20" />
            <div className="text-xl font-semibold">{mode === 'future' ? 'Argus Viitor' : 'Argus te ascultă'}</div>
            {mode !== 'future' && <p className="max-w-md text-sm text-muted-foreground">Pornește o conversație ca să întrebi orice despre firmă sau să ceri un raport.</p>}
            <Button onClick={newThread}>
              <Plus className="mr-2 h-4 w-4" /> Conversație nouă
            </Button>
          </div>
        ) : initial === null ? (
          <div className="flex h-full items-center justify-center">
            <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
          </div>
        ) : (
          <ChatWindow key={`${threadId}:${reloadKey}`} threadId={threadId} initial={initial} onSaved={loadThreads} backgroundPending={bgPending} serverWork={serverWork} mode={mode} />
        )}
        </div>
      </section>
    </div>
  );
}
