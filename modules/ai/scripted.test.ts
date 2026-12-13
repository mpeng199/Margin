import { describe, it, expect } from 'vitest';
import { testApp } from '../../tests/helpers';
import { zeroUsage } from '../../src/integrations/claude';

const ask = (content: string) => ({ feature: 'ask', input: { messages: [{ role: 'user', content }] } });

async function app(dev = true) {
  const a = await testApp({ at: '2026-10-26T16:00:00-04:00', dev });
  await a.ctx.service<any>('todoist').sync();
  return a;
}

describe('the scripted stand-in for Claude (dev daemon only)', () => {
  it('is off until the dev route turns it on, and that route only exists on the dev daemon', async () => {
    const a = await app();
    expect((await a.req('GET', '/api/ai/status')).json.enabled).toBe(false);
    expect((await a.req('POST', '/api/ai/run', ask('What should I do first tonight?'))).status).toBe(409);
    const on = await a.req('POST', '/api/ai/dev/scripted', { on: true });
    expect(on.status).toBe(200);
    expect(on.json.enabled).toBe(true);
    expect((await a.req('POST', '/api/ai/dev/scripted', { on: false })).json.enabled).toBe(false);

    const installed = await app(false);
    expect((await installed.req('POST', '/api/ai/dev/scripted', { on: true })).status).toBe(404);
  });

  it('reads capacity and tasks through the real tools and answers in Markdown', async () => {
    const a = await app();
    await a.req('POST', '/api/ai/dev/scripted', { on: true });
    const r = await a.req('POST', '/api/ai/run', ask('What should I do first tonight?'));
    expect(r.status).toBe(200);
    expect(r.json.text).toMatch(/^\*\*\d+ min free\*\* on Mon, Oct 26, with \d+ min already planned\./);
    expect(r.json.text).toMatch(/- Start with “.+”\./);
    expect(r.json.toolCalls.map((c: any) => c.name)).toEqual(['get_capacity', 'list_tasks']);
    expect(r.json.changeSetId).toBeUndefined();
    expect(r.json.careShown).toBeUndefined();
  });

  it('turns “move …” into one pending change set and applies nothing', async () => {
    const a = await app();
    await a.req('POST', '/api/ai/dev/scripted', { on: true });
    const tasks: any[] = a.ctx.service<any>('todoist').tasks({});
    const target = tasks.find((t) => /\b[A-Za-z]{5,}\b/.test(t.content))!;
    const word = target.content.match(/\b[A-Za-z]{5,}\b/)![0];
    const r = await a.req('POST', '/api/ai/run', ask(`Move the ${word} one to tomorrow`));
    expect(r.json.text).toContain(`move “${tasks.find((t) => t.content.toLowerCase().includes(word.toLowerCase()))!.content}” to Tue, Oct 27.`);
    expect(r.json.changeSetId).toBeTruthy();
    const set = (await a.req('GET', `/api/changesets/${r.json.changeSetId}`)).json;
    expect(set.status).toBe('pending');
    expect(set.source).toBe('claude');
    expect(set.changes).toHaveLength(1);
    expect(set.changes[0]).toMatchObject({ kind: 'todoist.task.reschedule', payload: { date: '2026-10-27' } });
  });

  it('shows the care message and opens Get help when a message reads like a crisis, with Claude on', async () => {
    const a = await app();
    await a.req('POST', '/api/ai/dev/scripted', { on: true });
    const r = await a.req('POST', '/api/ai/run', ask('Everything feels hopeless and I don’t want to plan anything.'));
    expect(r.status).toBe(200);
    expect(r.json.careShown).toBe(true);
    expect(r.json.text).toContain('988');
    expect(r.json.toolCalls).toEqual([]);
    expect(a.ctx.bus.since('gethelp.opened', '2000-01-01').map((e: any) => e.payload.reason)).toEqual(['ask']);
  });

  it('titles the change sets it makes with dates a person reads, not YYYY-MM-DD', async () => {
    const a = await app();
    const taskId = a.ctx.service<any>('todoist').tasks({})[0].id;
    // A stand-in that proposes moving one task to the date it was asked about.
    a.ctx.service<any>('ai').useProvider({
      id: 'plan',
      async run(req: any) {
        const date = /\d{4}-\d{2}-\d{2}/.exec(req.messages[req.messages.length - 1].content.split('</margin_context>').pop())![0];
        await req.tools.find((t: any) => t.name === 'propose_task_changes').execute({ changes: [{ action: 'reschedule', taskId, date }] });
        return { text: 'One change.', usage: zeroUsage(), model: 'fake', stopReason: 'end_turn', rounds: 2 };
      },
    });
    const plan = await a.req('POST', '/api/ai/run', { feature: 'plan_day', input: { date: '2026-11-02' } });
    expect((await a.req('GET', `/api/changesets/${plan.json.changeSetId}`)).json.title).toBe('Plan for Mon, Nov 2');
    const week = await a.req('POST', '/api/ai/run', { feature: 'weekly_summary', input: { weekStart: '2026-11-01' } });
    expect((await a.req('GET', `/api/changesets/${week.json.changeSetId}`)).json.title).toBe('Week of Sun, Nov 1: proposed changes');
  });

  it('returns valid JSON for the structured features', async () => {
    const a = await app();
    await a.req('POST', '/api/ai/dev/scripted', { on: true });
    const s = await a.req('POST', '/api/ai/run', { feature: 'shutdown_actions', input: { items: ['Email Ms. Rivera', 'Lab write-up'] } });
    expect(s.json.data.items.map((i: any) => i.text)).toEqual(['Email Ms. Rivera', 'Lab write-up']);
    const c = await a.req('POST', '/api/ai/run', { feature: 'parse_capture', input: { text: 'call the dentist friday' } });
    expect(c.json.data).toEqual({ content: 'call the dentist friday' });
  });
});
