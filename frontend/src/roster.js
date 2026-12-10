const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

function requireId(id) {
  if (typeof id !== 'string' || !uuid.test(id.trim())) throw new Error('請輸入有效的帳號識別碼（UUID）。');
  return id.trim().toLowerCase();
}

async function call(client, name, params) {
  const { data, error } = await client.rpc(name, params);
  if (error?.code === '42501') throw new Error('您沒有權限管理此課程。');
  if (error?.code === '22023') throw new Error('找不到有效的學生帳號。');
  if (error) throw new Error('修課資料操作失敗，請確認權限、網路及資料庫設定。');
  return data;
}

export async function listRoster(client, courseId) {
  const result = await call(client, 'studyflow_course_roster', { p_course_id: requireId(courseId) });
  if (!Array.isArray(result)) throw new Error('修課名單格式錯誤。');
  return result;
}
export async function addStudent(client, courseId, studentId) {
  const result = await call(client, 'studyflow_enroll_student', { p_course_id: requireId(courseId), p_student_id: requireId(studentId) });
  if (typeof result !== 'boolean') throw new Error('未能確認修課操作結果，請重新整理名單。');
  return result;
}
export async function removeStudent(client, courseId, studentId) {
  const result = await call(client, 'studyflow_remove_student', { p_course_id: requireId(courseId), p_student_id: requireId(studentId) });
  if (typeof result !== 'boolean') throw new Error('未能確認修課操作結果，請重新整理名單。');
  return result;
}
export async function enrolledCourseIds(client, studentId) {
  const { data, error } = await client.from('enrollments').select('course_id').eq('student_id', requireId(studentId));
  if (error || !Array.isArray(data)) throw new Error('無法載入我的修課紀錄。');
  return new Set(data.map(row => row.course_id));
}
