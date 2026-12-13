/**
 * A scripted stand-in for Claude: no network, no account, the same answer every time.
 * The dev daemon turns it on with POST /api/ai/dev/scripted so browser tests and demos can drive Ask,
 * change sets and the care path. It calls Margin's real tools the way a model would, so tool logging,
 * privacy filtering and change sets run for real. The route exists only with MARGIN_DEV=1.
 *
 * Ask: "move <words>" proposes moving the open task whose name shares a word with the question to the
 * next day; anything else reads capacity and tasks and answers in Markdown. Structured features
 * (shutdown next actions, quick capture) get valid JSON built from their own input.
 */
import { addDays, at } from '../../core/time';
import { CARE_TEXT, detectCrisis } from './safety';
import { zeroUsage, type Provider, type ProviderRequest, type ProviderResult } from './types';

export const SCRIPTED_MODEL = 'scripted';
const CONTEXT = /<margin_context>\n([\s\S]*?)\n<\/margin_context>/;
const COMMON = new Set(['move', 'task', 'tasks', 'today', 'tomorrow', 'tonight', 'week', 'next', 'please', 'from', 'with', 'into', 'that', 'this', 'what', 'should']);

const json = (s: string): any => { try { return JSON.parse(s); } catch { return null; } };
/** "Tue, Oct 27", the way Margin shows a date. */
const day = (date: string) => at(date, '12:00').toFormat('EEE, MMM d');

export function createScriptedProvider(): Provider {
  return {
    id: 'plan',
    async run(req: ProviderRequest): Promise<ProviderResult> {
      let rounds = 1;
      const call = async (name: string, input: object): Promise<any> => {
        const tool = req.tools.find((t) => t.name === name);
        if (!tool) return null;
        rounds++;
        const r = await tool.execute(input);
        return r.isError ? null : json(r.content);
      };
      const last = req.messages[req.messages.length - 1]?.content ?? '';
      const context = json(CONTEXT.exec(last)?.[1] ?? '') ?? {};
      const asked = last.replace(CONTEXT, '').trim().split('\n\n').pop()!.trim();
      const done = (text: string): ProviderResult => ({ text, usage: zeroUsage(), model: SCRIPTED_MODEL, stopReason: 'end_turn', rounds });

      switch (req.feature) {
        case 'ask': return done(await ask(asked, context, call));
        case 'shutdown_actions': {
          const items = [...last.matchAll(/^\d+\. (.+)$/gm)].map((m) => m[1]);
          return done(JSON.stringify({ items: items.map((text) => ({ text, nextAction: 'Open it and do the first five minutes', when: 'tomorrow' })) }));
        }
        case 'parse_capture': {
          const text = json(/^Text: (".*")$/m.exec(last)?.[1] ?? '') ?? asked;
          return done(JSON.stringify({ content: String(text) }));
        }
        case 'draft_message': return done('I can’t take this on right now. I’m at capacity through the end of the month.');
        case 'plan_day':
        case 'weekly_summary': {
          const cap = await call('get_capacity', {});
          return done(cap ? `${cap.freeMin} min free on ${day(cap.date)}, ${cap.loadMin} min planned. Nothing proposed.` : 'Nothing proposed.');
        }
        default: return done('OK');
      }
    },
  };
}

async function ask(question: string, context: any, call: (name: string, input: object) => Promise<any>): Promise<string> {
  if (detectCrisis(question)) return CARE_TEXT; // the service also opens Get help and sends no tools
  if (/\bmove\b/i.test(question)) {
    const tasks: any[] = (await call('list_tasks', {})) ?? [];
    const words = (question.toLowerCase().match(/[\p{L}\p{N}]{4,}/gu) ?? []).filter((w) => !COMMON.has(w));
    const task = tasks.find((t) => words.some((w) => String(t.content).toLowerCase().includes(w))) ?? tasks[0];
    if (!task || !context.today) return 'There is no open task to move.';
    const date = addDays(context.today, 1);
    const r = await call('propose_task_changes', { changes: [{ action: 'reschedule', taskId: task.id, date }] });
    return r?.queued ? `I queued one change: move “${task.content}” to ${day(date)}. Nothing moves until you apply it.` : `I couldn’t queue that move. ${(r?.rejected ?? []).join(' ')}`.trim();
  }
  const cap = await call('get_capacity', {});
  const tasks: any[] = (await call('list_tasks', {})) ?? [];
  const first = [...tasks].sort((a, b) => String(a.priority).localeCompare(String(b.priority)) || String(a.due?.date ?? '9').localeCompare(String(b.due?.date ?? '9')))[0];
  return [
    cap ? `**${cap.freeMin} min free** on ${day(cap.date)}, with ${cap.loadMin} min already planned.` : 'I couldn’t read today’s capacity.',
    '',
    first ? `- Start with “${first.content}”.` : '- Nothing is open.',
    `- ${tasks.length} open ${tasks.length === 1 ? 'task' : 'tasks'} in all.`,
  ].join('\n');
}
