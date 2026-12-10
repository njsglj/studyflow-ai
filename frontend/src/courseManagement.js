const courseColumns = 'id,title,description,teacher_id,is_published';
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export function courseFields(title, description, published) {
  if (typeof title !== 'string' || !title.trim() || title.trim().length > 200) throw new Error('請輸入 1–200 字的課程名稱。');
  if (typeof description !== 'string' || description.length > 2000) throw new Error('課程介紹最多 2000 字。');
  if (typeof published !== 'boolean') throw new Error('請選擇課程發布狀態。');
  return { title: title.trim(), description: description.trim(), is_published: published };
}

async function teacherId(client) {
  const { data, error } = await client.auth.getUser();
  const id = data?.user?.id;
  if (error || !uuid.test(id ?? '')) throw new Error('登入已失效，請重新登入。');
  const profile = await client.from('profiles').select('role').eq('id', id).maybeSingle();
  if (profile.error || profile.data?.role !== 'teacher') throw new Error('只有教師可管理自己的課程。');
  return id;
}

function summary(row) {
  return { id: row.id, title: row.title, description: row.description, teacherId: row.teacher_id, status: row.is_published ? 'published' : 'draft' };
}

export async function createDraftCourse(client, title, description) {
  const fields = courseFields(title, description, false);
  const owner = await teacherId(client);
  const result = await client.from('courses').insert({ ...fields, teacher_id: owner }).select(courseColumns).single();
  if (result.error || !result.data) throw new Error('課程建立失敗，請確認權限或網路連線。');
  return summary(result.data);
}

export async function updateOwnedCourse(client, course, title, description, published) {
  const fields = courseFields(title, description, published);
  const owner = await teacherId(client);
  if (!uuid.test(course?.id ?? '') || course.teacherId !== owner) throw new Error('您只能編輯自己授課的課程。');
  const result = await client.from('courses').update(fields).eq('id', course.id).eq('teacher_id', owner).select(courseColumns).maybeSingle();
  if (result.error || !result.data) throw new Error('課程更新失敗，請確認資料庫權限或重新整理。');
  return summary(result.data);
}
