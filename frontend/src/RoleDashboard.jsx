import React, { useEffect, useState } from 'react';
import { BookOpen, BrainCircuit, Clock3, PlayCircle, Users, ShieldCheck } from 'lucide-react';
import { supabase } from './supabase';
import { loadDashboard, formatPosition } from './dashboard.js';

function Metric({ label, value, icon: Icon }) {
  return <div className="stat dashboard-metric">
    <Icon size={20} aria-hidden="true" />
    <small>{label}</small>
    <strong>{value ?? '—'}</strong>
  </div>;
}

export default function RoleDashboard({ role, userId, onOpen, onManage }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    setData(null);
    loadDashboard(supabase, role, userId).then(result => {
      if (active) setData(result);
    }).catch(() => {
      if (active) setError('無法載入儀表板，請稍後再試。');
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [role, userId, revision]);

  const student = role === 'student';
  const teacher = role === 'teacher';
  const heading = student ? '我的學習總覽' : teacher ? '我的教學總覽' : '系統營運總覽';
  const metrics = student
    ? [['已發布修課數', data?.enrollments, BookOpen], ['我的可查詢問答數', data?.questions, BrainCircuit], ['已記錄播放位置的影片', data?.started, PlayCircle]]
    : teacher
      ? [['授課數', data?.courses, BookOpen], ['已發布課程', data?.published, BookOpen], ['草稿課程', data?.drafts, Clock3], ['教學影片', data?.videos, PlayCircle], ['修課人次', data?.enrollments, Users]]
      : [['使用者數', data?.users, Users], ['課程數', data?.courses, BookOpen], ['已發布課程', data?.published, BookOpen], ['草稿課程', data?.drafts, Clock3], ['影片數', data?.videos, PlayCircle], ['修課人次', data?.enrollments, ShieldCheck]];

  return <section className="role-dashboard" aria-label={heading}>
    <div className="section-head dashboard-heading">
      <div><span className="eyebrow">LIVE WORKSPACE</span><h3>{heading}</h3></div>
      <button type="button" className="text-btn" disabled={loading} onClick={() => setRevision(v => v + 1)}>重新整理</button>
    </div>
    {loading && <p role="status">正在讀取學習資料…</p>}
    {error && <p role="alert">{error}</p>}
    <div className="stats-grid dashboard-metrics">{metrics.map(([label, value, icon]) =>
      <Metric key={label} label={label} value={value} icon={icon} />)}</div>
    {!loading && data && <p className="muted">資料來自 Supabase，僅統計目前帳號有權讀取的紀錄；「—」代表無法取得資料，不代表零。</p>}
    {student && data && <div className="dashboard-details">
      <section className="panel">
        <h3>繼續觀看</h3>
        <p className="muted">進入課程後選擇同一部影片，即可接續已儲存的播放位置。</p>
        {data.recent === null ? <p>無法載入播放紀錄。</p> : !data.recent.length ? <p>目前沒有播放紀錄。</p> :
          <ul className="dashboard-list">{data.recent.map(row => <li key={row.video_id}>
            <div><b>{row.videos?.title || '課程影片'}</b><small>{row.videos?.courses?.title || '課程'} · {formatPosition(row.watched_seconds)}</small></div>
            <button type="button" disabled={!row.videos?.course_id} onClick={() => onOpen(row.videos.course_id)}>進入課程</button>
          </li>)}</ul>}
      </section>
      <section className="panel">
        <h3>最近提問</h3>
        {data.history === null ? <p>無法載入問答紀錄。</p> : !data.history.length ? <p>目前沒有提問紀錄。</p> :
          <ul className="dashboard-list">{data.history.map(row => <li key={row.id}>
            <div><b>{row.question}</b><small>{row.courses?.title || '課程'}</small></div>
            <button type="button" onClick={() => onOpen(row.course_id)}>查看課程</button>
          </li>)}</ul>}
      </section>
    </div>}
    {teacher && <div className="manage-course-actions"><button type="button" onClick={onManage}>前往課程管理</button></div>}
    {!student && !teacher && data && <section className="panel dashboard-roles">
      <h3>帳號角色分布</h3>
      {Object.entries({ student: '學生', teacher: '教師', admin: '管理員' }).map(([key, label]) => {
        const value = data.roles?.[key];
        const percent = Number.isSafeInteger(value) && Number.isSafeInteger(data.users) && data.users > 0 ? Math.min(100, Math.max(0, 100 * value / data.users)) : null;
        return <div key={key} className="dashboard-role-row">
          <span>{label}</span><div className="dashboard-role-track" aria-hidden="true"><div style={{width: (percent ?? 0) + '%'}} /></div>
          <b>{value ?? '—'}</b>
        </div>;
      })}
      <p className="muted">不顯示全站私人問答內容或將個人問答量誤作全站統計。</p>
    </section>}
  </section>;
}
