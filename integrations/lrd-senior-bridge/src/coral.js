// A doua legatura a aceleiasi punti: numai Cash flow LRD din Coral ERP.
const URL = 'https://coralerp.lovable.app';
function checkSql(value) {
  const sql = String(value || '').trim().replace(/;\s*$/, '');
  const bare = sql.replace(/'(?:[^']|'')*'/g, "''").replace(/--[^\n]*/g, ' ').replace(/\/\*[\s\S]*?\*\//g, ' ');
  if (!sql || sql.length > 8000 || !/^select\s/i.test(bare) || bare.includes(';') || /\b(insert|update|delete|merge|drop|alter|create|truncate|exec|execute|grant|revoke|deny|into|openrowset|opendatasource|openquery|openxml|bulk|backup|restore|dbcc|shutdown|kill|waitfor|reconfigure|xp_\w+|sp_\w+)\b/i.test(bare)) throw new Error('Numai o singura citire SELECT este permisa.');
  return sql;
}
async function pollOnce(send, query) {
  const { requests = [] } = await send({ action: 'poll' });
  for (const job of requests) {
    let result;
    try {
      if (job.kind !== 'sql' || job.payload?.firma !== 'lrd') throw new Error('Cerere invalida pentru LRD.');
      result = await query(checkSql(job.payload.sql));
      if (!Array.isArray(result) || result.length > 500) throw new Error('Raport incomplet; citirea trebuie paginata.');
      result = result.map(row => Object.fromEntries(Object.entries(row).map(([k, v]) => [k, v instanceof Date ? v.toISOString().slice(0, 19).replace('T', ' ') : typeof v === 'bigint' ? String(v) : v])));
      if (Buffer.byteLength(JSON.stringify(result)) > 3000000) throw new Error('Raport prea mare.');
    } catch {
      await send({ action: 'result', id: job.id, error: 'Senior LRD nu a putut executa citirea completa. Verifica permisiunile si conexiunea SQL.' });
      continue;
    }
    await send({ action: 'result', id: job.id, result });
  }
  return requests.length;
}
async function runCoral(config, env, log) {
  const token = env('CORAL_BRIDGE_TOKEN');
  if (!token) { log('Coral Cash flow: completeaza CORAL_BRIDGE_TOKEN in .env; LRD Command ramane activ.'); return; }
  const endpoint = env('CORAL_BRIDGE_URL');
  if (!endpoint || !/^https:\/\//.test(endpoint)) { log('Coral Cash flow: completeaza CORAL_BRIDGE_URL din instructiuni.'); return; }
  const send = async message => {
    const res = await fetch(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-bridge-token': token }, body: JSON.stringify(message), signal: AbortSignal.timeout(15000) });
    if (!res.ok) throw new Error('Coral Cash flow: HTTP ' + res.status + (res.status === 401 ? ' — verifica CORAL_BRIDGE_TOKEN.' : ''));
    return res.json();
  };
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const mssql = require('mssql');
  log('Coral Cash flow: legatura LRD pornita, separata de LRD Command (' + URL + ').');
  for (;;) {
    let pool;
    try {
      pool = await new mssql.ConnectionPool({ ...config, requestTimeout: 25000, pool: { max: 2, min: 0 } }).connect();
      for (;;) { const count = await pollOnce(send, sql => pool.request().query(sql).then(r => r.recordset)); if (count) log('Coral Cash flow: ' + count + ' citiri LRD finalizate.'); await sleep(1000); }
    } catch (e) { log(e.message.startsWith('Coral Cash flow:') ? e.message : 'Coral Cash flow: conexiunea a fost intrerupta; reincerc.'); }
    finally { if (pool) await pool.close().catch(() => {}); }
    await sleep(5000);
  }
}
module.exports = { checkSql, pollOnce, runCoral };
