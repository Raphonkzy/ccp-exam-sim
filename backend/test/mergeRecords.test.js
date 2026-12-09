import { describe, it, expect } from 'vitest';
import {
  recordKey, mergeAnswerRecords, mergeFlashRecords, mergeSettings, validateSettingsPatch,
} from '../src/services/progress.js';

const a = (ts, selected, correct = true) => ({ ts, selected, correct, mode: 'practice' });

describe('merge functions', () => {
  it('dedupes answer records and counts added', () => {
    const r = mergeAnswerRecords([a(1, ['A', 'B'])], [a(1, ['B', 'A']), a(2, ['C'], false)]);
    expect(r.added).toBe(1);
    expect(r.merged.map((x) => x.ts)).toEqual([1, 2]);
    expect(recordKey(a(1, ['B', 'A']))).toBe(recordKey(a(1, ['A', 'B'])));
  });
  it('is idempotent and commutative', () => {
    const x = [a(3, ['A']), a(1, ['B'])];
    const y = [a(2, ['C']), a(1, ['B'])];
    expect(mergeAnswerRecords(x, y).merged).toEqual(mergeAnswerRecords(y, x).merged);
    expect(mergeAnswerRecords(x, x).added).toBe(0);
  });
  it('merges flash records', () => {
    const r = mergeFlashRecords([{ ts: 1, knew: true }], [{ ts: 1, knew: true }, { ts: 2, knew: false }]);
    expect(r.added).toBe(1);
    expect(r.merged).toHaveLength(2);
  });
  it('merges and validates settings', () => {
    expect(mergeSettings({ lang: 'en', theme: 'dark' }, { dailyGoal: 5 })).toEqual({ lang: 'en', theme: 'dark', dailyGoal: 5 });
    expect(validateSettingsPatch({ dailyGoal: 200, theme: 'dark' }).ok).toBe(true);
    expect(validateSettingsPatch({ dailyGoal: 201 }).ok).toBe(false);
    expect(validateSettingsPatch({ dailyGoal: 1.5 }).ok).toBe(false);
    expect(validateSettingsPatch({ lang: 'id' }).ok).toBe(false);
    expect(validateSettingsPatch({ showIndonesian: 'yes' }).ok).toBe(false);
  });
});
