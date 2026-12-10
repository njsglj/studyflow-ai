import React, { useRef, useState } from 'react';
import { supabase } from './supabase';
import CourseRoster from './CourseRoster';
import { createDraftCourse, updateOwnedCourse } from './courseManagement.js';

function CourseForm({ course, onSaved, onOpen }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const pending = useRef(false);

  async function submit(event) {
    event.preventDefault();
    if (pending.current) return;
    const form = event.currentTarget;
    const values = new FormData(form);
    const title = values.get('title');
    const description = values.get('description');
    const published = values.get('status') === 'published';
    if (course?.status === 'published' && !published &&
        !window.confirm('取消發布後，學生將無法新開啟課程影片，已簽發的播放網址仍可能在到期前有效。確定取消發布？')) return;
    pending.current = true;
    setBusy(true);
    setMessage('');
    setError('');
    try {
      const saved = course
        ? await updateOwnedCourse(supabase, course, title, description, published)
        : await createDraftCourse(supabase, title, description);
      if (!course) form.reset();
      onSaved(saved);
      setMessage(course ? '課程已更新。' : '草稿已建立，可在下方編輯後發布。');
    } catch (err) {
      setError(err.message || '課程儲存失敗。');
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  return (
    <form className="manage-course-form" onSubmit={submit}>
      <h3>{course ? course.title : '建立新課程草稿'}</h3>
      {course && <p className="muted">目前狀態：{course.status === 'published' ? '已發布' : '未發布（草稿）'}</p>}
      <fieldset disabled={busy}>
        <label>課程名稱<input name="title" defaultValue={course?.title ?? ''} maxLength={200} required /></label>
        <label>課程介紹<textarea name="description" defaultValue={course?.description ?? ''} maxLength={2000} rows={3} /></label>
        {course && <label>發布狀態<select name="status" defaultValue={course.status}>
          <option value="draft">未發布（草稿）</option>
          <option value="published">已發布</option>
        </select></label>}
        <div className="manage-course-actions">
          <button type="submit">{busy ? '儲存中…' : course ? '儲存變更' : '建立草稿'}</button>
          {course && <button type="button" onClick={() => onOpen(course.id)}>進入課程與影片</button>}
        </div>
      </fieldset>
      {message && <p role="status">{message}</p>}
      {error && <p role="alert">{error}</p>}
    </form>
  );
}

export default function CourseManagement({ courses, userId, onSaved, onOpen, onRefresh, loading }) {
  const owned = courses.filter(course => course.teacherId === userId);
  return (
    <section className="panel course-management">
      <CourseForm onSaved={onSaved} />
      <div className="section-head">
        <h3>我的教學課程（{owned.length}）</h3>
        <button className="text-btn" type="button" onClick={onRefresh} disabled={loading}>重新整理</button>
      </div>
      {loading && <p role="status">載入課程中…</p>}
      {!loading && !owned.length && <p>尚未建立課程。</p>}
      {owned.map(course => <React.Fragment key={course.id}>
        <CourseForm key={JSON.stringify([course.id, course.title, course.description, course.status])}
          course={course} onSaved={onSaved} onOpen={onOpen} />
        <CourseRoster course={course} />
      </React.Fragment>)}
    </section>
  );
}
