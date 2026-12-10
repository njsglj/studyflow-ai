
import React, { useEffect, useRef, useState } from 'react';

import {
  BookOpen,
  BrainCircuit,
  LayoutDashboard,
  LogOut,
  ShieldCheck,
  PlayCircle,
  Users,
  PlusCircle,
  Clock3,
  ArrowRight,
  Bell,
  MessageSquare,
  Smartphone,
  Send
} from 'lucide-react';

import { AuthProvider, useAuth } from './AuthContext';
import Login from './Login';
import CourseVideos from './CourseVideos';
import TranscriptEditor from './TranscriptEditor';
import VideoKnowledge from './VideoKnowledge';
import StudyMaterials from './StudyMaterials';
import ShortClips from './ShortClips';
import LineBinding from './LineBinding';
import { NotificationCenter, SupportCenter, AdminControls, useUnreadNotices } from './AdminSupport';
import CourseManagement from './CourseManagement';
import RoleDashboard from './RoleDashboard';
import { supabase } from './supabase';
import { enrolledCourseIds } from './roster.js';
import Register from './Register';
import ForgotPassword from './ForgotPassword';
import ResetPassword from './ResetPassword';

import {
  getCourses,
  getCourse,
  askQuestion,
  getQuestionHistory
} from './api';

// 正式登入系統入口
export default function App() {
  return (
    <AuthProvider>
      <StudyFlow />
    </AuthProvider>
  );
}

function StudyFlow() {
  const {
    user,
    profile,
    role,
    loading,
    profileLoading,
    profileError,
    error,
    isRecovery,
    signOut,
    finishRecovery
  } = useAuth();

  const [authPage, setAuthPage] = useState('login');

  async function logout() {
    try {
      await signOut();
      setAuthPage('login');
    } catch (error) {
      alert(error.message);
    }
  }

  if (loading) {
    return (
      <main className="login">
        <div className="login-card">
          <h2>StudyFlow AI</h2>
          <p>正在確認登入狀態...</p>
        </div>
      </main>
    );
  }

  if (isRecovery && user) {
    return (
      <main className="login recovery-layout"><div className="login-card"><ResetPassword onSuccess={finishRecovery} /></div></main>
    );
  }

  if (!user) {
    return (
      <main className="login">
        <div className="login-card">
          <div className="brand">
            <div className="brand-icon">
              <BrainCircuit />
            </div>
            <div>
              <b>StudyFlow AI</b>
              <small>智慧課程影片學習平台</small>
            </div>
          </div>

          {error && <p role="alert">{error}</p>}

          {authPage === 'login' && <Login />}

          {authPage === 'register' && <Register />}

          {authPage === 'forgot' && <ForgotPassword />}

          <div className="login-actions">
            {authPage === 'login' ? (
              <>
                <button
                  className="secondary"
                  onClick={() => setAuthPage('register')}
                >
                  註冊新帳號
                </button>

                <button
                  className="secondary"
                  onClick={() => setAuthPage('forgot')}
                >
                  忘記密碼
                </button>
              </>
            ) : (
              <button
                className="secondary"
                onClick={() => setAuthPage('login')}
              >
                返回會員登入
              </button>
            )}
          </div>
        </div>

        <section className="login-art brand-landing" aria-label="StudyFlow 平台介紹">
          <div className="landing-inner">
            <span className="eyebrow">STUDYFLOW AI / 3.0</span>
            <h1>從觀看影片，<br/>到<span>真正理解。</span></h1>
            <p>整合課程影音、知識檢索與智慧複習，打造自己的學習節奏。</p>
            <div className="landing-features">
              <article><BrainCircuit size={24}/><div><b>課程智慧助教</b><small>根據教材搜尋並引用來源</small></div></article>
              <article><PlayCircle size={24}/><div><b>影片時間戳記</b><small>從課程重點回看對應片段</small></div></article>
              <article><BookOpen size={24}/><div><b>智慧複習中心</b><small>教材摘錄與自動複習測驗</small></div></article>
            </div>
            <small className="landing-foot">STUDYFLOW AI · 個人化課程學習平台</small>
          </div>
        </section>
      </main>
    );
  }

  if (profileLoading) {
    return (
      <main className="login">
        <div className="login-card">
          <h2>正在載入使用者資料...</h2>
        </div>
      </main>
    );
  }

  if (
    profileError ||
    !profile ||
    !['student', 'teacher', 'admin'].includes(role)
  ) {
    return (
      <main className="login">
        <div className="login-card">
          <h2>無法載入使用者資料</h2>
          <p>{profileError || '找不到有效的使用者角色'}</p>
          <button onClick={logout}>登出</button>
        </div>
      </main>
    );
  }

  return (
    <Workspace
      key={user.id + ':' + role}
      user={user}
      profile={profile}
      role={role}
      logout={logout}
    />
  );
}

function QuestionHistory({ courseId, latestAnswer, onSelect }) {
  const [history, setHistory] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    getQuestionHistory(courseId).then(rows => {
      if (active) {
        setHistory(rows);
        setError('');
      }
    }).catch(() => {
      if (active) setError('目前無法載入問答紀錄。');
    });
    return () => { active = false; };
  }, [courseId, latestAnswer]);

  return (
    <details>
      <summary>我的問答紀錄</summary>
      {error ? <p role="status">{error}</p> : history === null ? <p>載入中…</p> :
        history.length === 0 ? <p>這門課還沒有問答紀錄。</p> : (
          <ul>
            {history.map(record => (
              <li key={record.id}>
                <button className="text-btn" type="button" onClick={() => onSelect(record)}>
                  {record.question}
                </button>
              </li>
            ))}
          </ul>
        )}
    </details>
  );
}

// 正式學習平台
function Workspace({ user, profile, role, logout }) {
  const {count:unreadNotices,refresh:refreshNotices}=useUnreadNotices(user.id);
  const [courses, setCourses] = useState([]);
  const [enrolled, setEnrolled] = useState(new Set());
  const loadSequence = useRef(0);
  const courseSequence = useRef(0);
  const qaSequence = useRef(0);
  const [selected, setSelected] = useState(null);
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState(null);
  const playerRef = useRef(null);
  const [loading, setLoading] = useState(false);
  const [tab, setTab] = useState('home');
  const visibleCourses = role === 'student' && tab === 'home'
    ? courses.filter(c => c.status === 'published' && enrolled.has(c.id)) : courses;
  const [apiError, setApiError] = useState('');
  const [courseLoading, setCourseLoading] = useState(true);

  const name =
    profile.full_name ||
    profile.name ||
    user.email ||
    '使用者';

  const roleLabel = {
    student: '學生',
    teacher: '教師',
    admin: '管理員'
  }[role];

  async function load() {
    const sequence = ++loadSequence.current;
    setCourseLoading(true);
    setApiError('');
    try {
      const data = await getCourses();
      if (!Array.isArray(data)) throw new Error('課程資料格式錯誤');
      const ids = role === 'student' ? await enrolledCourseIds(supabase, user.id) : new Set();
      if (sequence !== loadSequence.current) return;
      setCourses(data);
      setEnrolled(ids);
    } catch (error) {
      if (sequence !== loadSequence.current) return;
      setEnrolled(new Set());
      setApiError(error.message);
    } finally {
      if (sequence === loadSequence.current) setCourseLoading(false);
    }
  }

  useEffect(() => {
    load();
    return () => { loadSequence.current++; };
  }, [user.id, role]);

  async function openCourse(id) {
    const sequence = ++courseSequence.current;
    ++qaSequence.current;
    setLoading(false);
    setApiError('');

    try {
      const data = await getCourse(id);
      if (sequence !== courseSequence.current) return;
      setSelected(data);
      setQuestion('');
      setAnswer(null);
    } catch (error) {
      if (sequence === courseSequence.current) setApiError(error.message);
    }
  }

  async function ask(followUp = false) {
    if (!question.trim() || !selected || loading) return;
    const previousId = followUp && answer?.courseId === selected.id && answer.historySaved !== false && answer.question ? answer.id : undefined;
    if (followUp && !previousId) return;

    const sequence = ++qaSequence.current;
    setLoading(true);
    setAnswer(null);

    try {
      const data = await askQuestion(
        selected.id,
        question.trim(), previousId
      );

      if (sequence === qaSequence.current) setAnswer({ ...data, question: question.trim(), courseId: selected.id });
    } catch (error) {
      if (sequence === qaSequence.current) setAnswer({
        courseId: selected.id,
        answer: error.message,
        citations: []
      });
    } finally {
      if (sequence === qaSequence.current) setLoading(false);
    }
  }

  async function navigate(nextTab) {
    if (nextTab === 'admin' && role !== 'admin') return;
    if (nextTab === 'line' && role !== 'student') return;
    if (nextTab === 'manage' && role !== 'teacher') return;

    ++courseSequence.current;
    ++qaSequence.current;
    setLoading(false);
    setTab(nextTab);
    setSelected(null);
    setAnswer(null);
    setApiError('');

    if (role === 'student' && (nextTab === 'home' || nextTab === 'courses')) load();


  }

  return (
    <div className="app">

      {/* 左側選單 */}
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-icon">
            <BrainCircuit />
          </div>

          <div>
            <b>StudyFlow AI</b>
            <small>LEARNING PLATFORM</small>
          </div>
        </div>

        <div className="nav-label">WORKSPACE</div>

        <button
          className={tab === 'home' ? 'nav active' : 'nav'}
          onClick={() => navigate('home')}
        >
          <LayoutDashboard size={18} />
          {role === 'teacher' ? '教學總覽' : role === 'admin' ? '系統總覽' : '學習總覽'}
        </button>

        <button
          className={tab === 'courses' ? 'nav active' : 'nav'}
          onClick={() => navigate('courses')}
        >
          <BookOpen size={18} />
          課程探索
        </button>

        <button
          className={tab === 'shorts' ? 'nav active' : 'nav'}
          onClick={() => navigate('shorts')}
        >
          <PlayCircle size={18} />
          {role === 'admin' ? '短影片審核' : role === 'teacher' ? '短影片投稿' : '教學短影片'}
        </button>

        <button className={tab==='notices'?'nav active':'nav'} onClick={()=>navigate('notices')}>
          <Bell size={18}/> 通知中心 {unreadNotices===null?'':unreadNotices>0?'（'+unreadNotices+'）':''}
        </button>
        <button className={tab==='support'?'nav active':'nav'} onClick={()=>navigate('support')}>
          <MessageSquare size={18}/> {role==='admin'?'問題回報管理':'問題回報'}
        </button>

        {role==='student'&&<button className={tab==='line'?'nav active':'nav'} onClick={()=>navigate('line')}><Smartphone size={18}/> LINE 智慧助教</button>}

        {role === 'teacher' && (
          <button
            className={tab === 'manage' ? 'nav active' : 'nav'}
            onClick={() => navigate('manage')}
          >
            <PlusCircle size={18} />
            課程管理
          </button>
        )}

        {role === 'admin' && (
          <button
            className={tab === 'admin' ? 'nav active' : 'nav'}
            onClick={() => navigate('admin')}
          >
            <ShieldCheck size={18} />
            系統管理
          </button>
        )}

        <div className="sidebar-bottom">
          <div className="user-mini">
            <div className="avatar">{name[0]}</div>

            <div>
              <b>{name}</b>
              <small>{roleLabel} · 已驗證帳號</small>
            </div>
          </div>

          <button className="logout" onClick={logout}>
            <LogOut size={16} />
            登出
          </button>
        </div>
      </aside>

      {/* 主要內容 */}
      <main className="content">
        <header>
          <div>
            <span className="eyebrow">
              STUDY WORKSPACE / {roleLabel}
            </span>

            <h2>
              {selected
                ? selected.title
                : tab === 'admin'
                ? '系統管理'
                : tab === 'manage'
                ? '課程管理'
                : tab === 'shorts'
                ? '教學短影片'
                : tab === 'notices'
                ? '通知中心'
                : tab === 'support'
                ? '問題回報'
                : tab === 'line'
                ? 'LINE 智慧助教'
                : '您好，' + name}
            </h2>
          </div>

          <div className="top-right">
            <span className="status-dot" />
            STUDYFLOW AI 3.0
            <div className="avatar">{name[0]}</div>
          </div>
        </header>

        {apiError && (
          <div className="panel" role="alert">
            <b>系統提示</b>
            <p>{apiError}</p>
          </div>
        )}

        {/* 課程詳細內容 */}
        {selected ? (
          <section className="course-view">
            <button
              className="back"
              onClick={() => {
                ++courseSequence.current;
                ++qaSequence.current;
                setLoading(false);
                setSelected(null);
                setAnswer(null);
              }}
            >
              ← 返回課程
            </button>

            <div className="course-grid">
              <div>
                <CourseVideos
                  key={selected.id}
                  course={selected}
                  playerRef={playerRef}
                  studentId={role === 'student' ? user.id : undefined}
                  canAddVideo={role === 'teacher' && selected.teacherId === user.id}
                  onVideoAdded={video => setSelected(current =>
                    current?.id === selected.id
                      ? { ...current, videos: [...current.videos, video] }
                      : current
                  )}
                />

                {role === 'teacher' && selected.teacherId === user.id && <TranscriptEditor
                  key={selected.id}
                  course={selected}
                  onAdded={segment => setSelected(current => current?.id === selected.id
                    ? { ...current, transcripts: [...(current.transcripts || []), segment].sort((a,b)=>a.startSec-b.startSec) }
                    : current)}
                />}

                {role === 'teacher' && selected.teacherId === user.id && <VideoKnowledge
                  key={selected.id}
                  course={selected}
                  onImported={segments => setSelected(current => current?.id === selected.id
                    ? { ...current, transcripts: [...new Map([...(current.transcripts || []), ...segments].map(segment => [segment.id, segment])).values()].sort((a,b)=>a.startSec-b.startSec) }
                    : current)}
                />}

                {selected.canPlay && <StudyMaterials key={selected.id}
                  course={selected}
                  onPlay={(id, seconds) => playerRef.current?.playAt(id, seconds)} />}

                <div className="panel">
                  <h3>課程影片重點</h3>

                  {selected.transcripts?.map(v => (
                    <div className="segment" key={v.id}>
                      <button className="time" type="button"
                        aria-label={v.title + "，跳到 " + v.startSec + " 秒"}
                        onClick={() => playerRef.current?.playAt(v.videoId, v.startSec)}>
                        <Clock3 size={14} />
                        {Math.floor(v.startSec / 60)}:
                        {String(v.startSec % 60).padStart(2, '0')}
                      </button>

                      <div>
                        <b>{v.title}</b>
                        <p>{v.text}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* AI 課程助教 */}
              {selected.canPlay && <div className="panel ai-panel">
                <div className="ai-heading">
                  <div className="ai-icon">
                    <BrainCircuit />
                  </div>

                  <div>
                    <b>AI 課程助教</b>
                    <small>中英文課程檢索 · 來源引用</small>
                  </div>

                  <span className="live">● READY</span>
                </div>

                <div className="chat-empty">
                  <div className="chat-symbol">
                    <BrainCircuit size={25} />
                  </div>

                  <b>想了解這堂課的什麼內容？</b>

                  <p>
                    輸入問題，系統會搜尋相關課程片段。
                  </p>

                  <div className="suggestions">
                    {[
                      '這堂課的核心觀念是什麼？',
                      '請整理這堂課的重點',
                      '這堂課有哪些重要概念？'
                    ].map(q => (
                      <button
                        key={q}
                        onClick={() => setQuestion(q)}
                      >
                        {q}
                      </button>
                    ))}
                  </div>
                </div>

                {answer?.courseId === selected.id && (
                  <div className="answer">
                    {answer.question && <p><b>本次問題：</b>{answer.question}</p>}
                    <b>助教回答</b>
                    {answer.mode && <p className="muted">{answer.mode === 'generated' ? 'AI 整理 · 請核對課程來源' : '課程逐字稿檢索'}</p>}
                    {answer.retrieval === 'hybrid' && <p className="muted">已使用向量與文字混合檢索。</p>}
                    {answer.semanticUnavailable && <p role="status">向量服務暫不可用，已回到文字檢索。</p>}
                    {answer.generationUnavailable && <p role="status">目前生成服務無法使用，已改用課程原文回答。</p>}
                    <p style={{ whiteSpace: 'pre-wrap' }}>{answer.answer}</p>
                    {answer.historySaved === false && <p role="status">本次回答未儲存至問答紀錄。</p>}

                    {answer.citations?.map(c => (
                      <button
                        className="citation"
                        type="button"
                        key={c.segmentId}
                        disabled={!selected.videos.some(video => video.id === c.videoId)}
                        onClick={() => playerRef.current?.playAt(c.videoId, c.startSec)}
                      >
                        <Clock3 size={14} />
                        {c.title} ·
                        {Math.floor(c.startSec / 60)}:
                        {String(c.startSec % 60).padStart(2, '0')}
                      </button>
                    ))}
                  </div>
                )}

                <QuestionHistory
                  key={selected.id}
                  courseId={selected.id}
                  latestAnswer={answer?.courseId === selected.id && answer.historySaved ? answer.id : null}
                  onSelect={record => setAnswer({ ...record, courseId: selected.id })}
                />

                <div className="askbox">
                  <textarea
                    value={question}
                    onChange={e => setQuestion(e.target.value)}
                    aria-label="課程問題"
                    placeholder="輸入你想詢問的課程問題..."
                    maxLength={1000}
                    rows="3"
                  />

                  <button
                    onClick={() => ask(false)}
                    disabled={loading || !question.trim()}
                  >
                    {loading ? '搜尋中...' : '送出問題'}
                    <Send size={16} />
                  </button>
                  <button type="button" className="secondary" onClick={() => ask(true)} disabled={loading || !question.trim() || answer?.courseId !== selected.id || !answer?.id || !answer?.question || answer?.historySaved === false}>延續上題</button>
                  <button type="button" className="secondary" disabled={loading} onClick={() => { setAnswer(null); setQuestion(''); }}>開始新對話</button>
                </div>
              </div>}
            </div>
          </section>

        ) : tab === 'line' && role === 'student' ? (
          <LineBinding key={user.id} userId={user.id} />
        ) : tab === 'notices' ? (
          <NotificationCenter unread={unreadNotices} onChanged={refreshNotices} />
        ) : tab === 'support' ? (
          <SupportCenter role={role} onChanged={refreshNotices} />
        ) : tab === 'shorts' ? (

          <ShortClips role={role} userId={user.id} courses={courses} onOpen={openCourse} />

        ) : tab === 'manage' && role === 'teacher' ? (

          <CourseManagement
            courses={courses}
            userId={user.id}
            loading={courseLoading}
            onRefresh={load}
            onOpen={openCourse}
            onSaved={saved => setCourses(current => current.some(c => c.id === saved.id)
              ? current.map(c => c.id === saved.id ? saved : c)
              : [saved, ...current])}
          />

        ) : tab === 'admin' && role === 'admin' ? (

          <>
            <RoleDashboard key={user.id + ':admin'} role={role} userId={user.id} onOpen={openCourse} />
            <AdminControls userId={user.id} onChanged={refreshNotices} />
          </>

        ) : (

          /* 學習首頁 */
          <>
            {tab === 'home' && <RoleDashboard role={role} userId={user.id} onOpen={openCourse} onManage={() => navigate('manage')} />}
            {role === 'student' && <section className="panel student-enrollment-id">
              <h3>我的修課識別碼</h3>
              <p className="muted">請將此識別碼提供給授課教師以加入課程。這是帳號 ID，不是密碼。</p>
              <input aria-label="我的修課識別碼" readOnly value={user.id} onFocus={e => e.target.select()} />
            </section>}
            <section className="hero">
              <div>
                <span className="pill">
                  ✦ YOUR PERSONAL LEARNING SPACE
                </span>

                <h1>把複習變得更有效率。</h1>

                <p>
                  不用反覆拖曳影片時間軸，直接提問，
                  快速找到課程中的關鍵知識。
                </p>

                <button onClick={() => navigate('courses')}>
                  探索課程
                  <ArrowRight size={16} />
                </button>
              </div>

              <div className="hero-graphic">
                <div className="ring" />

                <div className="hero-brain">
                  <BrainCircuit size={72} />
                </div>

                <div className="mini-card">
                  AI KNOWLEDGE MATCH
                  <b>課程片段學習</b>
                </div>
              </div>
            </section>

            <div className="section-head">
              <div>
                <span className="eyebrow">
                  CONTINUE LEARNING
                </span>
                <h3>{tab === 'courses' ? '探索課程' : '我的課程'}</h3>
              </div>

              <button
                className="text-btn"
                onClick={load}
              >
                重新整理 →
              </button>
            </div>

            {courseLoading && <p>正在載入課程...</p>}

            {!courseLoading && !visibleCourses.length && (
              <p>目前沒有可顯示的課程。</p>
            )}

            <section className="course-cards">
              {visibleCourses.map((c, i) => (
                <article
                  className="course-card"
                  key={c.id}
                  onClick={() => openCourse(c.id)}
                  onKeyDown={event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();openCourse(c.id)}}}
                  role="button" tabIndex={0} aria-label={'進入課程：'+c.title}
                >
                  <div className={'course-cover cover' + (i % 2)}>
                    <span>COURSE {i + 1}</span>
                    <BookOpen size={36} />
                  </div>

                  <div className="course-info">
                    <span className="tag">{role === 'student' ? (enrolled.has(c.id) ? '已修課' : '尚未修課') : '課程學習'}</span>

                    <h3>{c.title}</h3>
                    <p>{c.description}</p>

                    <div className="course-foot">
                      <span>
                        <PlayCircle size={14} />
                        學習片段
                      </span>

                      <b>進入課程 →</b>
                    </div>
                  </div>
                </article>
              ))}
            </section>
          </>
        )}
      </main>
    </div>
  );
}
