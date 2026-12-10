import assert from 'node:assert/strict';
import { once } from 'node:events';
import { after, test } from 'node:test';

const teacher = 'a0000000-0000-4000-8000-000000000001';
const student = 'b0000000-0000-4000-8000-000000000001';
const admin = 'a0000000-0000-4000-8000-000000000099';
const courseId = 'c0000000-0000-4000-8000-000000000001';
const videoId = 'd0000000-0000-4000-8000-000000000001';
const previousId = 'e0000000-0000-4000-8000-000000000001';
const videoPath = `${teacher}/${courseId}/${videoId}.mp4`;
const course = { id: courseId, teacher_id: teacher, title: 'SQL', is_published: true };
const video = { id: videoId, title: 'SELECT', storage_path: videoPath };
const requests = [];
const fetchReal = globalThis.fetch;

process.env.SUPABASE_URL = 'https://supabase.example.test';
process.env.SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_test';
globalThis.fetch = async (input, options) => {
  const url = new URL(input);
  assert.equal(url.origin, process.env.SUPABASE_URL);
  const token = new Headers(options.headers).get('authorization');
  const actor = token === 'Bearer admin' ? admin : token === 'Bearer teacher' ? teacher : student;
  requests.push({ url, token });
  const reply = value => Response.json(value);
  const value = record => new Headers(options.headers).get('accept')?.includes('vnd.pgrst.object')
    ? record : [record];
  if (options.method === 'HEAD') {
    assert.equal(token, 'Bearer admin');
    assert.equal(new Headers(options.headers).get('prefer'), 'count=exact');
    if (url.pathname.endsWith('/qa_history')) {
      assert.equal(url.searchParams.get('user_id'), 'eq.' + admin);
    }
    return new Response(null, { headers: { 'content-range': '0-0/1' } });
  }

  switch (url.pathname) {
    case '/auth/v1/user':
      if (token === 'Bearer auth-unavailable') {
        return Response.json({ message: 'Auth unavailable' }, { status: 503 });
      }
      if (token === 'Bearer invalid-token') {
        return Response.json({ message: 'Invalid token' }, { status: 401 });
      }
      return reply({ id: actor });
    case '/rest/v1/profiles':
      return reply(value({ id: actor, role: actor === admin ? 'admin' : actor === teacher || token === 'Bearer other-teacher' ? 'teacher' : 'student' }));
    case '/rest/v1/courses':
      if (options.method === 'POST') {
        const body = JSON.parse(options.body);
        assert.equal(token, 'Bearer teacher');
        assert.equal(body.teacher_id, teacher);
        assert.equal(body.is_published, true);
        return reply(value({ ...course, ...body }));
      }
      return reply([token === 'Bearer draft' ? { ...course, is_published: false } : course]);
    case '/rest/v1/enrollments':
      assert.equal(url.searchParams.get('student_id'), 'eq.' + student);
      assert.equal(url.searchParams.get('course_id'), 'eq.' + courseId);
      return reply(token === 'Bearer unenrolled' ? [] : [{ id: 'enrollment' }]);
    case '/rest/v1/videos':
      assert.equal(url.searchParams.get('course_id'), 'eq.' + courseId);
      return reply(url.searchParams.has('id') &&
        url.searchParams.get('id') !== 'eq.' + videoId ? [] : [
          token === 'Bearer legacy' ? { ...video, storage_path: null, video_url: 'https://media.example.test/lesson.mp4' }
            : token === 'Bearer path-mismatch' ? { ...video, storage_path: 'wrong/' + videoPath }
              : video
        ]);
    case '/rest/v1/qa_history': {
      if (options.method === 'POST') {
        const body = JSON.parse(options.body);
        assert.equal(body.user_id, actor);
        assert.equal(body.course_id, courseId);
        assert.equal(body.citations[0].videoId, videoId);
        return token === 'Bearer history-denied'
          ? Response.json({ code: '42501' }, { status: 403 })
          : new Response(null, { status: 201 });
      }
      assert.equal(url.searchParams.get('user_id'), 'eq.' + actor);
      assert.equal(url.searchParams.get('course_id'), 'eq.' + courseId);
      if (url.searchParams.has('id')) {
        assert.equal(url.searchParams.get('select'), 'question');
        return reply(url.searchParams.get('id') === 'eq.' + previousId && token === 'Bearer student' ? [{ question: 'SELECT 是什麼？' }] : []);
      }
      assert.equal(url.searchParams.get('limit'), '20');
      return reply([{ id: 'saved-record' }]);
    }
    case '/rest/v1/transcripts':
      assert.equal(url.searchParams.get('videos.course_id'), 'eq.' + courseId);
      return reply([{ id: 'segment', video_id: videoId, start_seconds: 10,
        content: 'SELECT 可讀取指定資料。', keywords: ['SELECT'], videos: { title: video.title } }]);
    case '/storage/v1/object/sign/' + 'course-videos/' + videoPath:
      assert.equal(JSON.parse(options.body).expiresIn, 900);
      if (token === 'Bearer storage-denied') {
        return Response.json({ message: 'Object not found' }, { status: 404 });
      }
      return reply({ signedURL: '/object/sign/course-videos/' + videoPath + '?token=test' });
    default: throw new Error('Unexpected Supabase path ' + url.pathname);
  }
};

const { app } = await import('./src/server.js');
const server = app.listen(0, '127.0.0.1');
await once(server, 'listening');
after(() => {
  globalThis.fetch = fetchReal;
  server.close();
});

const send = (path, actor, options = {}) =>
  fetchReal(`http://127.0.0.1:${server.address().port}/api${path}`, {
    ...options,
    headers: { 'content-type': 'application/json', ...(actor && { authorization: 'Bearer ' + actor }) }
  });

const detail = '/courses/' + courseId;
const playback = detail + '/videos/' + videoId + '/playback';

test('returns database courses and persists course creation using the teacher token', async () => {
  const list = await send('/courses', 'teacher');
  assert.equal((await list.json())[0].teacherId, teacher);
  const created = await send('/courses', 'teacher', {
    method: 'POST', body: JSON.stringify({ title: 'New course' })
  });
  assert.equal(created.status, 201);
  assert.equal((await created.json()).title, 'New course');
});

test('course details hide video locations and use database transcripts', async () => {
  const response = await send(detail, 'student');
  const data = await response.json();
  assert.equal(data.canPlay, true);
  assert.deepEqual(data.videos, [{ id: videoId, title: video.title }]);
  assert.equal(data.transcripts[0].videoId, videoId);
});

test('signed playback uses the enrolled student or owning teacher token', async () => {
  for (const actor of ['student', 'teacher']) {
    const response = await send(playback, actor);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('cache-control'), 'private, no-store');
    assert.match((await response.json()).url, /token=test$/);
    assert.equal(requests.at(-1).token, 'Bearer ' + actor);
  }
});

test('unauthenticated, unenrolled and unpublished requests never reach Storage', async () => {
  for (const [actor, expected] of [[null, 401], ['unenrolled', 403], ['draft', 403], ['other-teacher', 403]]) {
    const requestCount = requests.length;
    assert.equal((await send(playback, actor)).status, expected);
    assert.ok(requests.slice(requestCount).every(({ url }) => !url.pathname.startsWith('/storage/')));
  }
  const hidden = await send(detail, 'unenrolled');
  assert.deepEqual((await hidden.json()).videos, []);
});

test('Storage denial and a video outside the requested course do not return a URL', async () => {
  const denied = await send(playback, 'storage-denied');
  assert.equal(denied.status, 404);
  assert.equal((await denied.json()).url, undefined);
  const missing = playback.replace(videoId, 'd0000000-0000-4000-8000-000000000002');
  assert.equal((await send(missing, 'student')).status, 404);
  assert.equal(requests.at(-1).url.pathname, '/rest/v1/videos');
});

test('QA uses the database transcript and returns the referenced video and time', async () => {
  const response = await send('/qa', 'student', {
    method: 'POST', body: JSON.stringify({ courseId, question: 'SELECT 是什麼？' })
  });
  assert.equal(response.status, 200);
  const data = await response.json();
  assert.equal(data.citations[0].startSec, 10);
  assert.equal(data.historySaved, true);
});

test('preserves an existing HTTPS video URL and rejects inconsistent Storage paths', async () => {
  const response = await send(playback, 'legacy');
  assert.deepEqual(await response.json(), { url: 'https://media.example.test/lesson.mp4' });
  const invalid = await send(playback, 'path-mismatch');
  assert.equal(invalid.status, 404);
  assert.equal(requests.at(-1).url.pathname, '/rest/v1/videos');
});

test('QA history is scoped to the authenticated user and course', async () => {
  const response = await send(detail + '/qa-history?user_id=' + teacher, 'student');
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'private, no-store');
  assert.deepEqual(await response.json(), [{ id: 'saved-record' }]);

  const count = requests.length;
  assert.equal((await send(detail + '/qa-history', 'unenrolled')).status, 403);
  assert.ok(requests.slice(count).every(({ url }) => !url.pathname.endsWith('/qa_history')));
});

test('QA still returns its answer when history writes are unavailable', async () => {
  const response = await send('/qa', 'history-denied', {
    method: 'POST', body: JSON.stringify({ courseId, question: 'SELECT 是什麼？' })
  });
  assert.equal(response.status, 200);
  const data = await response.json();
  assert.equal(data.historySaved, false);
  assert.equal(data.citations[0].videoId, videoId);
});

test('distinguishes an unavailable Supabase Auth service from an invalid token', async () => {
  const unavailable = await send('/courses', 'auth-unavailable');
  assert.equal(unavailable.status, 503);
  assert.match((await unavailable.json()).error, /無法連線/);

  const invalid = await send('/courses', 'invalid-token');
  assert.equal(invalid.status, 401);
});

test('admin overview counts personal Q&A and denies student access', async () => {
  const countBefore = requests.length;
  assert.equal((await send('/admin/overview', 'student')).status, 403);
  assert.ok(requests.slice(countBefore).every(({ url }) => !url.pathname.endsWith('/qa_history')));
  const response = await send('/admin/overview', 'admin');
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'private, no-store');
  assert.deepEqual(await response.json(), {
    users: 1, courses: 1, questions: 1,
    roles: { student: 1, teacher: 1, admin: 1 }, dataSource: 'supabase'
  });
});

test('explicit follow-up uses only same course and current user history', async () => {
  const response = await send('/qa','student',{method:'POST',body:JSON.stringify({courseId,question:'可以再解釋嗎？',previousQuestionId:previousId})});
  assert.equal(response.status,200);
  const data = await response.json();
  assert.equal(data.question,'可以再解釋嗎？');
  assert.equal(data.citations[0].videoId,videoId);
});
test('follow-up with unknown history or malformed ID is refused', async () => {
  for (const [id,status] of [[videoId,404],['not-a-uuid',400]]) {
    const response=await send('/qa','student',{method:'POST',body:JSON.stringify({courseId,question:'再說明',previousQuestionId:id})});
    assert.equal(response.status,status);
  }
});
