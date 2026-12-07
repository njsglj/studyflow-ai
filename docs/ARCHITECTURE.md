# StudyFlow AI 系統架構

## 1. 架構分層
```text
Browser (React + Vite)
        |
        | HTTPS / REST JSON
        v
Express API
  ├─ Auth / Role middleware（正式版）
  ├─ Course service
  ├─ Enrollment & access service
  ├─ Video / Transcript service
  └─ QA service
        |
        ├─ MongoDB Atlas（正式資料）
        └─ AI Provider Adapter
             ├─ DemoTranscriptProvider（目前）
             └─ GeminiProvider（後續）
```

## 2. 角色與權限
- Student：只能讀取已發布且具有效修課資格的課程、影片片段與自己的對話。
- Teacher：建立及管理自己的課程、影片與逐字稿片段；查看自己課程的學習問題。
- Admin：管理使用者、課程與全站統計。
- 權限必須由後端 API 驗證；前端隱藏按鈕不等於安全授權。

## 3. 主要流程
1. 使用者登入並取得身分。
2. 學生選擇已授權課程。
3. 開啟課程影片，讀取逐字稿片段。
4. 提問送至 QA API。
5. QA service 只檢索該課程片段，依文字匹配排序。
6. 回傳回答狀態、引用片段及 timestamp。
7. 使用者點擊引用，跳回影片對應秒數。

## 4. AI 替換策略
QA service 不直接綁定特定 AI 廠商，改由 provider adapter：
- DemoTranscriptProvider：使用本機 seed 逐字稿及關鍵字檢索。
- GeminiProvider（未實作）：未來負責 embedding 或答案生成。
切換 provider 時不應改動課程、修課、問答 API 契約。

## 5. 部署邊界
- GitHub：原始碼與版本管理。
- 靜態前端：部署至 Vercel。
- Express API：部署至 Render 等 Node.js 主機。
- MongoDB Atlas：正式資料持久化。
GitHub Pages 不會執行 Express，也不提供後端資料庫。
