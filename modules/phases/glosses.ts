/**
 * Phase names and their plain-language glosses (SPEC 4.10). Pure, so the web half can import it.
 * The names are the plan's own words; the gloss goes wherever a name is shown, word for word, so screens agree.
 */
export type Phase = 'stabilize' | 'recover' | 'rebuild';

export const PHASE_NAMES: Record<Phase, string> = { stabilize: 'Stabilize', recover: 'Recover', rebuild: 'Rebuild' };

export const PHASE_GLOSS: Record<Phase, string> = {
  stabilize: 'Weeks 1–2: hold the stop, sleep first, nothing new.',
  recover: 'Weeks 3–8: keep the basics steady; still nothing new.',
  rebuild: 'Month 3 on: add back one thing at a time, after steady weeks.',
};
