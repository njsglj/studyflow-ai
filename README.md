# StudyFlow AI

智慧課程影片學習與問答平台。3.0 開發版使用 Supabase Auth、Postgres 和私密 Storage。

## 本機開發

建議使用 Node.js 22.12 以上，並使用獨立的開發或測試 Supabase 專案。測試專案須具備既有的表、RLS、影片路徑限制與 Storage 政策。

### 後端（`backend`）

設定環境變數：

- `SUPABASE_URL` 和 `SUPABASE_PUBLISHABLE_KEY`
- `CORS_ORIGIN=http://localhost:5173`
- `PORT` 選填，預設為 4000

執行 `npm install` 及 `npm run dev`。健康檢查路徑為 `/api/health`。

### 前端（`frontend`）

在 `frontend/.env.local` 設定 `VITE_SUPABASE_URL`、`VITE_SUPABASE_PUBLISHABLE_KEY` 及 `VITE_API_URL=http://localhost:4000/api`。前後端須連到同一個 Supabase 專案。

執行 `npm install` 及 `npm run dev`。執行 `npm run build` 可驗證前端建置，執行 `node --test catalog.test.js`（在 `backend`）可驗證 API。API 測試以模擬回應覆蓋 Supabase Auth、PostgREST 與 Storage 呼叫。

## 既有 Supabase 設定

- 課程與影片使用 `courses`、`videos`、`enrollments`、`transcripts`。後端帶登入者權杖查詢，讓 Postgres RLS 套用到各項讀寫。
- 教師可在「課程管理」開啟自己的課程並上傳 MP4（最大 50 MB）。物件位於私密 `course-videos` bucket，路徑為 `教師 UUID/課程 UUID/影片 UUID.mp4`。資料列使用 `videos.storage_path`，Storage 和資料表各自套用既有政策。
- 學生須有已發布課程的選修紀錄才能取得播放連結。後端額外確認影片屬於指定課程，並以同一個登入者權杖向 Storage 申請 15 分鐘的 signed URL。到期後可按「重新載入影片」。已簽發的網址在到期前仍可使用。
- 既有 `video_url` 為 HTTPS 的影片可在相同應用程式權限檢查後播放。這類網址的存取控制由原始網站負責。
- 問答依據資料庫中的逐字稿做關鍵字檢索。問答紀錄持久化與學習進度屬後續功能。若 `qa_history` 的現有權限禁止查詢，管理員介面會以「—」顯示該統計。

## 測試環境驗收

以實際教師、已修課與未修課學生帳號驗證私密影片流程。教師上傳後須確認物件與影片資料列對應，已修課學生須能取得並播放短效網址。未修課、課程未發布、跨課程影片 ID 或使用登出帳號時，播放請求須遭拒。Storage 政策可另外在測試專案以實際使用者權杖驗證。
