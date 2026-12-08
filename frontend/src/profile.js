
import { supabase } from './supabase';

export const ROLES = {
  STUDENT: 'student',
  TEACHER: 'teacher',
  ADMIN: 'admin'
};

export const ROLE_NAMES = {
  student: '學生',
  teacher: '教師',
  admin: '管理員'
};

export async function getProfile(userId) {
  if (!userId) {
    throw new Error('找不到使用者 ID');
  }

  const { data, error } = await supabase
    .from('profiles')
    .select('id, full_name, role, avatar_url, created_at')
    .eq('id', userId)
    .single();

  if (error) {
    throw error;
  }

  return data;
}

export async function getCurrentProfile() {
  const {
    data: { user },
    error
  } = await supabase.auth.getUser();

  if (error) {
    throw error;
  }

  if (!user) {
    return null;
  }

  return await getProfile(user.id);
}

export function getRoleName(role) {
  return ROLE_NAMES[role] || '未知身分';
}
