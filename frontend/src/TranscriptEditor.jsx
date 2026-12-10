import React, { useRef, useState } from 'react';
import { supabase } from './supabase';

export default function TranscriptEditor({ course, onAdded }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const pending = useRef(false);
  async function save(event) {
    event.preventDefault();
    if (pending.current) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    const videoId = fields.get('video');
    const title = fields.get('title').trim();
    const content = fields.get('content').trim();
    const start = Number(fields.get('start'));
    const end = Number(fields.get('end'));
    const keywords = [...new Set(fields.get('keywords').split(/[,，]/).map(s=>s.trim()).filter(Boolean))];
    setError('');
    setMessage('');
    if (!course.videos.some(v=>v.id===videoId) || !title || !content ||
        !Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end <= start ||
        keywords.length > 12 || keywords.some(k=>k.length>60)) {
      setError('請確認影片、內容、時間範圍與關鍵字。');
      return;
    }
    pending.current = true;
    setBusy(true);
    try {
      const { data, error: dbError } = await supabase.rpc('studyflow_add_transcript',{
        p_course_id:course.id,p_video_id:videoId,p_title:title,p_content:content,
        p_start_seconds:start,p_end_seconds:end,p_keywords:keywords
      });
      if (dbError || !Array.isArray(data) || data.length !== 1) throw Error('片段儲存失敗，請確認資料庫設定、授課權限及影片時間。');
      const row = data[0];
      onAdded({id:row.id,videoId:row.video_id,title:row.title,text:row.content,startSec:row.start_seconds,keywords});
      form.reset();
      setMessage('知識片段已新增，助教可搜尋此內容。');
    } catch (err) {
      setError(err.message || '知識片段新增失敗。');
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  return <form className="manage-course-form" onSubmit={save}>
    <h3>新增課程知識片段</h3>
    <p className="muted">請輸入自己有權使用的逐字稿或教學重點，時間以秒為單位。</p>
    {!course.videos.length && <p>請先新增課程影片。</p>}
    <fieldset disabled={busy || !course.videos.length}>
      <label>影片<select name="video" required defaultValue=""><option value="" disabled>請選擇影片</option>{course.videos.map(v=><option key={v.id} value={v.id}>{v.title}</option>)}</select></label>
      <label>片段標題<input name="title" required maxLength={200}/></label>
      <label>開始秒數<input name="start" type="number" min={0} max={2147483646} step={1} required/></label>
      <label>結束秒數<input name="end" type="number" min={1} max={2147483647} step={1} required/></label>
      <label>逐字稿／教材內容<textarea name="content" rows={5} maxLength={1200} required/></label>
      <label>關鍵字（選填，最多 12 個）<input name="keywords" placeholder="主鍵, primary key, SQL" maxLength={732}/></label>
      <div className="manage-course-actions"><button type="submit">{busy?'儲存中…':'新增知識片段'}</button></div>
    </fieldset>
    {message && <p role="status">{message}</p>}
    {error && <p role="alert">{error}</p>}
  </form>;
}
