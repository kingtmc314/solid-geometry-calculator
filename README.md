# 平面及立體三角計算器 / Plane & Solid Trigonometry Calculator

供老師與學生使用的繁中／英文 React Web App。此儲存庫的 `main` 保存完整前端、Express/tRPC 後端、單元測試、固定依賴鎖定檔、教學文件及 Vercel 部署設定，並非只有編譯後的網頁。

Vercel 正式版：[開啟完整網站](https://solid-geometry-calculator-ruddy.vercel.app/)。GitHub Pages：[開啟原有靜態網站](https://kingtmc314.github.io/solid-geometry-calculator/)。`gh-pages` 保留獨立的編譯檔；更新 `main` 不會刪除或覆寫它。Vercel 已連接 `main`，推送會自動建置部署；詳見 [部署文件](docs/deployment.md)。

## 已完成的功能

2D 支援 3–6 點多邊形、三角求解、邊長、角度、周界及面積。四心、Euler line、九點圓心及比例性質會依目前座標計算；拖動頂點後，圖形、輸入與計算面板立即同步。公式頁保留 DSE M0 範圍，向量法是獨立選用延伸。

3D 支援柱體與錐體、體積、稜長、面積和自由選面。可旋轉、縮放、平移並拖動頂點；透明標籤與粗輔助線支援線面角、兩面角和三垂線定理，另有攤平圖及展開圖。

選用的向量模式從實際頂點叉積計算法向量，點積計算較小面角，並同步真實 3D 法向量箭頭、角弧及精確 2D 截面图。可自由選面、選補角和獨立開關輔助圖。**補角不會自動被宣稱為立體內二面角**；退化、非共面或非有限面資料會被拒絕。

七個雙語動畫推導支援播放、暫停、逐步、重播和速度選擇。題目匯入支援可編輯文字／JSON、本機 OCR、選頁 PDF，以及圖片手動條件標註與確定性柱／錐重建；缺少條件、SSA 歧義及未知 k 不會被補成虛構模型。

**新增真正 AI 看圖後端**：透過 Vercel AI Gateway 的 `google/gemini-3-flash` 理解圖片上的頂點、邊長、角度、直角與平行標記，並輸出可核對的條件。不只是 OCR，也不依透視比例估算長度。支援單一三角形，以及明確條件的直柱和錐體；核對後由既有精確求解器自動計算，顯示 2D／3D 圖與 LaTeX 步驟。啟用狀態以 `solidVision.status` 為準。

正式站使用 Vercel 每次 Function 請求注入的 OIDC 驗證，不搬移 Manus 金鑰。專案 AI Gateway 硬上限為每月 US$1；用盡上限或服務額度便停止，不自動充值。只有選圖、同意並按「AI 分析圖片」才傳送圖片；本機手動／OCR／PDF 路徑仍保留。詳見 [圖片辨識文件](docs/solid-image-modeling.md)。

## 技術與目錄

React 19、TypeScript 5.9、Vite 7、Tailwind 4、Wouter、Three.js、KaTeX、jsPDF、PDF.js、Tesseract.js；後端為 Express + tRPC + Superjson，測試使用 Vitest。

- `client/src/`：互動介面、數學與重建計算、Three.js 圖形及前端測試。
- `server/`、`shared/`、`drizzle/`：完整後端、型別契約、可選登入／資料庫 scaffold 及後端測試。
- `server/vercelApi.ts`、`api/index.mjs`：Express 原始碼及原生 ESM Function 入口，沿用同一份 tRPC router，不監聽埠。
- `scripts/build-public.mjs`：可重現的公開建置；移除 managed debug runtime，不把前端金鑰注入網頁，並編譯完整 API bundle。
- `vercel.json`：Vite 前端、API Function、公式頁重新整理 fallback 及回應安全標頭。
- `docs/`：功能說明、數學約定、限制與部署指引。

## 本機開發及測試

使用 Node.js 22 LTS 與套件檔指定的 pnpm 10。不需要提供資料庫或 AI 金鑰就能使用計算器、動畫、OCR、PDF 及手動圖片建模。

```bash
pnpm install --frozen-lockfile
pnpm dev
pnpm check
pnpm test
```

```bash
# 原有獨立 Express 正式版：dist/public + dist/index.js
pnpm build
pnpm start

# Vercel：根路徑前端 + 編譯 API bundle，由原生 ESM Function 載入
pnpm build:vercel
node scripts/check-vercel-bundle.mjs

# GitHub Pages：/solid-geometry-calculator/，本機功能、無 API 請求
pnpm build:pages
```

單元測試涵蓋數學、題目匯入、圖片重建、向量、Vercel 入口及無設定時的停用狀態；新增 Gateway 憑證隔離、圖片能力、嚴格輸出、逾時和預算拒絕測試。Mock 測試不代表真實看圖準確率。原有正式站首頁、公式刷新、45°/135° 向量、真實拖點、手機英文版、動畫及 OCR/PDF 已驗證；本輪真正圖片推論另列於圖片文件。

`tests/browser/` 保存實際拖點、動畫、向量、OCR／PDF 與部署刷新測試，附人工合成的 PDF 樣本；截圖輸出到忽略的 `artifacts/`。先啟動待測網站，再執行：

```bash
python3 -m pip install playwright
python3 -m playwright install chromium
TEST_BASE_URL=http://localhost:3000/ python3 tests/browser/vector_checks.py
TEST_BASE_URL=http://localhost:3000/ python3 tests/browser/interaction_checks.py
TEST_BASE_URL=http://localhost:3000/ python3 tests/browser/import_checks.py
# deployment_checks.py 要針對不帶 AI 憑證的 Vercel 公開建置執行
TEST_BASE_URL=https://your-project.vercel.app/ python3 tests/browser/deployment_checks.py
# 正式站已啟用本文件選定的 Gateway 模型時
TEST_EXPECT_VISION=ready TEST_BASE_URL=https://your-project.vercel.app/ python3 tests/browser/deployment_checks.py
```

## 部署與安全

Vercel 的前端由 CDN 提供，`/api/*` 路由到 Express Function；`/formula` 等前端路由刷新仍回到 SPA。GitHub Pages 仍是純靜態版，沒有後端，手動圖片建模與本機匯入不受影響。

不要提交 `.env*`、`.project-config.json`、私密金鑰、`.manus*`、`.vite`、`.vercel` 或 runtime debug 檔案。登入／資料庫是可選 scaffold。AI 的單一程序 IP／並發限制不是 Vercel 全站限流；費用控制另由 Gateway 專案級硬預算跨部署執行。模型目錄逐次快取查核圖片輸入及結構化输出能力；指定 Gateway 失敗不會暗中換成 Manus 模型。沒有 Gateway 設定、OIDC 或供應商額度時不能宣稱 AI 可用。

## 文件

[向量法](docs/vector-method.md) · [題目匯入](docs/question-import.md) · [圖片條件建模](docs/solid-image-modeling.md) · [GitHub/Vercel 部署](docs/deployment.md)

## 授權

MIT © 2026
