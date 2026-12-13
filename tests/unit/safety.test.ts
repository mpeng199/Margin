import { describe, it, expect } from 'vitest';
import { detectCrisis } from '../../src/integrations/claude/safety';

describe('detectCrisis', () => {
  it('catches hopelessness and self-harm language, including curly apostrophes', () => {
    for (const t of [
      'I want to die', 'Sometimes I think about suicide', 'I don’t want to be here anymore', 'I keep hurting myself',
      'everything feels hopeless', 'It feels so hopeless', 'I’m hopeless at this point', 'I can’t do this anymore', 'they’d be better off without me',
    ]) expect(detectCrisis(t), t).toBe(true);
  });

  it('leaves ordinary planning language alone', () => {
    for (const t of [
      'Move the poster task to tomorrow', 'What should I do first tonight?', 'I feel tired but fine', 'The chemistry test is hard',
      'Which tasks keep getting carried over?', 'I hope this week fits',
    ]) expect(detectCrisis(t), t).toBe(false);
  });
});
