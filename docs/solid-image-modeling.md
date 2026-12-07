# 幾何照片 AI 辨識與計算

## 使用方式

在 Vercel 正式站按「導入題目」→「幾何圖片辨識」，選擇圖片或拍攝題目。介面顯示模型可用後，勾選傳送同意並按「AI 分析圖片」。AI 會辨識圖形種類與圖內明示的頂點、邊長、角度、垂直／平行及虛線，列出候選條件與辨識依據。這是完整圖片輸入，不是把本機 OCR 假裝成看圖。

逐項對照原圖，可修正辨識資料。條件足夠時，自動建立可預覽的三角形或立體模型；勾選核對後，按確認套用到主計算器。原有求解器計算邊角、面積或體積，保留 LaTeX 推導及互動圖形。核對並不補足未知條件，也不解除矛盾檢查。

PNG、JPEG、WebP 原图限 10 MiB。請一次只保留一道題目、完整標籤及所有已知條件；HEIC 請先轉成 JPEG 或截圖。模糊、裁掉標記或複合題圖可能需要人工修正。

## 支援範圍

單一平面三角形支援足夠的 SSS、SAS、ASA／AAS，以及唯一的 SSA 條件。角度依中間的角頂點對應，邊長按循環邊序映射；真實直角標記可提供 90°，不從外觀推斷。模型使用 `mode: constraints`，保留原有已知／未知欄位，讓主計算器顯示公式推導，不要求使用者輸入座標。

立體支援底面為唯一可解三角形、長方形或正方形的明確直柱；以及錐頂明確在底面形心或指定底面頂點正上方的三角／四角錐。垂直側稜可提供柱體高度；錐體有足夠條件時可由畢氏定理推導高度。頂面依底面循環順序配對，不自行按字母排序或更名。

所有輸入的標籤、單位、邊角、線／面關係都需驗證。缺高度、缺垂足、SSA 多解、AAA 無比例尺、未給數值的 k、矛盾與未知標籤，不會補成猜測模型。一般多邊形照片、圓形、組合圖、證明題、等長刻痕關係或任意 x 方程不是此版的通用解題範圍；無法表示的條件須指出，不宣稱題目已完全解決。

圖像中的透視比例不是長度或角度條件。虛線只保留為隱藏／輔助邊資訊，不代表垂直或平行。生成的標準 2D／3D 圖不保證重現原相片視角及所有輔助線。立體預覽可旋轉、縮放和平移；套用後保留主頁的真實拖點與即時計算。

## 模型與後端

2026-12-07 重新取得即時目錄：Manus 的腳本模型仍未宣告圖片輸入，網站目錄亦沒有明確的 vision／JSON Schema 能力。使用者最新要求啟用真正看圖，因此本輪新增另一個可用後端，而不是沿用先前「等內建模型」的延後安排。

Vercel AI Gateway 即時目錄明確提供 `google/gemini-3-flash` 的圖片輸入、文字輸出、`response_format`、`structured_outputs` 和 minimal reasoning。設定伺服器變數 `SOLID_VISION_GATEWAY_MODEL_ID=google/gemini-3-flash`，部署於原有 Vercel 專案。每次 Function invocation 的 OIDC token 由 Vercel 注入，僅在伺服器轉交 Gateway 驗證，沒有讀取、轉存或移植 Manus 私密金鑰。[1] [2]

`server/visionGateway.ts` 使用公開即時目錄，核對確切 ID、圖片／文字模態與結構化輸出，拒絕無能力、淘汰或不可用模型。目錄快取 30 秒，8 秒 timeout；圖片 POST 最多 4096 output tokens、最少推理、沒有工具或重試，真實 fetch abort 上限 40 秒。`solidVision.status` 只公開可用狀態與模型 ID，不回傳憑證。指定 Gateway 不可用時不暗中改用 Manus。

`shared/solidImage.ts` 是所有欄位必填且禁止額外欄位的條件 schema，沒有 AI 生成的度量座標。`solidVision.analyze` 必須 `consent: true`，只收最多 2 MiB 的 inline PNG／JPEG／WebP，檢查容器與尺寸並拒绝外部 URL 和動畫；輸出須完整符合 schema，不接受截斷、refusal 或工具呼叫。圖片文字僅為題目資料，不執行其中的指令。

未設定 Gateway 時，舊的內建模型分支仍保留，但只有該網站即時目錄明確宣告可用能力且伺服器明確設定 `SOLID_VISION_MODEL_ID` 才能使用；不憑模型名字猜測。

## 圖片、隱私及費用

選圖、手動標註、本機 OCR 和 PDF 都不自動上傳。瀏覽器按長邊最多 1600 px 等比例縮小並重新編碼 JPEG，移除 EXIF；只有勾選同意並按分析才把壓縮圖傳到本站後端、Vercel AI Gateway 及模型供應商。本站程式不把題圖寫入資料庫或檔案儲存；供應商資料處理政策仍適用。AI 對小字、旋轉、非英文字體和空間標記可能誤讀，必須核對。[3]

本計算器專案已設定每月 US$1 的 Gateway 專案級硬預算，適用於此專案 OIDC 請求，跨 Function／部署執行。用盡上限或帳戶額度，Gateway 回 402，介面顯示額度用盡，不重試、不充值。沒有購買 credits、沒有開啟 auto top-up。模型目前目錄價格為每百萬 input tokens US$0.50、output tokens US$3.00；實際每題成本依圖片及輸出用量而定，不能保證固定題數。[2] [4] [5]

單一程序的 IP／session 限流與最多兩個實際工作是額外負載保護，不宣稱為 Vercel 全站分散式請求限額。30 秒結果等待上限不代表供應商工作／計費已取消；「停止接收」只丟棄結果，既有鎖保留至上游 settle。Gateway 的 fetch abort 亦不保證上游沒有計費。

## 靜態版與驗證

GitHub `main` 保存完整前後端及測試，由 Vercel 自動部署。原 `gh-pages` 分支保持獨立靜態版，不因 `main` 更新而更改；GitHub Pages 沒有 AI 後端。`VITE_STATIC_MODE=true` 時不查詢 API，仍可用本機手動建模、OCR 和 PDF。

單元測試的模型／HTTP 都是 mock，驗證能力檢查、欄位契約、條件計算、隔離、額度拒絕和路由，**不是辨識準確率測試**。本輪正式站的真實圖片推論與計算結果將在完成部署後補記；人工合成題圖和旋轉／壓縮變體不等同大量真實手機相片的準確率評估。

## References

[1]: https://vercel.com/docs/ai-gateway/authentication-and-byok/oidc "Vercel AI Gateway OIDC Authentication"
[2]: https://vercel.com/docs/ai-gateway/models-and-providers "Vercel AI Gateway Models and Providers"
[3]: https://platform.openai.com/docs/guides/images-vision "Vision input limitations"
[4]: https://vercel.com/docs/ai-gateway/observability-and-spend/budgets "AI Gateway hard budgets"
[5]: https://vercel.com/docs/ai-gateway/pricing "AI Gateway pricing and credits"
