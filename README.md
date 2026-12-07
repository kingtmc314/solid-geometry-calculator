# 平面及立體三角計算器 / Plane & Solid Trigonometry Calculator

供老師與學生使用的繁中／英文 React Web App。此儲存庫的 `main` 保存完整前端、Express/tRPC 後端、單元測試、固定依賴鎖定檔、教學文件及 Vercel 部署設定，並非只有編譯後的網頁。

Vercel 正式版：[開啟完整網站](https://solid-geometry-calculator-ruddy.vercel.app/)。GitHub Pages：[開啟原有靜態網站](https://kingtmc314.github.io/solid-geometry-calculator/)。`gh-pages` 保留獨立的編譯檔；更新 `main` 不會刪除或覆寫它。Vercel 已連接 `main`，推送會自動建置部署；詳見 [部署文件](docs/deployment.md)。

## 已完成的功能

2D 支援 3–6 點多邊形、三角求解、邊長、角度、周界及面積。四心、Euler line、九點圓心及比例性質會依目前座標計算；拖動頂點後，圖形、輸入與計算面板立即同步。公式頁保留 DSE M0 範圍，向量法是獨立選用延伸。

3D 支援柱體與錐體、體積、稜長、面積和自由選面。可旋轉、縮放、平移並拖動頂點；透明標籤與粗輔助線支援線面角、兩面角和三垂線定理，另有攤平圖及展開圖。

選用的向量模式從實際頂點叉積計算法向量，點積計算較小面角，並同步真實 3D 法向量箭頭、角弧及精確 2D 截面图。可自由選面、選補角和獨立開關輔助圖。**補角不會自動被宣稱為立體內二面角**；退化、非共面或非有限面資料會被拒絕。

七個雙語動畫推導支援播放、暫停、逐步、重播和速度選擇。題目匯入支援可編輯文字／JSON、本機 OCR、選頁 PDF，以及圖片手動條件標註與確定性柱／錐重建；缺少條件、SSA 歧義及未知 k 不會被補成虛構模型。

**真正 AI 看圖尚未啟用。** 選圖、拍照、預覽及手動建模目前可用。後端 API 已保留，但須有明確核准的相容模型與伺服器設定；沒有設定時 `solidVision.status` 回傳 `available: false`。本次 GitHub/Vercel 部署不代表啟用 AI，也不會搬運任何 Manus 私密金鑰。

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

目前 424 個單元測試通過，包括原有 417 個數學、題目匯入、圖片重建與向量測試，以及 Vercel 入口、原生 ESM bundle、匿名 tRPC、停用 AI、批次 URL 和 API/SPA 路由的回歸測試。正式 Vercel 網站已實測首頁、公式導航與刷新、45°/135° 向量例、真實 2D/3D 拖點、手機英文版、七個動畫及 OCR/PDF worker。

`tests/browser/` 保存實際拖點、動畫、向量、OCR／PDF 與部署刷新測試，附人工合成的 PDF 樣本；截圖輸出到忽略的 `artifacts/`。先啟動待測網站，再執行：

```bash
python3 -m pip install playwright
python3 -m playwright install chromium
TEST_BASE_URL=http://localhost:3000/ python3 tests/browser/vector_checks.py
TEST_BASE_URL=http://localhost:3000/ python3 tests/browser/interaction_checks.py
TEST_BASE_URL=http://localhost:3000/ python3 tests/browser/import_checks.py
# deployment_checks.py 要針對不帶 AI 憑證的 Vercel 公開建置執行
TEST_BASE_URL=https://your-project.vercel.app/ python3 tests/browser/deployment_checks.py
```

## 部署與安全

Vercel 的前端由 CDN 提供，`/api/*` 路由到 Express Function；`/formula` 等前端路由刷新仍回到 SPA。GitHub Pages 仍是純靜態版，沒有後端，手動圖片建模與本機匯入不受影響。

不要提交 `.env*`、`.project-config.json`、私密金鑰、`.manus*`、`.vite`、`.vercel` 或 runtime debug 檔案。只提交空值的 `.env.example`。登入／資料庫是可選 scaffold，沒有對外部署時可用的憑證便不要啟用。未來 AI 啟用須另做供應商與模型驗證、分散式限流、隱私及真實圖片準確度測試，不能把單一程序的記憶體限流當成 Vercel 全站限流。

## 文件

[向量法](docs/vector-method.md) · [題目匯入](docs/question-import.md) · [圖片條件建模](docs/solid-image-modeling.md) · [GitHub/Vercel 部署](docs/deployment.md)

## 授權

MIT © 2026
