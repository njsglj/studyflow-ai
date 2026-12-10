// All queries use the signed-in user's Supabase client and remain subject to RLS.
async function count(query) {
  const { count, error } = await query;
  return error || !Number.isSafeInteger(count) || count < 0 ? null : count;
}
async function rows(query) {
  const { data, error } = await query;
  return error || !Array.isArray(data) ? null : data;
}
const exact = (client, table, columns = 'id') => client.from(table).select(columns, { head: true, count: 'exact' });

export async function loadDashboard(client, role, userId) {
  if (!['student', 'teacher', 'admin'].includes(role) || !userId) throw new Error('無法確認使用者身分。');
  if (role === 'student') {
    const [enrollments, questions, started, recent, history] = await Promise.all([
      count(exact(client, 'enrollments', 'id,courses!inner(id)').eq('student_id', userId).eq('courses.is_published', true)),
      count(exact(client, 'qa_history').eq('user_id', userId)),
      count(exact(client, 'learning_progress').eq('student_id', userId).gt('watched_seconds', 0)),
      rows(client.from('learning_progress').select('video_id,watched_seconds,updated_at,videos!inner(id,title,course_id,courses!inner(id,title,is_published))')
        .eq('student_id', userId).eq('videos.courses.is_published', true).gt('watched_seconds', 0)
        .order('updated_at', { ascending: false }).limit(5)),
      rows(client.from('qa_history').select('id,course_id,question,created_at,courses!inner(title,is_published)')
        .eq('user_id', userId).eq('courses.is_published', true).order('created_at', { ascending: false }).limit(5))
    ]);
    return { role, enrollments, questions, started, recent, history };
  }
  if (role === 'teacher') {
    const [courses, published, drafts, videos, enrollments] = await Promise.all([
      count(exact(client, 'courses').eq('teacher_id', userId)),
      count(exact(client, 'courses').eq('teacher_id', userId).eq('is_published', true)),
      count(exact(client, 'courses').eq('teacher_id', userId).eq('is_published', false)),
      count(exact(client, 'videos', 'id,courses!inner(id)').eq('courses.teacher_id', userId)),
      count(exact(client, 'enrollments', 'id,courses!inner(id)').eq('courses.teacher_id', userId))
    ]);
    return { role, courses, published, drafts, videos, enrollments };
  }
  const [users, student, teacher, admin, courses, published, drafts, videos, enrollments] = await Promise.all([
    count(exact(client, 'profiles')),
    count(exact(client, 'profiles').eq('role', 'student')),
    count(exact(client, 'profiles').eq('role', 'teacher')),
    count(exact(client, 'profiles').eq('role', 'admin')),
    count(exact(client, 'courses')),
    count(exact(client, 'courses').eq('is_published', true)),
    count(exact(client, 'courses').eq('is_published', false)),
    count(exact(client, 'videos')),
    count(exact(client, 'enrollments'))
  ]);
  return { role, users, roles: { student, teacher, admin }, courses, published, drafts, videos, enrollments };
}

export function formatPosition(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) return '—';
  const whole = Math.floor(seconds);
  return Math.floor(whole / 60) + ':' + String(whole % 60).padStart(2, '0');
}
