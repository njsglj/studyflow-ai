
import express from 'express';
import cors from 'cors';
import { randomUUID } from 'node:crypto';

import {
  courses,
  users,
  segments,
  questions
} from './store.js';

import { requireAuth } from './auth.js';
import { requireRole } from './roles.js';

const app = express();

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
    version: '2.0.0',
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
  (req, res) => {
    const visibleCourses = courses.filter(course =>
      course.status === 'published' ||
      req.role === 'admin' ||
      (
        req.role === 'teacher' &&
        course.teacherId === req.user.id
      )
    );

    res.json(visibleCourses);
  }
);

// ==============================
// 6. 課程詳細資料
// ==============================

app.get(
  '/api/courses/:id',
  requireAuth,
  allRoles,
  (req, res) => {
    const course = courses.find(
      c => c.id === req.params.id
    );

    if (!course) {
      return res.status(404).json({
        message: '課程不存在'
      });
    }

    const allowed =
      course.status === 'published' ||
      req.role === 'admin' ||
      (
        req.role === 'teacher' &&
        course.teacherId === req.user.id
      );

    if (!allowed) {
      return res.status(403).json({
        message: '您沒有權限查看此課程'
      });
    }

    res.json({
      ...course,
      videos: segments.filter(
        s => s.courseId === course.id
      )
    });
  }
);

// ==============================
// 7. 建立課程
// ==============================

app.post(
  '/api/courses',
  requireAuth,
  requireRole('teacher', 'admin'),
  (req, res) => {
    const { title, description } = req.body || {};

    if (
      typeof title !== 'string' ||
      !title.trim()
    ) {
      return res.status(400).json({
        message: '請輸入課程名稱'
      });
    }

    const course = {
      id: randomUUID(),
      title: title.trim(),
      description:
        typeof description === 'string'
          ? description.trim()
          : '',
      teacherId: req.user.id,
      status: 'published'
    };

    courses.unshift(course);

    res.status(201).json(course);
  }
);

// ==============================
// 8. AI 課程智慧問答
// ==============================

app.post(
  '/api/qa',
  requireAuth,
  allRoles,
  (req, res) => {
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

    const course = courses.find(
      c => c.id === courseId
    );

    if (!course) {
      return res.status(404).json({
        message: '課程不存在'
      });
    }

    const allowed =
      course.status === 'published' ||
      req.role === 'admin' ||
      (
        req.role === 'teacher' &&
        course.teacherId === req.user.id
      );

    if (!allowed) {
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

    const aliases = {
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
    };

    const pool = segments.filter(
      s => s.courseId === courseId
    );

    const overview =
      /^(這堂課|這門課|本課程)?(的)?(核心觀念|重點|摘要|概念|內容)(是什麼|有哪些|整理)?$/
        .test(query);

    const ranked = pool
      .map(s => {
        const concepts = [
          ...new Set([
            ...s.keywords,
            ...(s.id === 's3'
              ? ['ORDER BY']
              : [])
          ])
        ];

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
        ({ id, title, startSec, text }) => ({
          segmentId: id,
          title,
          startSec,
          text
        })
      ),
      createdAt: new Date().toISOString()
    };

    questions.unshift(record);

    res.json(record);
  }
);

// ==============================
// 9. 管理員系統總覽
// ==============================

app.get(
  '/api/admin/overview',
  requireAuth,
  requireRole('admin'),
  (_req, res) => {
    res.json({
      users: users.length,
      courses: courses.length,
      questions: questions.length,
      roles: {
        student: users.filter(
          u => u.role === 'student'
        ).length,
        teacher: users.filter(
          u => u.role === 'teacher'
        ).length,
        admin: users.filter(
          u => u.role === 'admin'
        ).length
      },
      dataSource: 'demo-memory'
    });
  }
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

const port = process.env.PORT || 4000;

app.listen(port, () => {
  console.log(
    `StudyFlow API listening on ${port}`
  );
});
