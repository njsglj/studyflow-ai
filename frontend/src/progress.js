import { supabase } from './supabase';

export async function readPosition(studentId, videoId) {
  const { data, error } = await supabase.from('learning_progress')
    .select('watched_seconds').eq('student_id', studentId).eq('video_id', videoId).maybeSingle();
  if (error) throw error;
  return data?.watched_seconds ?? 0;
}

export async function savePosition(studentId, videoId, seconds) {
  const { error } = await supabase.from('learning_progress').upsert({
    student_id: studentId,
    video_id: videoId,
    watched_seconds: seconds,
    updated_at: new Date().toISOString()
  }, { onConflict: 'student_id,video_id' });
  if (error) throw error;
}
