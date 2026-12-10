import React, { useRef, useState } from 'react';
import { supabase } from './supabase';
import { listRoster, addStudent, removeStudent } from './roster.js';

export default function CourseRoster({ course }) {
  const [rows, setRows] = useState(null);
  const [studentId, setStudentId] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const pending = useRef(false);

  async function perform(action) {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      if (action) setMessage(await action());
      try {
        setRows(await listRoster(supabase, course.id));
      } catch (err) {
        setRows(null);
        throw err;
      }
    } catch (err) {
      setError(err.message || '修課名單操作失敗。');
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  function add(event) {
    event.preventDefault();
    perform(async () => {
      const added = await addStudent(supabase, course.id, studentId);
      setStudentId('');
      return added ? '學生已加入課程。' : '該學生已在修課名單中。';
    });
  }

  function remove(student) {
    if (!window.confirm('確定移除此學生？移除後無法取得新的私密影片播放連結；既有連結在到期前仍可能有效。')) return;
    perform(async () => (await removeStudent(supabase, course.id, student.student_id))
      ? '已移除學生修課資格。' : '該學生已不在名單中。');
  }

  return (
    <section className="manage-course-form" aria-label="修課名單">
      <h3>修課學生管理｜{course.title}</h3>
      <p className="muted">請向學生取得帳號識別碼。未發布課程可預先建立修課名單。</p>
      <button type="button" className="text-btn" disabled={busy} onClick={() => perform()}>載入／重新整理名單</button>
      <form onSubmit={add}>
        <fieldset disabled={busy}>
          <label>學生帳號識別碼（UUID）
            <input value={studentId} onChange={e => setStudentId(e.target.value)} placeholder="貼上學生提供的 UUID" maxLength={40} required />
          </label>
          <div className="manage-course-actions"><button type="submit">加入學生</button></div>
        </fieldset>
      </form>
      {busy && <p role="status">處理中…</p>}
      {message && <p role="status">{message}</p>}
      {error && <p role="alert">{error}</p>}
      {rows && <><p>修課人數：{rows.length}</p>
        {rows.length === 0 ? <p>尚無修課學生。</p> : <ul className="roster-list">
          {rows.map(student => <li key={student.student_id}>
            <div><b>{student.full_name || '未設定姓名'}</b><small>{student.student_id}</small></div>
            <button type="button" disabled={busy} onClick={() => remove(student)}>移除</button>
          </li>)}
        </ul>}
      </>}
    </section>
  );
}
