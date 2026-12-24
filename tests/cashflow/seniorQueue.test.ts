import { describe, expect, it } from 'bun:test';
import { seniorQueue } from '../../supabase/functions/_shared/seniorQueue';
describe('LRD bridge isolation', () => {
  it('routes LRD only to its own queue', () => expect(seniorQueue({ firma: 'lrd' })).toBe('lrd_cashflow'));
  it('keeps Coral and existing callers on the original reader', () => {
    expect(seniorQueue({ firma: 'coral' })).toBe('erp_live');
    expect(seniorQueue({ sql: 'SELECT 1' })).toBe('erp_live');
    expect(seniorQueue(null)).toBe('erp_live');
  });
});