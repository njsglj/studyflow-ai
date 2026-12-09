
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
  Send
} from 'lucide-react';

import { AuthProvider, useAuth } from './AuthContext';
import Login from './Login';
import CourseVideos from './CourseVideos';
import Register from './Register';
import ForgotPassword from './ForgotPassword';
import ResetPassword from './ResetPassword';

import {
  getCourses,
  getCourse,
  createCourse,
  askQuestion,
  getQuestionHistory,
  getAdminOverview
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
      <ResetPassword onSuccess={finishRecovery} />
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

        <div className="login-art">
          <div className="orb orb1" />
          <div className="orb orb2" />

          <div className="floating">
            <BookOpen size={22} />
            <span>課程知識庫</span>
            <strong>搜尋 · 理解 · 回看</strong>
          </div>
        </div>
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
      key={user.id}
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
  const [courses, setCourses] = useState([]);
  const [selected, setSelected] = useState(null);
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState(null);
  const playerRef = useRef(null);
  const [loading, setLoading] = useState(false);
  const [tab, setTab] = useState('home');
  const [newTitle, setNewTitle] = useState('');
  const [overview, setOverview] = useState(null);
  const [apiError, setApiError] = useState('');
  const [courseLoading, setCourseLoading] = useState(true);
  const [creating, setCreating] = useState(false);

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
    setCourseLoading(true);
    setApiError('');

    try {
      const data = await getCourses();

      if (!Array.isArray(data)) {
        throw new Error('課程資料格式錯誤');
      }

      setCourses(data);
    } catch (error) {
      setApiError(error.message);
    } finally {
      setCourseLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, [user.id]);

  async function openCourse(id) {
    setApiError('');

    try {
      const data = await getCourse(id);
      setSelected(data);
      setQuestion('');
      setAnswer(null);
    } catch (error) {
      setApiError(error.message);
    }
  }

  async function ask() {
    if (!question.trim() || !selected || loading) return;

    setLoading(true);
    setAnswer(null);

    try {
      const data = await askQuestion(
        selected.id,
        question.trim()
      );

      setAnswer({ ...data, courseId: selected.id });
    } catch (error) {
      setAnswer({
        courseId: selected.id,
        answer: error.message,
        citations: []
      });
    } finally {
      setLoading(false);
    }
  }

  async function addCourse() {
    if (
      !newTitle.trim() ||
      role !== 'teacher' ||
      creating
    ) return;

    setCreating(true);
    setApiError('');

    try {
      await createCourse({
        title: newTitle.trim(),
        description: '由教師建立的課程'
      });

      setNewTitle('');
      await load();
    } catch (error) {
      setApiError(error.message);
    } finally {
      setCreating(false);
    }
  }

  async function navigate(nextTab) {
    if (nextTab === 'admin' && role !== 'admin') return;
    if (nextTab === 'manage' && role !== 'teacher') return;

    setTab(nextTab);
    setSelected(null);
    setAnswer(null);
    setApiError('');

    if (nextTab === 'admin') {
      setOverview(null);

      try {
        setOverview(await getAdminOverview());
      } catch (error) {
        setApiError(error.message);
      }
    }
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
          學習總覽
        </button>

        <button
          className={tab === 'courses' ? 'nav active' : 'nav'}
          onClick={() => navigate('courses')}
        >
          <BookOpen size={18} />
          課程探索
        </button>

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
                    <small>課程逐字稿檢索</small>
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
                    <b>助教回答</b>
                    <p>{answer.answer}</p>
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
                    placeholder="輸入你想詢問的課程問題..."
                    rows="3"
                  />

                  <button
                    onClick={ask}
                    disabled={loading}
                  >
                    {loading ? '搜尋中...' : '送出問題'}
                    <Send size={16} />
                  </button>
                </div>
              </div>}
            </div>
          </section>

        ) : tab === 'manage' && role === 'teacher' ? (

          /* 教師課程管理 */
          <section className="panel">
            <h3>建立新課程</h3>

            <div className="inline-form">
              <input
                value={newTitle}
                onChange={e => setNewTitle(e.target.value)}
                placeholder="輸入課程名稱"
              />

              <button
                onClick={addCourse}
                disabled={creating}
              >
                {creating ? '建立中...' : '新增課程'}
              </button>
            </div>

            <h3>我的教學課程</h3>
            {courses.filter(course => course.teacherId === user.id).map(course => (
              <button key={course.id} className="secondary" onClick={() => openCourse(course.id)}>
                {course.title}
              </button>
            ))}
          </section>

        ) : tab === 'admin' && role === 'admin' ? (

          /* 管理員系統總覽 */
          <section className="stats-grid">
            <div className="stat">
              <Users />
              <small>使用者數量</small>
              <strong>{overview?.users ?? '—'}</strong>
            </div>

            <div className="stat">
              <BookOpen />
              <small>課程數量</small>
              <strong>{overview?.courses ?? '—'}</strong>
            </div>

            <div className="stat">
              <BrainCircuit />
              <small>我的問答紀錄</small>
              <strong>{overview?.questions ?? '—'}</strong>
            </div>
          </section>

        ) : (

          /* 學習首頁 */
          <>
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
                <h3>我的課程</h3>
              </div>

              <button
                className="text-btn"
                onClick={load}
              >
                重新整理 →
              </button>
            </div>

            {courseLoading && <p>正在載入課程...</p>}

            {!courseLoading && !courses.length && (
              <p>目前沒有可顯示的課程。</p>
            )}

            <section className="course-cards">
              {courses.map((c, i) => (
                <article
                  className="course-card"
                  key={c.id}
                  onClick={() => openCourse(c.id)}
                >
                  <div className={'course-cover cover' + (i % 2)}>
                    <span>COURSE {i + 1}</span>
                    <BookOpen size={36} />
                  </div>

                  <div className="course-info">
                    <span className="tag">課程學習</span>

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
