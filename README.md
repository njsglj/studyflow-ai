# StudyFlow AI
智慧課程影片學習與問答平台（MVP）

## 技術
- Frontend: React + Vite
- Backend: Node.js + Express
- Demo data: in-memory（重啟後重置）
- Future DB: MongoDB Atlas / Mongoose
- Future AI: Gemini API adapter

## 本版功能
- 三種角色示範登入（student / teacher / admin）
- 課程列表與課程影片頁
- 模擬逐字稿片段檢索與問答
- 回答附影片時間戳，可跳轉到指定秒數
- 教師新增課程、管理影片片段
- 管理員查看使用者與課程概況

> 目前登入為課堂展示用的示範模式，不可用於正式個資或正式帳號。資料存在後端記憶體，伺服器重啟會重置。

## 本機啟動
需要 Node.js 20 或更新版本。

### 1. 啟動後端
```bash
cd backend
npm install
npm run dev
```
後端預設 http://localhost:4000

### 2. 啟動前端（另一個終端）
```bash
cd frontend
npm install
npm run dev
```
前端預設 http://localhost:5173

## Demo 帳號
任意密碼即可登入：
- student@studyflow.demo
- teacher@studyflow.demo
- admin@studyflow.demo

## 部署說明
GitHub 用來保存原始碼；前端可部署至 Vercel。
Express API 需部署至可執行 Node.js 的主機（例如 Render）。GitHub Pages 本身不會執行 Express 後端，也不提供永久資料庫。

### Render 後端
- Root Directory: `backend`
- Build Command: `npm install`
- Start Command: `npm start`
- Health Check Path: `/api/health`
- 環境變數 `CORS_ORIGIN` 設定成 Vercel 網址

### Vercel 前端
- Root Directory: `frontend`
- Framework: Vite
- Build Command: `npm run build`
- Output Directory: `dist`
- Environment Variable: `VITE_API_URL` = Render API 網址 + `/api`

## 安全與上線前待辦
- 改用 MongoDB Atlas，建立 Mongoose models 與索引
- 使用 bcrypt 雜湊密碼、JWT 簽章與 refresh/session 管理
- 以後端 middleware 驗證角色與課程修課權限
- 設定 CORS 白名單、HTTPS、安全標頭、速率限制
- API keys 僅放後端環境變數，不可放進前端或 GitHub
- 影片使用已取得授權的素材；不可未經同意複製他人課程影片
- 加入資料備份、刪除政策、錯誤監控及自動化測試

## 參考設計
本專案參考 FocusFlow AI 系統手冊的角色分工、課程／修課／影片／片段／問答資料概念，以及回答引用 timestamp 的設計；本專案程式碼與介面為重新實作。
