import { readAdminOverview } from '../../backend/src/adminOverview.js';
import { answerFromTranscripts } from '../../backend/src/courseAnswer.js';
import { supabase } from './supabase';
import { getCurrentProfile } from './profile';

const courseColumns = 'id,title,description,teacher_id,is_published';

async function read(query) {
  const { data, error } = await query;
  if (error) throw new Error('無法讀取測試課程資料，請稍後重試。');
  return data;
}

function courseSummary(course) {
  const { id, title, description, teacher_id, is_published } = course;
  return { id, title, description, teacherId: teacher_id, status: is_published ? 'published' : 'draft' };
}

async function courseAccess(id) {
  const [course, profile] = await Promise.all([
    read(supabase.from('courses').select(courseColumns).eq('id', id).maybeSingle()),
    getCurrentProfile()
  ]);
  if (!course) throw new Error('找不到這門課程。');
  if (!profile) throw new Error('請先登入系統。');
  if (profile.role === 'admin' || (profile.role === 'teacher' && profile.id === course.teacher_id)) {
    return { course, profile, canPlay: true };
  }
  const enrollment = profile.role === 'student' && course.is_published
    ? await read(supabase.from('enrollments').select('id')
      .eq('course_id', id).eq('student_id', profile.id).maybeSingle())
    : null;
  return { course, profile, canPlay: Boolean(enrollment) };
}

export async function getCourses() {
  const courses = await read(supabase.from('courses').select(courseColumns).order('created_at', { ascending: false }));
  return courses.map(courseSummary);
}

export async function createCourse({ title, description }) {
  const name = typeof title === 'string' ? title.trim() : '';
  if (!name) throw new Error('請輸入課程名稱。');
  const profile = await getCurrentProfile();
  if (!profile || !['teacher', 'admin'].includes(profile.role)) {
    throw new Error('您沒有權限建立課程。');
  }
  const { data, error } = await supabase.from('courses').insert({
    title: name,
    description: typeof description === 'string' ? description.trim() : '',
    teacher_id: profile.id,
    is_published: true
  }).select(courseColumns).single();
  if (error) throw new Error('無法建立測試課程，請確認課程權限後重試。');
  return courseSummary(data);
}

export async function getCourse(id) {
  const { course, canPlay } = await courseAccess(id);
  const [videos, transcripts] = canPlay ? await Promise.all([
    read(supabase.from('videos').select('id,title').eq('course_id', id)
      .order('sort_order').order('created_at').order('id')),
    getTranscripts(id)
  ]) : [[], []];
  return { ...courseSummary(course), canPlay, videos, transcripts };
}

export async function getPlayback(courseId, videoId) {
  const { course, canPlay } = await courseAccess(courseId);
  if (!canPlay) throw new Error('您沒有權限觀看此課程。');
  const video = await read(supabase.from('videos').select('video_url,storage_path')
    .eq('course_id', courseId).eq('id', videoId).maybeSingle());
  if (video?.storage_path) {
    const [teacher, ownerCourse, file, ...extra] = video.storage_path.split('/');
    if (teacher === course.teacher_id && ownerCourse === course.id && file && /^.+\.mp4$/i.test(file) && !extra.length) {
      const signed = await read(supabase.storage.from('course-videos').createSignedUrl(video.storage_path, 900));
      if (signed?.signedUrl) return { url: signed.signedUrl };
    }
  } else if (video?.video_url) {
    const url = URL.parse(video.video_url);
    if (url?.protocol === 'https:' && !url.username && !url.password) return { url: url.href };
  }
  throw new Error('此影片目前無法播放。');
}

export async function getQuestionHistory(courseId) {
  const { profile, canPlay } = await courseAccess(courseId);
  if (!canPlay) throw new Error('您沒有權限查看課程問答紀錄。');
  return read(supabase.from('qa_history').select('id,question,answer,citations,created_at')
    .eq('user_id', profile.id).eq('course_id', courseId)
    .order('created_at', { ascending: false }).order('id').limit(20));
}

async function getTranscripts(courseId) {
  const rows = await read(supabase.from('transcripts')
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

export async function askQuestion(courseId, question) {
  const trimmed = question.trim();
  if (!trimmed || trimmed.length > 1000) throw new Error('請輸入 1–1000 字的問題。');
  const { profile, canPlay } = await courseAccess(courseId);
  if (!canPlay) throw new Error('您沒有權限使用此課程問答。');

  const transcript = await getTranscripts(courseId);
  const result = answerFromTranscripts(transcript, trimmed);
  const id = crypto.randomUUID();
  const { error } = await supabase.from('qa_history').insert({
    id,
    user_id: profile.id,
    course_id: courseId,
    question: trimmed,
    answer: result.answer,
    citations: result.citations
  });
  return { id, ...result, historySaved: !error };
}

export async function getAdminOverview() {
  const profile = await getCurrentProfile();
  if (profile?.role !== 'admin') throw new Error('您沒有權限查看系統管理資料。');
  return readAdminOverview(supabase, profile.id);
}
