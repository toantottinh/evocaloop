import { describe, expect, it } from 'vitest';
import {
  DEFAULT_DAILY_NEW_LIMIT,
  resolveDailyNewLimit,
  selectNewWordsForToday,
  selectNextSetIds,
  mergeWeeklyNewWords,
} from './quota.service.js';

describe('daily new-word limit', () => {
  it('allows zero and clamps limits to the supported range', () => {
    expect(resolveDailyNewLimit(0)).toBe(0);
    expect(resolveDailyNewLimit(101)).toBe(100);
    expect(resolveDailyNewLimit(-1)).toBe(0);
    expect(resolveDailyNewLimit(null)).toBe(DEFAULT_DAILY_NEW_LIMIT);
  });

  it('returns no new words at zero while preserving selectable words for positive limits', () => {
    const words = [{ id: 'one' }, { id: 'two' }];

    expect(selectNewWordsForToday(words, 0)).toEqual([]);
    expect(selectNewWordsForToday(words, 1)).toEqual([{ id: 'one' }]);
  });

  it('selects the next prioritized set and starts from the first without a last set', () => {
    const setIds = ['first', 'second', 'third'];

    expect(selectNextSetIds(setIds, 'first')).toEqual(['second']);
    expect(selectNextSetIds(setIds, null)).toEqual(['first']);
    expect(selectNextSetIds(setIds, 'third')).toEqual(['first']);
    expect(selectNextSetIds(setIds, 'missing')).toEqual(['first']);
    expect(selectNextSetIds(setIds, 'first', setIds.length)).toEqual([
      'second',
      'third',
      'first',
    ]);
  });

  it('keeps weekly new words in a full session without exceeding its size', () => {
    const existingWords = [{ id: 'due-1' }, { id: 'due-2' }, { id: 'learning-1' }];
    const weeklyNewWords = [{ id: 'new-1' }, { id: 'new-2' }];

    expect(mergeWeeklyNewWords(existingWords, weeklyNewWords, 3)).toEqual([
      { id: 'due-1' },
      { id: 'new-1' },
      { id: 'new-2' },
    ]);
  });
});
