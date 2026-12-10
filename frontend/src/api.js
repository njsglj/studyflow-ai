
import { supabase } from './supabase';

const staging = import.meta.env.MODE === 'staging'
  ? import('./stagingApi')
  : null;

const API_URL = (
  import.meta.env.VITE_API_URL ||
  'http://localhost:4000/api'
).replace(/\/+$/, '');

// 統一處理 API 請求
export async function apiRequest(path, options = {}) {
  const {
    data: { session },
    error
  } = await supabase.auth.getSession();

  if (error) {
    throw new Error('無法取得登入資訊');
  }

  if (!session?.access_token) {
    throw new Error('請先登入系統');
  }

  const headers = new Headers(options.headers || {});

  headers.set(
    'Authorization',
    `Bearer ${session.access_token}`
  );

  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const endpoint = path.startsWith('/')
    ? path
    : `/${path}`;

  const response = await fetch(
    `${API_URL}${endpoint}`,
    {
      ...options,
      headers
    }
  );

  const data = await response.json().catch(() => null);

  if (response.status === 401) {
    throw new Error('登入已失效，請重新登入');
  }

  if (response.status === 403) {
    throw new Error('您沒有權限執行此操作');
  }

  if (!response.ok) {
    throw new Error(
      data?.error ||
      data?.message ||
      `API 請求失敗 (${response.status})`
    );
  }

  return data;
}

// 取得所有課程
export function getCourses() {
  if (staging) return staging.then(api => api.getCourses());
  return apiRequest('/courses');
}

// 取得指定課程
export function getCourse(id) {
  if (staging) return staging.then(api => api.getCourse(id));
  return apiRequest(
    `/courses/${encodeURIComponent(id)}`
  );
}

// 建立課程
export function createCourse(course) {
  if (staging) return staging.then(api => api.createCourse(course));
  return apiRequest('/courses', {
    method: 'POST',
    body: JSON.stringify(course)
  });
}

// AI 課程問答
export function askQuestion(courseId, question, previousQuestionId) {
  if (staging) return staging.then(api => api.askQuestion(courseId, question, previousQuestionId));
  return apiRequest('/qa', {
    method: 'POST',
    body: JSON.stringify({
      courseId,
      question,
      previousQuestionId
    })
  });
}

// 管理員總覽
export function getAdminOverview() {
  if (staging) return staging.then(api => api.getAdminOverview());
  return apiRequest('/admin/overview');
}

export function getPlayback(courseId, videoId) {
  if (staging) return staging.then(api => api.getPlayback(courseId, videoId));
  return apiRequest(
    `/courses/${encodeURIComponent(courseId)}/videos/${encodeURIComponent(videoId)}/playback`,
    { cache: 'no-store' }
  );
}

export function getQuestionHistory(courseId) {
  if (staging) return staging.then(api => api.getQuestionHistory(courseId));
  return apiRequest(`/courses/${encodeURIComponent(courseId)}/qa-history`, { cache: 'no-store' });
}
