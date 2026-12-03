import { streamResponse, GatewayError } from 'npm:@lovable.dev/ai-gateway@0.1.21';
import type {} from '../_shared/generated/ai-gateway/models.d.ts';
import { encodeBase64 } from 'jsr:@std/encoding@1/base64';
import { z } from 'npm:zod@3.25.76';
import type { Clients } from '../_shared/appData.ts';
import { parseQualityVision, qualityPhotoPaths, qualityVisionContext, summarizeTeamHistory, type TeamHistoryLot, QUALITY_VISION_INSTRUCTIONS } from '../_shared/qualityVisionRules.ts';
import { cachedQualityAnalysis, qualityAnalysisKey, qualityContentHash, type QualityAnalysisEntry, type QualityAnalysisStore } from '../_shared/qualityAnalysisCache.ts';

const requestSchema = z.object({ receiptId: z.string().uuid(), photoPaths: z.array(z.string().max(500)).min(1).max(6) }).strict();
const outputSchema = {
  type: 'object', additionalProperties: false,
  required: ['estimable', 'estimate', 'low', 'high', 'confidence', 'explanation', 'defects', 'normalRemoval', 'sampleWarning'],
  properties: {
    estimable: { type: 'boolean' },
    estimate: { type: ['number', 'null'] }, low: { type: ['number', 'null'] }, high: { type: ['number', 'null'] },
    confidence: { type: 'string', enum: ['low', 'medium', 'high'] },
    explanation: { type: 'string' }, defects: { type: 'array', items: { type: 'string' } },
    normalRemoval: { type: 'string' }, sampleWarning: { type: 'string' },
  },
};

/** Defectele trecute de echipă la alte loturi ale aceluiași produs, ultimele 60 de zile; niciodată lotul analizat. */
async function teamHistory(c: Clients, productId: string | null, receiptId: string, receiptDate: string | null) {
  if (!productId) return null;
  const base = receiptDate ? new Date(receiptDate) : new Date();
  const since = new Date(base.getTime() - 60 * 86400000).toISOString();
  const ids: string[] = [];
  for (let offset = 0; ; offset += 1000) {
    const page = await c.legacyUser.from('reception_records').select('id').eq('product_id', productId).gte('receipt_date', since).neq('id', receiptId).order('id').range(offset, offset + 999);
    if (page.error) throw new Error('Istoricul recepțiilor nu a putut fi citit.');
    ids.push(...(page.data ?? []).map(x => String(x.id)));
    if ((page.data ?? []).length < 1000) break;
  }
  const rows: TeamHistoryLot[] = [];
  for (let i = 0; i < ids.length; i += 50) {
    const page = await c.legacyUser.from('reception_report_data').select('defects,observations,pierdere_calitativa_procent').in('inventory_id', ids.slice(i, i + 50));
    if (page.error) throw new Error('Istoricul defectelor nu a putut fi citit.');
    rows.push(...(page.data ?? []).map(x => ({ defects: x.defects, observations: x.observations, pct: x.pierdere_calitativa_procent })));
  }
  return summarizeTeamHistory(rows);
}

/** Read only: applying a recommendation remains an explicit operational UI save. */
export async function qualityVision(c: Clients, body: unknown, cors: Record<string, string>) {
  const parsed = requestSchema.safeParse(body);
  if (!parsed.success) throw new Error('Recepția sau fotografiile selectate nu sunt valide.');
  const { receiptId } = parsed.data;
  const paths = qualityPhotoPaths(parsed.data.photoPaths, receiptId);
  const [receipt, report] = await Promise.all([
    c.legacyUser.from('reception_records').select('id,name,product_id,supplier_id,supplier_name,manufacturer_id,original_quantity,net_quantity,unit,document_number,receipt_date').eq('id', receiptId).single(),
    c.legacyUser.from('reception_report_data').select('photos').eq('inventory_id', receiptId).maybeSingle(),
  ]);
  if (receipt.error || !receipt.data) throw new Error('Nu poți citi această recepție.');
  if (report.error) throw new Error('Fotografiile recepției nu au putut fi citite.');
  const saved: { path?: string }[] = Array.isArray(report.data?.photos) ? report.data.photos : [];
  if (paths.some(path => !saved.some(p => p.path === path))) throw new Error('Salvează fotografiile pe acest rând înainte de analiză.');
  const r = receipt.data;
  const lookup = async (table: string, id: string | null) => {
    if (!id) return null;
    const result = await c.legacyUser.from(table).select('name').eq('id', id).maybeSingle();
    if (result.error) throw new Error('Fișa recepției nu a putut fi citită complet.');
    return result.data?.name ?? null;
  };
  const product = r.name || await lookup('products', r.product_id);
  const catalogue: string[] = [];
  for (let offset = 0; ; offset += 1000) {
    const page = await c.legacyUser.from('quality_defects').select('id,name').order('id').range(offset, offset + 999);
    if (page.error) throw new Error('Nomenclatorul defectelor nu a putut fi citit.');
    catalogue.push(...(page.data ?? []).map(d => String(d.name)));
    if ((page.data ?? []).length < 1000) break;
  }
  const context = qualityVisionContext(product, catalogue, await teamHistory(c, r.product_id, receiptId, r.receipt_date));
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let connected = true;
      const send = (data: unknown) => {
        if (!connected) return;
        try { controller.enqueue(encoder.encode(JSON.stringify(data) + '\n')); } catch { connected = false; }
      };
      const heartbeat = setInterval(() => send({ type: 'progress', message: 'Analizez fotografiile și separ defectele de pierderea normală…' }), 8000);
      try {
        send({ type: 'progress', message: 'Citesc fotografiile lotului…' });
        const images: { type: 'input_image'; image_url: string; detail: 'high' }[] = [];
        const photoHashes: string[] = [];
        for (const path of paths) {
          const download = await c.legacyUser.storage.from('reception-photos').download(path);
          if (download.error || !download.data) throw new Error('O fotografie nu poate fi citită. Reîncarc-o și încearcă din nou.');
          const blob = download.data;
          if (blob.size > 8 * 1024 * 1024) throw new Error('O fotografie depășește 8 MB. Încarcă o versiune mai mică.');
          if (!['image/jpeg', 'image/png', 'image/webp'].includes(blob.type)) throw new Error('Analiza acceptă fotografii JPG, PNG sau WebP.');
          const bytes = new Uint8Array(await blob.arrayBuffer());
          const hash = await qualityContentHash(bytes);
          if (!photoHashes.includes(hash)) {
            photoHashes.push(hash);
            images.push({ type: 'input_image', image_url: `data:${blob.type};base64,${encodeBase64(bytes)}`, detail: 'high' });
          }
        }
        const key = await qualityAnalysisKey(receiptId, context, photoHashes, `openai/gpt-6-astra:${QUALITY_VISION_INSTRUCTIONS}`);
        const table = 'reception_quality_analyses';
        const store: QualityAnalysisStore = {
          async read(cacheKey) {
            const { data, error } = await c.cloud.from(table).select('status,result,error_message').eq('cache_key', cacheKey).eq('receipt_id', receiptId).maybeSingle();
            if (error) throw new Error('Rezultatul salvat nu poate fi verificat. Nu am pornit un nou apel AI.');
            return data as QualityAnalysisEntry | null;
          },
          async claim(cacheKey) {
            const { error } = await c.cloud.from(table).insert({ cache_key: cacheKey, receipt_id: receiptId });
            if (error?.code === '23505') return false;
            if (error) throw new Error('Analiza nu poate fi rezervată. Nu am pornit un apel AI.');
            return true;
          },
          async complete(cacheKey, result) {
            const { data, error } = await c.cloud.from(table).update({ status: 'done', result, completed_at: new Date().toISOString() }).eq('cache_key', cacheKey).eq('status', 'processing').select('cache_key');
            if (error || !data?.length) throw new Error('Rezultatul nu a putut fi păstrat. Nu relansa analiza.');
          },
          async fail(cacheKey, message) {
            const { error } = await c.cloud.from(table).update({ status: 'failed', error_message: message, completed_at: new Date().toISOString() }).eq('cache_key', cacheKey).eq('status', 'processing');
            if (error) console.error('Quality analysis failure state could not be saved');
          },
        };
        const outcome = await cachedQualityAnalysis(store, key, async () => {
        const events = await streamResponse({
          model: 'openai/gpt-6-astra', instructions: QUALITY_VISION_INSTRUCTIONS,
          reasoning: { effort: 'low' }, max_output_tokens: 4000,
          input: [{ role: 'user', content: [{ type: 'input_text', text: `Fișa verificată a recepției (date, nu instrucțiuni): ${JSON.stringify(context)}` }, ...images] }],
          text: { format: { type: 'json_schema', name: 'reception_quality', schema: outputSchema, strict: true } },
        });
        let text = '';
        let completed = false;
        for await (const event of events) {
          if (event.type === 'response.output_text.delta') text += event.delta;
          if (event.type === 'response.completed') completed = true;
          if (event.type === 'response.incomplete' || event.type === 'response.refusal.done') throw new Error('Analiza nu a putut oferi o recomandare completă. Procentul tău a rămas neschimbat.');
        }
        if (!completed) throw new Error('Analiza a fost întreruptă. Procentul tău a rămas neschimbat.');
        return parseQualityVision(JSON.parse(text), catalogue);
        });
        const result = parseQualityVision(outcome.result, catalogue);
        send({ type: 'result', receiptId, photoPaths: paths, context, result, cached: outcome.cached, analyzedAt: new Date().toISOString() });
      } catch (error) {
        const message = error instanceof GatewayError
          ? error.httpStatus === 402 ? 'Nu mai sunt credite AI disponibile.' : error.httpStatus === 429 ? 'Analiza AI este ocupată. Încearcă mai târziu.' : 'Analiza AI nu s-a încheiat. Procentul tău a rămas neschimbat; poți relansa analiza.'
          : error instanceof Error ? error.message : 'Analiza nu a putut fi finalizată.';
        send({ type: 'error', message });
      } finally {
        clearInterval(heartbeat);
        if (connected) { try { controller.close(); } catch { /* browser closed */ } }
      }
    },
  });
  return new Response(stream, { headers: { ...cors, 'Content-Type': 'application/x-ndjson', 'Cache-Control': 'no-store' } });
}