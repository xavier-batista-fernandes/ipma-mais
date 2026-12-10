import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { monthsBetween } from '../src/query.ts';

describe('monthsBetween', () => {
    it('lists every month from the first date to the last, across years', () => {
        assert.deepEqual(monthsBetween('2025-11-20', '2026-02-01'), [
            '2025-11',
            '2025-12',
            '2026-01',
            '2026-02',
        ]);
        assert.deepEqual(monthsBetween('2026-03-01', '2026-03-31'), ['2026-03']);
        assert.deepEqual(monthsBetween('2026-04-01', '2026-03-31'), []);
    });
});
