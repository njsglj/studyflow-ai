const MAX_BYTES = 50_000_000;
const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export function validatePrivateVideo(course, title, file) {
  if (!UUID.test(course?.id ?? '') || !UUID.test(course?.teacherId ?? '')) throw new Error('課程資料不完整。');
  if (typeof title !== 'string' || !title.trim() || title.trim().length > 200) throw new Error('請輸入 1–200 字的影片名稱。');
  if (!file || !/\.mp4$/i.test(file.name) || (file.type && file.type !== 'video/mp4') ||
      !Number.isFinite(file.size) || file.size <= 0 || file.size > MAX_BYTES) {
    throw new Error('請選擇不超過 50 MB 的非空白 MP4 影片。');
  }
}

export async function uploadPrivateVideo(client, course, title, file, newId = () => crypto.randomUUID()) {
  validatePrivateVideo(course, title, file);
  const { data, error: authError } = await client.auth.getUser();
  if (authError || data?.user?.id !== course.teacherId) throw new Error('只有授課教師可上傳影片。');
  const id = newId();
  if (!UUID.test(id)) throw new Error('無法建立影片識別碼。');
  const storagePath = course.teacherId + '/' + course.id + '/' + id + '.mp4';
  const bucket = client.storage.from('course-videos');
  const upload = await bucket.upload(storagePath, file, { contentType: 'video/mp4', upsert: false });
  if (upload.error) throw new Error('影片上傳失敗，請確認容量、網路及 Storage 權限。');
  const record = { id, title: title.trim(), course_id: course.id, storage_path: storagePath };
  let result;
  try {
    result = await client.from('videos').insert(record);
  } catch {
    throw new Error('影片已上傳，但資料庫寫入結果未確認；請重新整理課程並聯絡管理員，勿重複上傳。');
  }
  if (result.error) {
    // A definitive SQL rejection cannot have committed this INSERT.
    // Do not delete the object after an ambiguous network/API failure.
    if (/^(22|23|42)[0-9A-Z]{3}$/.test(result.error.code ?? '')) {
      try {
        const removed = await bucket.remove([storagePath]);
        if (!removed.error) throw new Error('影片資料儲存失敗，已清除本次上傳檔案。');
      } catch (error) {
        if (error.message === '影片資料儲存失敗，已清除本次上傳檔案。') throw error;
      }
    }
    throw new Error('影片已上傳，但資料庫儲存或清理未確認；請聯絡管理員，勿重複上傳。');
  }
  return { id, title: record.title };
}
