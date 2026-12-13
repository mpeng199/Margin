/**
 * When the plan is over capacity, the Plan page suggests open tasks to make optional so it fits.
 * Lower priorities are used up first (priority 4 is "none"): a p1 is only suggested when the p2–p4 tasks
 * together can't cover the overage. Within that pool, one task that covers it beats several (the smallest
 * such task), otherwise the largest go first. Must-dos are only suggested when the other lanes can't cover it.
 */
export interface FitRow { id: string; content: string; priority: number; paddedMin: number; done: boolean }

export function fitSuggestion<T extends FitRow>(overMin: number, lanes: { other: T[]; homework: T[]; must: T[] }): T[] {
  if (overMin <= 0) return [];
  const open = (rows: T[]) => rows.filter((t) => !t.done);
  const choose = (pool: T[]): T[] | null => {
    const single = pool.filter((t) => t.paddedMin >= overMin).sort((a, b) => b.priority - a.priority || a.paddedMin - b.paddedMin)[0];
    if (single) return [single];
    const out: T[] = [];
    let sum = 0;
    for (const t of [...pool].sort((a, b) => b.paddedMin - a.paddedMin || b.priority - a.priority)) {
      out.push(t);
      sum += t.paddedMin;
      if (sum >= overMin) return out;
    }
    return null;
  };
  /** The least important tiers that can cover it: priority 4 alone, then 3–4, then 2–4, then all. */
  const byTier = (pool: T[]): T[] | null => {
    for (const floor of [4, 3, 2, 1]) {
      const picked = choose(pool.filter((t) => t.priority >= floor));
      if (picked) return picked;
    }
    return null;
  };
  const rest = [...open(lanes.other), ...open(lanes.homework)];
  return byTier(rest) ?? byTier([...rest, ...open(lanes.must)]) ?? [];
}
