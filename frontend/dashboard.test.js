import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadDashboard, formatPosition } from './src/dashboard.js';

function mock({ fail = [], count = 2 } = {}) {
  const calls = [];
  return { calls, client: { from(table) {
    const filters = [];
    let options;
    const query = {
      select(columns, opts) { options = opts; calls.push({ table, columns, opts, filters }); return query; },
      eq(...args) { filters.push(['eq', ...args]); return query; },
      gt(...args) { filters.push(['gt', ...args]); return query; },
      order(...args) { filters.push(['order', ...args]); return query; },
      limit(...args) { filters.push(['limit', ...args]); return query; },
      then(resolve) {
        resolve(fail.includes(table) ? { error: { code: '42501' } } :
          options?.head ? { count } : { data: [{ id: 'recent' }] });
      }
    };
    return query;
  } } };
}
test('student counts and recent rows scoped to current student', async () => {
  const { client, calls } = mock();
  const result = await loadDashboard(client, 'student', 'student-1');
  assert.equal(result.enrollments, 2);
  assert.equal(result.recent.length, 1);
  for (const call of calls) assert(call.filters.some(f => f[0] === 'eq' && ['student_id','user_id'].includes(f[1]) && f[2] === 'student-1'));
  assert(calls[0].filters.some(f => f[1] === 'courses.is_published' && f[2] === true));
  assert(calls.filter(c => !c.opts?.head).every(c => c.filters.some(f => f[0] === 'limit' && f[1] === 5)));
});
test('teacher statistics include only own courses and enrollment counts', async () => {
  const { client, calls } = mock();
  assert.equal((await loadDashboard(client, 'teacher', 'teacher-1')).videos, 2);
  assert.equal(calls.length, 5);
  for (const call of calls) assert(call.filters.some(f => f[0] === 'eq' && ['teacher_id','courses.teacher_id'].includes(f[1]) && f[2] === 'teacher-1'));
});
test('admin role counts are separate and do not query personal questions', async () => {
  const { client, calls } = mock();
  const data = await loadDashboard(client, 'admin', 'admin-1');
  assert.deepEqual(data.roles, { student: 2, teacher: 2, admin: 2 });
  assert(!calls.some(c => c.table === 'qa_history'));
});
test('permission denial does not become zero or a fake row', async () => {
  const data = await loadDashboard(mock({ fail: ['learning_progress'] }).client, 'student', 'student-1');
  assert.equal(data.started, null);
  assert.equal(data.recent, null);
  assert.equal(data.questions, 2);
});
test('real zero counts are preserved', async () => {
  assert.equal((await loadDashboard(mock({ count: 0 }).client, 'teacher', 'teacher-1')).courses, 0);
});
test('unknown role or missing identity does not query', async () => {
  const { client, calls } = mock();
  await assert.rejects(loadDashboard(client, 'guest', 'x'), /身分/);
  await assert.rejects(loadDashboard(client, 'student', ''), /身分/);
  assert.deepEqual(calls, []);
});
test('format playback position without claiming completion', () => {
  assert.equal(formatPosition(125.9), '2:05');
  assert.equal(formatPosition(0), '0:00');
  assert.equal(formatPosition(-1), '—');
  assert.equal(formatPosition(null), '—');
});
