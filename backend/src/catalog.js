const courseFields = 'id,title,description,teacher_id,is_published';
const videoFields = 'id,storage_path,video_url';
const bucket = 'course-videos';

export const validId = value =>
  typeof value === 'string' &&
  /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value);

export function courseResponse(course) {
  return {
    id: course.id,
    title: course.title,
    description: course.description,
    teacherId: course.teacher_id,
    status: course.is_published ? 'published' : 'draft'
  };
}

export async function checked(query) {
  const { data, error } = await query;
  if (error) throw new Error('Supabase: ' + (error.code || 'request failed'));
  return data;
}

export async function listCourses(req) {
  return (await checked(req.db.from('courses').select(courseFields)
    .order('created_at', { ascending: false }))).map(courseResponse);
}

export async function createCourse(req, title, description) {
  return courseResponse(await checked(req.db.from('courses').insert({
    title,
    description,
    teacher_id: req.user.id,
    is_published: true
  }).select(courseFields).single()));
}

export async function findCourse(req, id) {
  if (!validId(id)) return null;
  return checked(req.db.from('courses').select(courseFields).eq('id', id).maybeSingle());
}

export async function canWatch(req, course) {
  if (req.role === 'admin') return true;
  if (req.role === 'teacher') return course.teacher_id === req.user.id;
  if (req.role !== 'student' || !course.is_published) return false;
  const enrollment = await checked(req.db.from('enrollments').select('id')
    .eq('student_id', req.user.id).eq('course_id', course.id).maybeSingle());
  return Boolean(enrollment);
}

export function listVideos(req, courseId) {
  return checked(req.db.from('videos').select('id,title')
    .eq('course_id', courseId).order('sort_order').order('created_at').order('id'));
}

export async function listTranscripts(req, courseId) {
  const rows = await checked(req.db.from('transcripts')
    .select('id,video_id,title,content,keywords,start_seconds,videos!inner(title,course_id)')
    .eq('videos.course_id', courseId).order('start_seconds').order('id'));

  return rows.map(row => ({
    id: row.id,
    videoId: row.video_id,
    title: row.title || row.videos.title,
    startSec: row.start_seconds,
    text: row.content,
    keywords: row.keywords ?? []
  }));
}

export async function playbackUrl(req, course, videoId) {
  if (!validId(videoId)) return null;
  const video = await checked(req.db.from('videos').select(videoFields)
    .eq('course_id', course.id).eq('id', videoId).maybeSingle());
  if (!video) return null;

  if (video.storage_path) {
    const parts = video.storage_path.split('/');
    if (parts.length !== 3 || parts[0] !== course.teacher_id ||
        parts[1] !== course.id || !/^.+\.mp4$/i.test(parts[2])) return null;

    const { data, error } = await req.db.storage.from(bucket)
      .createSignedUrl(video.storage_path, 900);
    return error ? null : data?.signedUrl ?? null;
  }

  try {
    const url = new URL(video.video_url);
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : null;
  } catch {
    return null;
  }
}
