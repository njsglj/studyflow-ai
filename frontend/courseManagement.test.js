import assert from 'node:assert/strict';
import { test } from 'node:test';
import { courseFields, createDraftCourse, updateOwnedCourse } from './src/courseManagement.js';
const owner = 'a0000000-0000-4000-8000-000000000001';
const id = 'b0000000-0000-4000-8000-000000000001';
const course = { id, teacherId: owner };
function mock({ actor = owner, role = 'teacher', denied = false, missing = false } = {}) {
  const writes = [];
  const client = { auth: { getUser: async () => ({ data: { user: actor ? { id: actor } : null } }) }, from(table) {
    if (table === 'profiles') return { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { role } }) }) }) };
    assert.equal(table, 'courses');
    return {
      insert(fields) { writes.push(['insert', fields]); return { select: () => ({ single: async () => ({ data: { id, ...fields } }) }) }; },
      update(fields) {
        writes.push(['update', fields]);
        const query = { eq(key, value) { writes.push([key, value]); return query; }, select() { return query; },
          async maybeSingle() { return denied ? { error: { code: '42501' } } : { data: missing ? null : { id, teacher_id: owner, ...fields } }; } };
        return query;
      }
    };
  } };
  return { client, writes };
}
test('validates and normalizes fields', () => {
  assert.deepEqual(courseFields(' SQL ', ' Intro ', false), { title: 'SQL', description: 'Intro', is_published: false });
  for (const args of [[' ', '', false], ['x'.repeat(201), '', true], ['SQL', 'x'.repeat(2001), true], ['SQL', '', 'true']]) assert.throws(() => courseFields(...args));
});
test('teacher creates unpublished draft with own identity', async () => {
  const { client, writes } = mock();
  assert.equal((await createDraftCourse(client, 'SQL', '')).status, 'draft');
  assert.deepEqual(writes, [['insert', { title: 'SQL', description: '', is_published: false, teacher_id: owner }]]);
});
test('owner publishes and unpublishes with both row filters', async () => {
  for (const published of [true, false]) {
    const { client, writes } = mock();
    assert.equal((await updateOwnedCourse(client, course, 'New', 'Notes', published)).status, published ? 'published' : 'draft');
    assert.deepEqual(writes, [['update', { title: 'New', description: 'Notes', is_published: published }], ['id', id], ['teacher_id', owner]]);
  }
});
test('student and admin cannot use teacher edit helper', async () => {
  for (const role of ['student', 'admin']) {
    const { client, writes } = mock({ role });
    await assert.rejects(updateOwnedCourse(client, course, 'SQL', '', true), /只有教師/);
    await assert.rejects(createDraftCourse(client, 'SQL', ''), /只有教師/);
    assert.equal(writes.length, 0);
  }
});
test('other teacher cannot edit another teacher course', async () => {
  const { client, writes } = mock({ actor: id });
  await assert.rejects(updateOwnedCourse(client, course, 'SQL', '', true), /自己授課的課程/);
  assert.equal(writes.length, 0);
});
test('unauthenticated user cannot create a course', async () => {
  const { client, writes } = mock({ actor: null });
  await assert.rejects(createDraftCourse(client, 'SQL', ''), /登入已失效/);
  assert.equal(writes.length, 0);
});
test('RLS rejection or zero updated rows is not success', async () => {
  for (const options of [{ denied: true }, { missing: true }]) {
    const { client } = mock(options);
    await assert.rejects(updateOwnedCourse(client, course, 'SQL', '', true), /課程更新失敗/);
  }
});
