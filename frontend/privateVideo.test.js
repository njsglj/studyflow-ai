import assert from 'node:assert/strict';
import { test } from 'node:test';
import { validatePrivateVideo, uploadPrivateVideo } from './src/privateVideo.js';

const course = { id: 'b0000000-0000-4000-8000-000000000001', teacherId: 'a0000000-0000-4000-8000-000000000001' };
const id = 'c0000000-0000-4000-8000-000000000001';
const file = { name: 'lecture.mp4', type: 'video/mp4', size: 100 };
const path = course.teacherId + '/' + course.id + '/' + id + '.mp4';

function mock({ actor = course.teacherId, uploadError, insertError, removeError, ambiguous = false } = {}) {
  const calls = [];
  const client = {
    auth: { getUser: async () => ({ data: { user: { id: actor } } }) },
    storage: { from(name) {
      assert.equal(name, 'course-videos');
      return {
        upload: async (...args) => { calls.push(['upload', ...args]); return { error: uploadError }; },
        remove: async (...args) => { calls.push(['remove', ...args]); return { error: removeError }; }
      };
    } },
    from(name) {
      assert.equal(name, 'videos');
      return { insert: async row => {
        calls.push(['insert', row]);
        if (ambiguous) throw Error('connection lost');
        return { error: insertError };
      } };
    }
  };
  return { client, calls };
}

test('reject invalid size, name, MIME, title and course', () => {
  for (const bad of [{ ...file, size: 0 }, { ...file, size: 50_000_001 }, { ...file, name: 'a.exe' }, { ...file, type: 'image/png' }]) {
    assert.throws(() => validatePrivateVideo(course, 'Lesson', bad), /MP4/);
  }
  assert.throws(() => validatePrivateVideo(course, ' ', file), /名稱/);
  assert.throws(() => validatePrivateVideo({}, 'Lesson', file), /課程/);
});

test('owner uploads once to private bucket then inserts metadata', async () => {
  const { client, calls } = mock();
  assert.deepEqual(await uploadPrivateVideo(client, course, ' Lesson ', file, () => id), { id, title: 'Lesson' });
  assert.deepEqual(calls, [
    ['upload', path, file, { contentType: 'video/mp4', upsert: false }],
    ['insert', { id, title: 'Lesson', course_id: course.id, storage_path: path }]
  ]);
});

test('non-owner cannot upload', async () => {
  const { client, calls } = mock({ actor: id });
  await assert.rejects(uploadPrivateVideo(client, course, 'Lesson', file, () => id), /授課教師/);
  assert.deepEqual(calls, []);
});

test('upload rejection never inserts metadata', async () => {
  const { client, calls } = mock({ uploadError: { message: 'denied' } });
  await assert.rejects(uploadPrivateVideo(client, course, 'Lesson', file, () => id), /上傳失敗/);
  assert.deepEqual(calls.map(x => x[0]), ['upload']);
});

test('definitive database rejection attempts cleanup', async () => {
  const { client, calls } = mock({ insertError: { code: '42501' } });
  await assert.rejects(uploadPrivateVideo(client, course, 'Lesson', file, () => id), /已清除/);
  assert.deepEqual(calls.at(-1), ['remove', [path]]);
});

test('ambiguous insert failure preserves object for reconciliation', async () => {
  const { client, calls } = mock({ ambiguous: true });
  await assert.rejects(uploadPrivateVideo(client, course, 'Lesson', file, () => id), /未確認/);
  assert.deepEqual(calls.map(x => x[0]), ['upload', 'insert']);
});

test('cleanup failure is reported without claiming success', async () => {
  const { client } = mock({ insertError: { code: '42501' }, removeError: { message: 'denied' } });
  await assert.rejects(uploadPrivateVideo(client, course, 'Lesson', file, () => id), /未確認/);
});
