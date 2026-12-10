import { readAdminOverview } from './adminOverview.js';
import { answerFromTranscripts } from './courseAnswer.js';
import { createCourseAssistant } from './courseAssistant.js';
import { createSemanticSearch } from './semanticSearch.js';
import { createSpeechTranscriber } from './speechTranscription.js';
import { createLineWebhook } from './lineWebhook.js';

import express from 'express';
import cors from 'cors';
import { randomUUID } from 'node:crypto';
import { pathToFileURL } from 'node:url';

import {
  canWatch, checked, courseResponse, createCourse, findCourse,
  listCourses, listTranscripts, listVideos, playbackUrl, validId
} from './catalog.js';

import { requireAuth } from './auth.js';
import { requireRole } from './roles.js';

export const app = express();
const generateCourseAnswer = createCourseAssistant({ env: process.env });
const semantic = createSemanticSearch({env:process.env});
const transcribeVideo = createSpeechTranscriber({env:process.env});

const route = handler => (req, res, next) =>
  Promise.resolve(handler(req, res)).catch(next);

// ==============================
// 1. CORS 與基本設定
// ==============================

const allowedOrigins = (
  process.env.CORS_ORIGIN || ''
)
  .split(',')
  .map(origin => origin.trim())
  .filter(Boolean);

app.use(cors({
  origin: allowedOrigins
}));

// LINE signature verification needs the exact unparsed request bytes.
const lineWebhook = createLineWebhook();
app.post('/api/line/webhook', express.raw({type:'application/json',limit:'256kb'}), (req,res,next) => {
  if(!lineWebhook)return res.sendStatus(503);
  Promise.resolve(lineWebhook(req,res)).catch(next);
});

app.use(express.json({
  limit: '1mb'
}));

const allRoles = requireRole(
  'student',
  'teacher',
  'admin'
);

// ==============================
// 2. 系統健康檢查
// ==============================

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    service: 'StudyFlow API',
    version: '3.0.0',
    authentication: 'Supabase'
  });
});

// ==============================
// 3. 停用舊版示範登入
// ==============================

app.post('/api/auth/demo-login', (_req, res) => {
  res.status(410).json({
    message: '示範登入已停用，請使用正式帳號登入'
  });
});

// ==============================
// 4. 取得目前登入使用者
// ==============================

app.get(
  '/api/auth/me',
  requireAuth,
  allRoles,
  (req, res) => {
    res.json({
      user: {
        id: req.user.id,
        name: req.profile.full_name,
        email: req.user.email,
        role: req.role
      }
    });
  }
);

// ==============================
// 5. 課程列表
// ==============================

app.get(
  '/api/courses',
  requireAuth,
  allRoles,
  route(async (req, res) => {
    res.json(await listCourses(req));
  })
);

app.get('/api/courses/:id', requireAuth, allRoles, route(async (req, res) => {
  const course = await findCourse(req, req.params.id);
  if (!course) return res.status(404).json({ message: '課程不存在' });

  const canPlay = await canWatch(req, course);
  const [videos, transcripts] = canPlay
    ? await Promise.all([listVideos(req, course.id), listTranscripts(req, course.id)])
    : [[], []];

  res.json({
    ...courseResponse(course),
    canPlay,
    videos: videos.map(video => ({ id: video.id, title: video.title })),
    transcripts
  });
}));

app.get('/api/courses/:id/videos/:videoId/playback', requireAuth, allRoles,
  route(async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    const course = await findCourse(req, req.params.id);
    if (!course) return res.status(404).json({ message: '課程不存在' });
    if (!(await canWatch(req, course))) {
      return res.status(403).json({ message: '您沒有權限觀看此課程' });
    }
    const url = await playbackUrl(req, course, req.params.videoId);
    if (!url) return res.status(404).json({ message: '影片目前無法播放' });
    res.json({ url });
  })
);

app.post('/api/courses', requireAuth, requireRole('teacher', 'admin'),
  route(async (req, res) => {
    const { title, description } = req.body || {};
    if (typeof title !== 'string' || !title.trim()) {
      return res.status(400).json({ message: '請輸入課程名稱' });
    }
    const course = await createCourse(req, title.trim(),
      typeof description === 'string' ? description.trim() : '');
    res.status(201).json(course);
  })
);

// ==============================
// 8. AI 課程智慧問答
// ==============================

app.get('/api/courses/:id/qa-history', requireAuth, allRoles, route(async (req, res) => {
  res.set('Cache-Control', 'private, no-store');
  const course = await findCourse(req, req.params.id);
  if (!course) return res.status(404).json({ message: '課程不存在' });
  if (!(await canWatch(req, course))) {
    return res.status(403).json({ message: '您沒有權限查看課程問答紀錄' });
  }
  const rows = await checked(req.db.from('qa_history')
    .select('id,question,answer,citations,created_at')
    .eq('user_id', req.user.id).eq('course_id', course.id)
    .order('created_at', { ascending: false }).order('id').limit(20));
  res.json(rows);
}));

app.post('/api/courses/:id/videos/:videoId/transcribe', requireAuth, requireRole('teacher'), route(async (req,res) => {
  res.set('Cache-Control','private, no-store');
  const course = await findCourse(req,req.params.id);
  if (!course || course.teacher_id !== req.user.id) return res.status(403).json({message:'僅授課教師可轉錄影片'});
  if (!validId(req.params.videoId)) return res.status(400).json({message:'無效的影片識別碼'});
  if (req.body?.confirmed !== true) return res.status(400).json({message:'請先確認教材權利及外部語音服務資料傳輸'});
  const video = await checked(req.db.from('videos').select('id,course_id,storage_path').eq('id',req.params.videoId).eq('course_id',course.id).maybeSingle());
  if (!video) return res.status(404).json({message:'找不到此課程的影片'});
  try {
    res.json(await transcribeVideo(req.db,course,video,true));
  } catch {
    res.status(503).json({message:'語音轉錄未完成，請確認影片、服務設定或稍後重新整理'});
  }
}));

app.post('/api/courses/:id/knowledge-index', requireAuth, requireRole('teacher'), route(async (req,res) => {
  res.set('Cache-Control','private, no-store');
  const course = await findCourse(req, req.params.id);
  if (!course || course.teacher_id !== req.user.id) return res.status(403).json({message:'僅授課教師可更新知識索引'});
  try {
    res.json(await semantic.index(req.db,course.id));
  } catch {
    res.status(503).json({message:'索引更新暫時無法完成，請確認資料庫及向量服務設定'});
  }
}));

app.post(
  '/api/qa',
  requireAuth,
  allRoles,
  route(async (req, res) => {
    const { courseId, question, previousQuestionId } = req.body || {};

    const userId = req.user.id;

    if (
      typeof question !== 'string' ||
      !question.trim() || question.trim().length > 1000
    ) {
      return res.status(400).json({
        message: '請輸入 1–1000 字的問題'
      });
    }

    const course = await findCourse(req, courseId);

    if (!course) {
      return res.status(404).json({
        message: '課程不存在'
      });
    }

    if (!(await canWatch(req, course))) {
      return res.status(403).json({
        message: '您沒有權限使用此課程問答'
      });
    }

    let contextQuestion = question.trim();
    if (previousQuestionId !== undefined && previousQuestionId !== null) {
      if (!validId(previousQuestionId)) return res.status(400).json({ message: '無效的前一題識別碼' });
      const previous = await checked(req.db.from('qa_history').select('question')
        .eq('id', previousQuestionId).eq('course_id', course.id).eq('user_id', userId).maybeSingle());
      if (!previous || typeof previous.question !== 'string') return res.status(404).json({ message: '找不到此課程的前一題' });
      contextQuestion = '前一題：' + previous.question.slice(0, 500) + '\n本次追問：' + question.trim();
    }
    const textAnswer = answerFromTranscripts(await listTranscripts(req, course.id), contextQuestion);
    const retrieved = await semantic.search(req.db, course.id, contextQuestion, textAnswer);
    const record = {
      id: randomUUID(),
      courseId,
      userId,
      question: question.trim(),
      ...await generateCourseAnswer(course.id, contextQuestion,
        retrieved),
      createdAt: new Date().toISOString()
    };

    const { error } = await req.db.from('qa_history').insert({
      id: record.id,
      user_id: userId,
      course_id: course.id,
      question: record.question,
      answer: record.answer,
      citations: record.citations,
      created_at: record.createdAt
    });
    res.set('Cache-Control', 'private, no-store');
    res.json({ ...record, historySaved: !error });
  })
);

// ==============================
// 9. 管理員系統總覽
// ==============================

app.get(
  '/api/admin/overview',
  requireAuth,
  requireRole('admin'),
  route(async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    res.json(await readAdminOverview(req.db, req.user.id));
  })
);

// ==============================
// 10. API 錯誤處理
// ==============================

app.use((_req, res) => {
  res.status(404).json({
    message: '找不到指定的 API'
  });
});

app.use((error, _req, res, _next) => {
  console.error('API error:', error.message);

  res.status(
    error.status === 400 ? 400 :
    error.status === 413 ? 413 : 500
  ).json({
    message: '系統無法處理此請求'
  });
});

// ==============================
// 11. 啟動伺服器
// ==============================

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = process.env.PORT || 4000;
  app.listen(port, () => console.log(`StudyFlow API listening on ${port}`));
}
