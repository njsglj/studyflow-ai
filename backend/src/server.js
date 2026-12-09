
import express from 'express';
import cors from 'cors';
import { randomUUID } from 'node:crypto';
import { pathToFileURL } from 'node:url';

import {
  canWatch, checked, courseResponse, createCourse, findCourse,
  listCourses, listTranscripts, listVideos, playbackUrl
} from './catalog.js';

import { requireAuth } from './auth.js';
import { requireRole } from './roles.js';

export const app = express();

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

app.post(
  '/api/qa',
  requireAuth,
  allRoles,
  route(async (req, res) => {
    const { courseId, question } = req.body || {};

    const userId = req.user.id;

    if (
      typeof question !== 'string' ||
      !question.trim()
    ) {
      return res.status(400).json({
        message: '請輸入問題'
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

    const normalize = value =>
      String(value)
        .normalize('NFKC')
        .toLowerCase()
        .replace(/[^\p{L}\p{N}]/gu, '');

    const query = normalize(question);

    const aliases = Object.assign(Object.create(null), {
      '主鍵': [
        'primary key',
        'pk',
        '主索引鍵'
      ],
      '外鍵': [
        'foreign key',
        'fk',
        '外部索引鍵'
      ],
      '資料庫': ['database'],
      '資料表': ['table'],
      '欄位': ['column'],
      '資料列': ['row'],
      '交換器': ['switch', '交換機'],
      'MAC': [
        'mac address',
        '實體位址',
        '物理位址'
      ],
      'MAC Table': [
        'mac address table',
        'mac位址表',
        'mac表'
      ],
      '網卡': [
        '網路介面卡',
        'nic'
      ],
      '轉送': [
        '轉發',
        'forwarding'
      ],
      'ORDER BY': ['排序'],
      'WHERE': [
        '篩選條件',
        '過濾條件'
      ],
      'SELECT': [
        '選取資料',
        '選擇資料'
      ]
    });

    const pool = await listTranscripts(req, course.id);

    const overview =
      /^(這堂課|這門課|本課程)?(的)?(核心觀念|重點|摘要|概念|內容)(是什麼|有哪些|整理)?$/
        .test(query);

    const ranked = pool
      .map(s => {
        const concepts = [...new Set(s.keywords)];

        const hits = concepts.filter(k =>
          [k, ...(aliases[k] || [])]
            .some(v => {
              const n = normalize(v);

              return n.length >= 2 && (
                /^[a-z0-9]+$/i.test(v)
                  ? new RegExp(
                      '(?:^|[^a-z0-9])' +
                      v.toLowerCase() +
                      '(?:$|[^a-z0-9])',
                      'i'
                    ).test(
                      question.normalize('NFKC')
                    )
                  : query.includes(n)
              );
            })
        );

        const score = hits.reduce(
          (sum, k) =>
            sum + normalize(k).length + 4,
          0
        );

        return {
          ...s,
          score,
          hits
        };
      })
      .filter(s => s.score > 0)
      .sort(
        (a, b) =>
          b.score - a.score ||
          a.startSec - b.startSec
      );

    const best = overview
      ? pool.slice().sort(
          (a, b) => a.startSec - b.startSec
        )
      : ranked.slice(0, 2);

    const timestamp = sec =>
      Math.floor(sec / 60) +
      ':' +
      String(sec % 60).padStart(2, '0');

    const answer = best.length
      ? '依照課程逐字稿：' +
        best.map(s =>
          '【' +
          timestamp(s.startSec) +
          ' ' +
          s.title +
          '】' +
          s.text
        ).join(' ') +
        '（以上為課程片段引用。）'
      : '目前提供的課程逐字稿找不到足夠依據回答這個問題。請換個問法，或先查看課程影片。';

    const record = {
      id: randomUUID(),
      courseId,
      userId,
      question: question.trim(),
      answer,
      status: best.length
        ? 'answered'
        : 'no_match',
      citations: best.map(
        ({ id, videoId, title, startSec, text }) => ({
          segmentId: id,
          videoId,
          title,
          startSec,
          text
        })
      ),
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
    const count = async (table, role) => {
      let query = req.db.from(table).select('id', { count: 'exact', head: true });
      if (role) query = query.eq('role', role);
      const { count, error } = await query;
      return error ? null : count;
    };
    const [users, courses, questions, student, teacher, admin] = await Promise.all([
      count('profiles'), count('courses'), count('qa_history'),
      count('profiles', 'student'), count('profiles', 'teacher'), count('profiles', 'admin')
    ]);
    res.json({ users, courses, questions, roles: { student, teacher, admin }, dataSource: 'supabase' });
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
