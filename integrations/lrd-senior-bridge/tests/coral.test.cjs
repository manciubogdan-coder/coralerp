const { test } = require('node:test');
const assert = require('node:assert/strict');
const { checkSql, pollOnce } = require('../src/coral');
test('only read-only SQL', () => {
  assert.equal(checkSql('SELECT DB_NAME() db'), 'SELECT DB_NAME() db');
  for (const sql of ['DELETE FROM x', 'SELECT 1; DROP TABLE x', 'SELECT * INTO x FROM y', 'EXEC p', 'SELECT * FROM OPENQUERY(x,y)']) assert.throws(() => checkSql(sql));
});
test('LRD results use the Coral channel without touching LRD Command', async () => {
  const sent = []; let calls = 0;
  await pollOnce(async msg => { sent.push(msg); return msg.action === 'poll' ? { requests: [{ id: 'a', kind: 'sql', payload: { firma: 'lrd', sql: 'SELECT DB_NAME() db' } }] } : {}; }, async sql => { calls++; return [{ db: 'LongRoadDistribution' }]; });
  assert.equal(calls, 1); assert.deepEqual(sent[1], { action: 'result', id: 'a', result: [{ db: 'LongRoadDistribution' }] });
});
test('never executes Coral jobs or truncated reports', async () => {
  let calls = 0; const sent = [];
  await pollOnce(async msg => { sent.push(msg); return msg.action === 'poll' ? { requests: [{ id: 'a', kind: 'sql', payload: { firma: 'coral', sql: 'SELECT 1' } }, { id: 'b', kind: 'sql', payload: { firma: 'lrd', sql: 'SELECT 1' } }] } : {}; }, async () => { calls++; return Array.from({ length: 501 }, () => ({ n: 1 })); });
  assert.equal(calls, 1); assert.equal(sent.filter(m => m.error).length, 2); assert.ok(sent.every(m => !m.result));
});
test('LRD Command still receives a protocol version it accepts', () => {
  const { LRD_COMMAND_PROTOCOL } = require('../src/protocol');
  assert.ok(['6.0.0', '7.0.0', '7.1.0'].includes(LRD_COMMAND_PROTOCOL));
  const src = require('node:fs').readFileSync(require('node:path').join(__dirname, '../src/index.js'), 'utf8');
  assert.match(src, /type: "poll"[^\n]*version: LRD_COMMAND_PROTOCOL/);
});
