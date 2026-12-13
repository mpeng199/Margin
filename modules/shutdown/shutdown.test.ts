import { describe, it, expect } from 'vitest';
import { testApp } from '../../tests/helpers';
import type { TodoistService } from '../todoist/manifest';
import { coverage } from './cover';

describe('shutdown coverage', () => {
  it('counts an answer from an earlier step once, and never keeps a dropped task as a must-do', () => {
    const cov = coverage({
      mustDos: ['a', 'b', 'c'],
      carry: [{ taskId: 'd' }],
      triage: [{ taskId: 'b', decision: 'drop' }, { taskId: 'c', decision: 'delegate' }, { taskId: 'e', decision: 'first' }, { taskId: 'f', decision: 'slot' }],
    });
    expect([...cov.must].sort()).toEqual(['a', 'e']);
    expect(cov.auto({ taskId: 'a' })).toBe('must-do');
    expect(cov.auto({ taskId: 'd' })).toBe('carried');
    expect(cov.auto({ taskId: 'b' })).toBe('triaged');
    expect(cov.auto({ taskId: 'f' })).toBe('triaged');
    expect(cov.auto({ taskId: 'g', homework: true })).toBe('homework');
    expect(cov.auto({ taskId: 'g' })).toBeNull();
    expect(cov.auto({})).toBeNull(); // a project deadline has no task: always asked
  });

  it('does not ask step 5 about a task carried in step 2 (72-hour window across the DST change)', async () => {
    const app = await testApp({ at: '2026-10-30T21:05:00-04:00' }); // Friday; the window ends after Nov 1
    const td = app.ctx.service<TodoistService>('todoist');
    await td.sync();
    const before = (await app.req('POST', '/api/shutdown/check', { phoneOut: true })).json;
    const row = before.deadlines.find((r: any) => r.taskId && !r.auto);
    expect(row).toBeTruthy();
    const carried = (await app.req('POST', '/api/shutdown/check', {
      phoneOut: true, carry: [{ taskId: row.taskId, nextAction: 'Open the doc and write one sentence' }],
    })).json;
    expect(carried.deadlines.find((r: any) => r.key === row.key)).toMatchObject({ auto: 'carried', resolved: true });
    const must = (await app.req('POST', '/api/shutdown/check', { phoneOut: true, mustDos: [row.taskId] })).json;
    expect(must.deadlines.find((r: any) => r.key === row.key)).toMatchObject({ auto: 'must-do', resolved: true });
    expect(must.mustDoTotal).toBe(1);
    // Dropped in step 2: not a must-do, and still answered for step 5.
    const dropped = (await app.req('POST', '/api/shutdown/check', {
      phoneOut: true, mustDos: [row.taskId], triage: [{ taskId: row.taskId, decision: 'drop', reason: 'Not needed now' }],
    })).json;
    expect(dropped.mustDoTotal).toBe(0);
    expect(dropped.deadlines.find((r: any) => r.key === row.key)).toMatchObject({ auto: 'triaged', resolved: true });
  });
});
