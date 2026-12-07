# GitHub 與 Vercel 部署

`main` 保存完整 React/TypeScript 前端、Express/tRPC 後端、測試、文件、鎖定依賴及部署設定。`gh-pages` 是現有 GitHub Pages 的編譯檔分支；兩者各自保留，不以原始碼取代 Pages 網頁。

## Vercel 設定

從 GitHub 匯入 `kingtmc314/solid-geometry-calculator`，Production Branch 設為 `main`，Root Directory 保持儲存庫根目錄。根目錄 `vercel.json` 已設定 Vite preset、`pnpm install --frozen-lockfile`、`pnpm build:vercel` 及 `dist/public`。使用 Node.js 22 LTS；不需額外前端 API 金鑰。

前端由 Vercel CDN 提供。`server/vercelApi.ts` 在建置時先經 esbuild 將所有本機相依與 tsconfig 別名編譯為 `dist/vercel-api.js`；`api/index.mjs` 以原生 ESM 載入它，由 Vercel 作為單一 Function 執行。不要只轉譯 TypeScript，否則無副檔名 ESM 匯入會在 Node 啟動時產生 `ERR_MODULE_NOT_FOUND`。Function 不啟動獨立 listener、不載入 Vite dev server、不提供靜態網頁。`/api/*` 在 SPA fallback 之前重寫到此入口。`/formula` 等深層網址可直接開啟及重新整理。API 未知路由回 JSON 404，不會假裝成功返回 HTML。

`GET /api/health` 用於部署健康檢查。`GET /api/trpc/solidVision.status` 在沒有 AI 設定時正常回覆 `available: false, reason: "not-configured"`；這不是部署故障。匿名計算、本機 OCR／PDF、動畫和手動圖片重建不需要登入或資料庫。

本次新增部署設定**不會啟用 AI**。不把目前 managed 服務的金鑰複製到 Vercel。未來若另行核准啟用，要有相容模型、供應商支援與憑證，並完成實際推論、準確度、隱私和分散式限流測試。原後端的程序內限流不能當作無伺服器多實例的全站限流。

## GitHub Pages

```bash
pnpm install --frozen-lockfile
pnpm build:pages
```

輸出在 `dist/public`，使用 `/solid-geometry-calculator/` base，生成 `404.html` 與 `.nojekyll`，且不含 `__manus__` debug runtime。只把此編譯目錄部署至 `gh-pages`，不要把 `.git`、私密環境設定或來源工作目錄整包複製到 Pages。既有 Pages 網址：<https://kingtmc314.github.io/solid-geometry-calculator/>。

## 完成前的驗證

```bash
pnpm check
pnpm test
pnpm build
pnpm build:vercel
node scripts/check-vercel-bundle.mjs
pnpm build:pages
```

公開 Vercel 網站需實測首頁、公式導航及直接刷新、向量 45°／135°、3D 及 2D 真實拖点同步、390px 手機版、OCR／PDF worker，以及 API 健康與圖片 AI 停用狀態。不得以本機 build 成功取代公開部署成功。

## 部署狀態

Vercel 實際專案及 production 網址將在帳戶授權、部署成功與公開驗證後記錄；目前請勿把此文件的設定視為已成功部署的證明。GitHub Pages 原有站點保留。

## 依據

[Vercel Vite 部署與 SPA 深層路由](https://vercel.com/docs/frameworks/frontend/vite)、[Express default export 與限制](https://vercel.com/docs/frameworks/backend/express)、[Vercel 官方社群 Express + Vite api/index 模式](https://community.vercel.com/t/express-101-everything-about-deploying-your-express-app-on-vercel/4870)、[Vercel 重寫路由](https://vercel.com/docs/routing/rewrites)。文件查核：2026-12-07。
