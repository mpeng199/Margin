import { describe, it, expect } from 'vitest';
import { fitSuggestion, type FitRow } from './fit';

const r = (id: string, paddedMin: number, priority = 4, done = false): FitRow => ({ id, content: id, priority, paddedMin, done });

describe('fitSuggestion', () => {
  it('suggests nothing when the plan fits', () => {
    expect(fitSuggestion(0, { other: [r('a', 45)], homework: [], must: [] })).toEqual([]);
  });

  it('picks one task when one is enough: lowest priority, then the smallest that covers it', () => {
    const other = [r('big', 90, 4), r('small', 45, 4), r('urgent', 45, 1)];
    expect(fitSuggestion(30, { other, homework: [], must: [] }).map((t) => t.id)).toEqual(['small']);
  });

  it('uses up lower priorities before suggesting a higher one, even when that takes more tasks', () => {
    const other = [r('report', 90, 1), r('a', 45, 4), r('b', 45, 4)];
    expect(fitSuggestion(60, { other, homework: [], must: [] }).map((t) => t.id)).toEqual(['a', 'b']);
    expect(fitSuggestion(100, { other, homework: [], must: [] }).map((t) => t.id)).toEqual(['report', 'a']);
  });

  it('takes the fewest tasks, largest first, when no single one covers it', () => {
    const other = [r('a', 45), r('b', 30), r('c', 15)];
    expect(fitSuggestion(70, { other, homework: [], must: [] }).map((t) => t.id)).toEqual(['a', 'b']);
  });

  it('leaves must-dos alone unless the other lanes cannot cover it, and skips finished tasks', () => {
    const must = [r('m', 60, 1)];
    expect(fitSuggestion(40, { other: [r('o', 45)], homework: [], must }).map((t) => t.id)).toEqual(['o']);
    expect(fitSuggestion(80, { other: [r('o', 45), r('done', 90, 4, true)], homework: [], must }).map((t) => t.id)).toEqual(['m', 'o']);
  });

  it('returns nothing when even everything open would not cover it', () => {
    expect(fitSuggestion(500, { other: [r('o', 45)], homework: [r('h', 45)], must: [r('m', 45)] })).toEqual([]);
  });
});
