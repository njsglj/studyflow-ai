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
- 教師可在「課程管理」貼上 YouTube 影片網址，儲存在 `videos.video_url`。課程內使用 YouTube 播放器，影片須允許嵌入。YouTube 本身的分享權限由影片擁有者設定。
- 學生須有已發布課程的選修紀錄才能取得播放連結。後端確認影片屬於指定課程。舊版私密 MP4 以同一個登入者權杖向 Storage 申請 15 分鐘的 signed URL。到期後可按「重新載入影片」。已簽發的網址在到期前仍可使用。
- 既有 `video_url` 為 HTTPS 的影片可在相同應用程式權限檢查後播放。這類網址的存取控制由原始網站負責。
- 問答使用課程逐字稿。使用者可查看自己最近 20 筆課程問答，並點選引用跳到影片時間。
- 開發或測試專案需套用 `supabase/migrations/20261209000100_qa_history.sql` 以開通問答歷史。資料庫須先有 `qa_history` 表及 `can_manage_course`、`get_user_role` 函式。尚未套用時，助教仍會顯示當次回答。

觀看進度使用 `supabase/migrations/20261209000200_learning_progress.sql`，需先具備既有的 `learning_progress` 表與 `(student_id, video_id)` 唯一約束。已選課學生在站內播放 YouTube 或 MP4 時會儲存最近播放位置，換裝置登入同一帳號後可接續。此位置包含拖曳後的位置，不代表完成率。

## 測試環境驗收

1. 在全新的獨立測試專案執行 `supabase/staging_bootstrap.sql`，再依檔名順序執行 `supabase/migrations` 的兩個 migration。已有資料表的專案沿用現有 schema。Bootstrap 包含 YouTube 測試所需資料表。私密 MP4 驗收另需準備既有的私密 Bucket 和政策。
2. 在 `frontend/.env.staging.local` 設定測試專案的 `VITE_SUPABASE_URL` 與 `VITE_SUPABASE_PUBLISHABLE_KEY`。由 `frontend` 執行 `npm run dev -- --mode staging --host 127.0.0.1`。教師建課、課程和影片、問答與續播、管理員總覽都使用登入者的 Supabase 連線。
3. 以測試帳號驗收教師建課與新增 YouTube、學生播放與個人問答、管理員總覽。正式版仍透過 `VITE_API_URL` 指向 Express API，此版的資料庫變更依正式發布流程安排。

兩個 migration 套用至測試專案後，可在 SQL Editor 執行 `supabase/verify_student_rls.sql`。腳本需要一門有影片的已發布課程、兩個已選課學生與一個未選課學生。它使用學生身分檢查問答與播放進度的讀寫限制，結束時會回復整個交易。

以實際教師、已修課與未修課學生帳號驗證私密影片流程。教師新增連結後須確認影片資料列與 YouTube 播放器對應，已修課學生須能播放 YouTube 影片與既有私密 MP4。未修課、課程未發布、跨課程影片 ID 或使用登出帳號時，播放請求須遭拒。Storage 政策可另外在測試專案以實際使用者權杖驗證。
