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

1. 在全新的獨立測試專案執行 `supabase/staging_bootstrap.sql`，再依檔名順序執行 `supabase/migrations` 內全部 migration（目前 11 個）。已有資料表的專案沿用現有 schema。Bootstrap 包含 YouTube 測試所需資料表。全新獨立 staging 另執行 `supabase/staging_storage.sql` 建立私密 Bucket 及政策；不要在正式環境執行。
2. 在 `frontend/.env.staging.local` 設定測試專案的 `VITE_SUPABASE_URL` 與 `VITE_SUPABASE_PUBLISHABLE_KEY`。由 `frontend` 執行 `npm run dev -- --mode staging --host 127.0.0.1`。教師建課、課程和影片、問答與續播、管理員總覽都使用登入者的 Supabase 連線。
3. 以測試帳號驗收教師建課與新增 YouTube、學生播放與個人問答、管理員總覽。正式版仍透過 `VITE_API_URL` 指向 Express API，此版的資料庫變更依正式發布流程安排。

所有 migration 與 staging Storage 套用後，先執行 `supabase/verify_staging_structure.sql` 的唯讀結構檢查，再於 SQL Editor 執行 `supabase/verify_student_rls.sql`。腳本需要一門有影片的已發布課程、兩個已選課學生與一個未選課學生。它使用學生身分檢查問答與播放進度的讀寫限制，結束時會回復整個交易。

以實際教師、已修課與未修課學生帳號驗證私密影片流程。教師新增連結後須確認影片資料列與 YouTube 播放器對應，已修課學生須能播放 YouTube 影片與既有私密 MP4。未修課、課程未發布、跨課程影片 ID 或使用登出帳號時，播放請求須遭拒。Storage 政策可另外在測試專案以實際使用者權杖驗證。


## 3.1 AI 助教與教師知識片段（開發分支）

- 基礎助教採中文斷詞、中英文術語同義詞及逐字稿正文相關度排序，不需要外部 AI API。這是文字檢索，不是向量 embeddings 檢索。
- 教師可在自己的課程影片頁新增有起訖秒數的知識片段。先在獨立測試 Supabase 專案依順序套用新增的課程管理、修課及逐字稿 migration；現有正式資料庫需要先審核 schema、資料與 RLS。逐字稿 RPC 僅允許該影片所屬課程的教師寫入。
- 選配生成式 AI 預設關閉。只有取得教材權利人授權、確認隱私告知及 API 預算後，才在 Render **後端**設定 STUDYFLOW_AI_ENABLED=true、OPENAI_API_KEY、STUDYFLOW_AI_MODEL、STUDYFLOW_AI_ALLOWED_COURSES（逗號分隔課程 UUID）。金鑰不可放入前端、GitHub 或聊天紀錄。
- 生成模式會傳送學生問題與選出的教材原文片段給外部 API，設定 store=false 不代表供應商完全不留存資料。請先確認服務資料處理條款與課程授權；不需此功能時保持關閉。
- 生成失敗或引用索引無效時退回文字檢索。每個後端程序限制每小時 30 次請求、最多兩個並行請求；重啟或擴充服務會重設／分散此限制，不能取代供應商端預算控制。
- 測試：在 backend 目錄執行 node --test courseAssistant.test.js catalog.test.js。前者使用模擬模型回應，不需 API 金鑰或真實 API 請求。向量搜尋與教師影片自動轉錄已有後續章節中的選配程式，真實 API / 瀏覽器驗收仍待完成。

## 3.1 自動化學習功能（開發分支）

- 智慧複習中心使用已授權課程的逐字稿，提供最多八個原文摘錄，以及最多五題四選一原文填空測驗。可切換單部影片；素材不足時不強行出題。分數僅保存在當前頁面，不是正式成績。
- 選擇「延續上題」時，後端僅查詢登入使用者於同一課程已儲存的前一題，並將其最多 500 字帶入本次檢索／選配生成模式。新問題仍以原文儲存。尚非完整持久化多輪聊天。
- 在 frontend 執行 node --test studyMaterials.test.js，在 backend 執行 node --test catalog.test.js。真實 Supabase、前端建置、瀏覽器與正式部署驗收仍需執行。
- 向量嵌入與影音轉錄已有選配串接程式，預設停用，真實使用前需確認模型、費用、部署資源與教材資料處理授權。


## 3.1 影片知識化與向量檢索（開發分支）

- 在獨立 staging 依順序套用新增 migration 20261210000400_transcript_embeddings.sql 與 20261210000500_subtitle_import.sql（須先套用前述課程、名單及逐字稿 migration）。pgvector 必須安裝於 extensions schema，版本須提供 vector_dims/vector_norm；若既有安裝在其他 schema，不要直接執行正式 migration。
- 教師可選擇自己課程的影片，匯入 UTF-8 SRT/VTT（500 KB 內）並核對切割後的片段再儲存。時間／長度切割並非語意分段；每次最多 100 個片段。相同影片、起訖與內容的既有片段會略過。字幕匯入不會自動產生關鍵字。
- 向量服務預設關閉。經教材授權、學生資料傳輸告知及費用確認後，才於 Render 後端設定 STUDYFLOW_EMBEDDING_ENABLED=true、STUDYFLOW_EMBEDDING_COURSES（課程 UUID 白名單）、OPENAI_API_KEY。使用 text-embedding-3-small、1536 維。教師每按一次更新索引最多處理 8 個待索引片段；更改原文的舊向量不參與搜尋。混合檢索初始門檻為餘弦相似度 0.55，待真實教材調校，失敗時退回文字檢索。每程序每小時最多 40 次 embedding 請求及兩個並行請求，並非跨程序計費上限。
- 私密 MP4 轉錄預設關閉。只在取得權利人及聲音涉及者的適當同意、確認資料處理條款和費用後，於後端設定 STUDYFLOW_STT_ENABLED=true、STUDYFLOW_STT_COURSES（課程 UUID 白名單）、OPENAI_API_KEY。僅授課教師可在明確確認後提交自己課程 Storage 的 MP4，不接受任意外部 URL；服務下載後檢查檔案大小，限制傳送至外部服務的檔案為 20 MB。使用 whisper-1 的片段時間碼，轉錄結果需人工核對後才匯入。不支援 YouTube 自動下載、長片自動切檔或背景工作。每程序最多每小時一個外部轉錄請求，逾時或失敗仍可能計費。
- 純前端 staging 模式維持文字檢索與字幕匯入；向量和語音 API 需要測試後端並以同一測試 Supabase 專案登入驗證。
- 測試命令：backend 執行 node --test videoKnowledge.test.js，frontend 執行 node --test subtitleImport.test.js。正式部署前須執行完整 Vite build、SQL 權限測試、真實教材語意評估及外部服務驗收；此分支不代表已完成部署。


## 3.1 教學短影片系統（開發分支）

- 教師先在課程管理上傳自己有權使用的私密 MP4，於短影片投稿選擇來源課程、影片、起訖時間（最多 60 秒）、分類及腳本。教材腳本採來源文字摘錄，並非大型模型生成。
- 本功能以播放區間引用完整來源 MP4，不另建影音檔、不剪裁轉檔、不使用額外 Storage 容量。直式播放器保留原比例；播放區間限制僅為介面控制，不是資料安全邊界。完整影片仍由原課程播放權限控管。
- 管理員審核 pending 草稿，可通過、退回及撤回發布，退回需填意見。教師可修改 draft/rejected 內容再送審；原審核歷史保存於 studyflow_short_clip_reviews。
- 學生只能看到已審核通過、課程已發布且自己已修課的短片。教師僅可管理目前自己授課的課程；管理員可審核全部。撤回短片不等於撤銷原課程觀看權限；已簽發來源播放網址在有效期間仍可能可用。
- 先在獨立 staging 套用 20261210000600_short_clips.sql（依賴既有 course roster migration）。新表不修改既有 short_videos / short_video_reviews 資料。清單每頁 50 筆，分類為本頁篩選。
- 測試：在 frontend 目錄執行 node --test shortClips.test.js。SQL 真實權限測試須驗證：未登入拒絕、學生不得投稿或審核、未修課/未發布/未審核不可見、跨教師不可修改、僅管理員可審核、退回理由與審核歷史保留、播放區間與來源影片一致。正式部署前須完成 Vite build、實際資料庫及瀏覽器驗收。


## 3.1 智慧通知與後台管理（開發分支）

- 先在獨立 staging 依序套用 20261210000700_support_admin.sql、20261210000800_notice_events.sql。依賴既有 profiles、courses、enrollments 與短影片 migration；新表不覆蓋舊 notifications/reports。
- 通知僅本人可查詢與標記已讀，未讀數每 60 秒與視窗重新聚焦時刷新。課程加入/移除、發布、短片審核、問題回覆與角色變更使用站內通知，非推播、電子郵件或 LINE。
- 問題回報每帳號每小時最多 5 次。管理員可更新待處理、處理中、已解決及回覆，處理歷史保存在獨立事件表。其他一般帳號不得讀取他人案件。
- 公告可選全體、學生、教師、管理員，每小時全站最多 5 次。公告向發布當下符合角色的帳號建立通知，不會自動補發給未來新帳號；大規模使用前需評估同步寫入效能。
- 管理員可依姓名、UUID、角色查詢帳號，只允許學生與教師互換；不能異動本人或現有管理員，不能建立新管理員，仍擁有課程的教師不可降級。每筆異動留下稽核紀錄。前端角色更新需重新登入；實際權限依資料庫角色與後端驗證。無帳號封鎖、刪除、密碼重設或稽核紀錄查詢 UI。
- frontend 執行 node --test adminSupport.test.js。部署前必須驗證真實 SQL 權限、SECURITY DEFINER 函式執行權、既有 profiles 欄位權限防止直接修改 role、角色切換與並行課程寫入、通知事件一致性、級聯刪除、案件與公告上限及完整前端建置。此分支尚未驗收或合併正式環境。


## 3.1 LINE 智慧助教（開發分支）

- 先在獨立 staging 套用 20261210000900_line_assistant.sql，依賴前述通知及課程 migrations。LINE 整合預設關閉，僅支援學生私人聊天室。
- 建立自己的 LINE 官方帳號及 Messaging API channel。經教材授權、資料傳輸告知與測試環境審核後，在 **後端** 設定 STUDYFLOW_LINE_ENABLED=true、LINE_CHANNEL_SECRET、LINE_CHANNEL_ACCESS_TOKEN、LINE_BOT_USER_ID（官方帳號 bot user ID，不是 Basic ID）、SUPABASE_URL、SUPABASE_SERVICE_ROLE_KEY、STUDYFLOW_SITE_URL（HTTPS）、STUDYFLOW_LINE_COURSES（逗號分隔已授權課程 UUID）。Service role key 有廣泛資料庫權限，只能存放於受信任後端，不可提交 GitHub、放前端或傳入聊天紀錄；先使用專用 staging 專案，不應直接以正式服務金鑰測試。
- LINE Developers Console 設定 webhook URL 為測試後端 /api/line/webhook，確認 Verify 成功，再啟用 Use webhook。簽章以未解析的 raw body 和 HMAC-SHA256 驗證，拒絕錯誤簽章及不同 bot destination。只處理五分鐘內的私人文字訊息與 unfollow，事件 ID 去重保留七天；處理失敗不會自動重送已領取事件，使用者需重新發出指令。尚非持久化工作佇列。
- LINE 傳送「綁定」取得 32 位隨機十六進位碼，五分鐘內登入本人網站學生帳號確認綁定。碼只存 SHA-256 雜湊且使用一次即失效；請勿轉傳或輸入他人驗證碼。網站或 LINE 的「解除綁定」、封鎖官方帳號（收到 unfollow 時）均撤銷連結，角色離開學生也會撤銷。解除綁定不會刪除 LINE 已存在的對話。
- 「課程」列出最多 20 門已發布、已修課且經白名單授權的課程；「問 1 問題」使用當前清單順序與同一文字檢索引擎，最多讀取 500 個課程片段，回覆原文與時間戳記及網站入口。不傳送 Storage signed URL，不寫入網站 QA 歷史，尚未串接 LINE 向量或生成式模式。課程順序變更前請重新查詢清單。「通知」回覆未讀數量，不傳送私人通知內文，沒有自動推播。
- 使用 LINE 問答會將問題與回覆留在 LINE 對話，請確認教材權利與平台隱私條款。LINE 服務額度、費用與 Render 冷啟動/回覆時限需要實測，尚未建立官方帳號、Webhook 驗證或真實對話。
- backend 執行 node --test lineAssistant.test.js；測試前不得使用正式 LINE token 或正式 Supabase service key。真實 SQL 驗收需覆蓋碼過期與一次性、競爭綁定、角色撤銷、未修課/未發布/未授權課程拒絕、私聊限制、去重、unfollow、解除綁定及錯誤簽章。

## 3.1 全站整合與發布驗收

- GitHub Actions 的 StudyFlow integration checks 在開發分支 push 時執行前後端全部 Node 測試及正式/staging Vite build；外部服務關閉，使用假環境值，不接觸正式資料庫。套件 lockfile 尚未建立，建置通過不等於可重現依賴版本。
- 僅在全新獨立 staging：先 bootstrap，再依時間戳執行 11 個 migration，然後 staging_storage.sql，最後 verify_staging_structure.sql。結構檢查 PASS 不等同實際 RLS 驗收；再使用 verify_student_rls.sql 與不同角色帳號實際驗收。不要將 bootstrap 或 staging_storage.sql 直接套用正式環境。
- 私密 MP4 需測試合法教師上傳、跨教師路徑拒絕、已修課與未修課學生、未發布課程及 signed URL 到期。依前述各章驗收修課、知識片段、通知、案件、短片、LINE 綁定及角色異動。AI 和 LINE 保持關閉直到確認費用、授權及後端設定。
- 在獨立 staging Vercel/Render 使用同一測試 Supabase；檢查手機與桌面、登入/註冊/重設密碼、播放與時間跳轉、問答及所有角色流程。只有完成實際權限、瀏覽器驗收、備份與回復計畫後才合併 main 與正式部署。
