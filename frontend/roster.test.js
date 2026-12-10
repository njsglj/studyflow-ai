import assert from 'node:assert/strict';
import { test } from 'node:test';
import { listRoster, addStudent, removeStudent, enrolledCourseIds } from './src/roster.js';

const course = 'a0000000-0000-4000-8000-000000000001';
const student = 'b0000000-0000-4000-8000-000000000001';
function mock(data, error = null) {
  const calls = [];
  return { calls, client: {
    async rpc(name, params) { calls.push([name, params]); return { data, error }; },
    from(table) {
      calls.push(['from', table]);
      return { select(field) { calls.push(['select', field]); return {
        async eq(field, value) { calls.push(['eq', field, value]); return { data, error }; }
      }; } };
    }
  } };
}

test('roster reads only the requested course', async () => {
  const row = { student_id: student, full_name: 'Test' };
  const { client, calls } = mock([row]);
  assert.deepEqual(await listRoster(client, course), [row]);
  assert.deepEqual(calls, [['studyflow_course_roster', { p_course_id: course }]]);
});

test('enrolls exact UUID and normalizes pasted IDs', async () => {
  const { client, calls } = mock(true);
  assert.equal(await addStudent(client, course, ' ' + student.toUpperCase() + ' '), true);
  assert.deepEqual(calls, [['studyflow_enroll_student', { p_course_id: course, p_student_id: student }]]);
});

test('duplicate enrollment returns false without false success', async () => {
  const { client } = mock(false);
  assert.equal(await addStudent(client, course, student), false);
});

test('removes only the selected course and student pair', async () => {
  const { client, calls } = mock(true);
  assert.equal(await removeStudent(client, course, student), true);
  assert.deepEqual(calls, [['studyflow_remove_student', { p_course_id: course, p_student_id: student }]]);
});

test('invalid IDs never call RPC', async () => {
  const { client, calls } = mock(true);
  await assert.rejects(addStudent(client, course, 'bad'), /UUID/);
  await assert.rejects(listRoster(client, null), /UUID/);
  assert.deepEqual(calls, []);
});

test('permission and invalid-student errors are reported', async () => {
  await assert.rejects(listRoster(mock(null, { code: '42501' }).client, course), /沒有權限/);
  await assert.rejects(addStudent(mock(null, { code: '22023' }).client, course, student), /有效的學生/);
});

test('ambiguous operation or malformed roster does not report success', async () => {
  await assert.rejects(addStudent(mock(null).client, course, student), /未能確認/);
  await assert.rejects(listRoster(mock(null).client, course), /格式錯誤/);
});

test('student enrollment query filters by the student ID and deduplicates', async () => {
  const { client, calls } = mock([{ course_id: course }, { course_id: course }]);
  assert.deepEqual(await enrolledCourseIds(client, student), new Set([course]));
  assert.deepEqual(calls, [['from', 'enrollments'], ['select', 'course_id'], ['eq', 'student_id', student]]);
});

test('enrollment query errors fail closed', async () => {
  await assert.rejects(enrolledCourseIds(mock(null, { code: '42501' }).client, student), /無法載入/);
});
