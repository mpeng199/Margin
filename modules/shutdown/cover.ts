/**
 * Which answers given earlier in a shutdown already settle a task, so a later step doesn't ask about it
 * again. Pure, so the server check (flow.ts) and the screen (web/index.tsx) agree.
 */
export type Auto = 'must-do' | 'carried' | 'triaged' | 'homework';

export interface Answers {
  mustDos: string[];
  carry: { taskId: string }[];
  triage: { taskId: string; decision: 'first' | 'slot' | 'delegate' | 'drop' }[];
}

export function coverage(p: Answers) {
  // Dropped or handed off in step 2: no longer yours to do, so never a must-do.
  const gone = new Set(p.triage.filter((t) => t.decision === 'drop' || t.decision === 'delegate').map((t) => t.taskId));
  const first = p.triage.filter((t) => t.decision === 'first').map((t) => t.taskId);
  const must = new Set([...first, ...p.mustDos.filter((id) => !gone.has(id))]);
  const carried = new Set(p.carry.map((c) => c.taskId));
  const triaged = new Set(p.triage.map((t) => t.taskId));
  return {
    gone,
    /** Must-dos for the plan date: "Do First" decisions plus the ones picked in step 3. */
    must,
    /** What already covers a 72-hour deadline row, or null if it still needs an answer. */
    auto(r: { taskId?: string; homework?: boolean }): Auto | null {
      if (!r.taskId) return null;
      if (must.has(r.taskId)) return 'must-do';
      if (carried.has(r.taskId)) return 'carried';
      if (triaged.has(r.taskId)) return 'triaged';
      return r.homework ? 'homework' : null;
    },
  };
}
