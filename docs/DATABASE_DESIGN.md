# StudyFlow AI 資料庫設計（MongoDB）

本版以記憶體 seed data 示範資料流；正式版建議使用 MongoDB Atlas + Mongoose。

## 1. Collections

| Collection | 核心欄位 | 用途 |
|---|---|---|
| users | _id, name, email, passwordHash, role, status, createdAt | 帳號與角色 |
| courses | _id, title, description, teacherId, status, createdAt | 課程 |
| enrollments | _id, studentId, courseId, status, enrolledAt, revokedAt | 修課授權 |
| videos | _id, courseId, title, sourceType, sourceUrl, durationSec, processingStatus | 課程影片 |
| video_segments | _id, videoId, courseId, startSec, endSec, text, keywords, embedding | 逐字稿片段與檢索 |
| conversations | _id, studentId, courseId, title, createdAt | 問答對話 |
| messages | _id, conversationId, role, content, citations, status, createdAt | 對話訊息 |
| questions | _id, studentId, courseId, question, answer, status, citations, createdAt | 問題及回答紀錄 |
| usage_logs | _id, userId, courseId, action, createdAt | 使用統計與稽核 |

## 2. 關聯
```text
User (teacher) 1 ---- N Course
User (student) 1 ---- N Enrollment N ---- 1 Course
Course 1 ---- N Video
Video 1 ---- N VideoSegment
User (student) 1 ---- N Conversation
Conversation 1 ---- N Message
Course 1 ---- N Question
User 1 ---- N UsageLog
```

## 3. 權限規則
- Student 讀課程：course.status 必須為 published，且 enrollments 存在 status=active。
- Teacher 管理課程：course.teacherId 必須等於登入者 ID。
- Admin 可跨課程管理。
- 問答檢索必須以 courseId 限定 video_segments，不能跨課程取資料。

## 4. 建議索引
- users: `{ email: 1 }` unique
- courses: `{ teacherId: 1, status: 1 }`
- enrollments: `{ studentId: 1, courseId: 1 }` unique
- videos: `{ courseId: 1, processingStatus: 1 }`
- video_segments: `{ courseId: 1, videoId: 1, startSec: 1 }`
- conversations: `{ studentId: 1, courseId: 1, createdAt: -1 }`
- questions: `{ studentId: 1, courseId: 1, createdAt: -1 }`
- usage_logs: `{ userId: 1, createdAt: -1 }`

## 5. QA citation 結構
```json
{
  "segmentId": "segment_object_id",
  "videoId": "video_object_id",
  "title": "主鍵與外鍵",
  "startSec": 138,
  "endSec": 205,
  "text": "主鍵用來唯一識別資料表中的每一筆資料。"
}
```
引用必須來自本次實際檢索命中的片段。沒有足夠依據時，回傳 `no_match`，不可自行編造課程內容。
