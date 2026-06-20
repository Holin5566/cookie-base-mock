# cookie-base-mock

Declarative route mock 引擎：以「**API URL + request body pattern + cookie selection**」決定要回哪份 response。

兩個關鍵設計：

- **引擎 app-agnostic**：不寫死任何專案差異，可直接複製到任何 Next.js 專案使用。
- **fixture 屬於各 app**：由 app 端透過 `setMockRoutes()` 注入，引擎本身不帶任何 fixture 資料。

---

# ⚠️ Warning

- **只在 dev 開 `NEXT_PUBLIC_ENABLE_MOCKS=true`；prod 一定不要設這個 flag。**
- flag 沒開時，mock 引擎與所有 fixture 資料都**不會進 prod bundle**，靠的是兩層 build-time picker（見 [How it works](#how-it-works)）以 `DefinePlugin` inline + dead code elimination（DCE）摘除未走到的分支。換句話說：prod build 既不帶 mock 引擎、也不帶任何 fixture，runtime 一律 pass-through 真實 API。
- **雙重保護**：`index.ts` 同時檢查 `NEXT_PUBLIC_ENV !== 'PRD'`，即使 `ENABLE_MOCKS=true` 不小心帶進 PRD build，引擎也不會啟動。
- 這個「不外洩」的保證**完全建立在 build 時 `process.env['NEXT_PUBLIC_ENABLE_MOCKS']` 會被 inline 成字面值**、讓三元式 / `if` 折成死碼之上。維護 picker（`index.ts`、`fixtures/index.ts`）時：
  - 不要把判斷條件換成 runtime 變數（例如先存進一個 `const enabled = ...` 再判斷），否則 DCE 失效、真 fixture 會被打包進 prod。
  - 改完務必跑一次 prod build 驗證（詳見 [DCE 驗證](#dce-驗證)）。
- `DevMockPanel` 與 mock 相關文字皆為 **dev-only**，刻意 hardcoded，不走 i18n。
- SSR 端從 request cookie 讀 mock selection，所以**新增 / 移除 mock 後必須 reload** 才會套用。

---

# Quick Start

## 1. 安裝

將此目錄複製到你的專案，例如 `src/mocks/`，並在 `tsconfig.json` 加上 path alias：

```json
{
  "paths": {
    "@/mocks": ["src/mocks/index.ts"]
  }
}
```

## 2. 啟用

```bash
NEXT_PUBLIC_ENABLE_MOCKS=true npm run dev
```

或在 `.env.local` 加上（記得別 commit 進會被 prod 讀到的設定）：

```
NEXT_PUBLIC_ENABLE_MOCKS=true
```

## 3. 用 DevMockPanel 切 mock

啟用後，app 右下角會出現 `DevMockPanel`，列出的 URL / fixture 就是注入的 routes。

| 欄位      | 用途                                                                                            |
| --------- | ----------------------------------------------------------------------------------------------- |
| URL       | 要 mock 的 API URL                                                                              |
| Body      | `(Any request)` 或特定 request pattern                                                          |
| Mock data | `Auto match` 或指定 fixture id                                                                  |
| Behavior  | `normal` / `slow` / `httpError` / `apiError`（各 behavior 可選參數詳見下表）                   |

| 按鈕    | 動作                                                             |
| ------- | ---------------------------------------------------------------- |
| Add     | 寫入 `mock-variants` cookie                                      |
| Copy    | 複製目前 fixture 的 JSON response（或 selection 設定）至剪貼簿   |
| Remove  | 移除單一 mock selection                                          |
| Reset   | 清空 mock selections                                             |
| Reload  | 重新整理，讓 SSR 讀到新的 cookie                                 |

> SSR API 從 request cookie 讀 mock selection，所以新增或移除 mock 後需要 **reload** 才會套用。

### Behavior

| behavior    | 行為                                                           | 可選參數                                                                                   |
| ----------- | -------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| `normal`    | 回傳 fixture response（HTTP 200）                              | —                                                                                          |
| `slow`      | 延遲後回傳 fixture。預設 **1~3 秒隨機**（模擬網路抖動）        | `delayMs`：自訂固定毫秒數，上限 10 秒（避免 SSR 卡死）                                    |
| `httpError` | throw `MockHttpError(status)`，模擬 HTTP 層錯誤                | `status`：自訂 HTTP status，未填則 **500**。任意 code 皆可（401 / 403 / 429 / 503 / 504…） |
| `apiError`  | 回傳 HTTP 200，但帶 `errorCode !== 0`，模擬業務邏輯錯誤        | `errorCode`：自訂錯誤碼，未填則 **-1**；`message`：自訂錯誤訊息                           |

**`httpError` vs `apiError` 差異**：
- `httpError`：HTTP client 層 throw，走你的 HTTP 錯誤處理邏輯（401 / 403 / 5xx 等）。
- `apiError`：HTTP 200 正常回傳，但 response 帶 `errorCode !== 0`，走業務邏輯錯誤路徑。

## 4. 新增 fixture

在 `fixtures/<feature>.ts` 用 `defineMock`：

```ts
import { defineMock } from '@/mocks'

export const userMocks = [
  defineMock<{ userId: string }, { id: string; name: string }>({
    id: 'user: not found',
    url: 'api/user',
    request: { userId: '999' },
    response: { id: '999', name: 'Unknown' },
  }),
  defineMock<void, { id: string; name: string }>({
    id: 'user: default',
    url: 'api/user',
    response: { id: '1', name: 'Liam' },
  }),
]
```

然後：

1. `fixtures/<feature>.ts` export mock 陣列
2. 在 `fixtures/real.ts` import 並 spread 進總陣列

`id` 必須在「同一個 URL」底下唯一，重複會在 `setMockRoutes()` 時 throw。

## 5. 注入 routes

在 app 進入點（`_app.tsx` 或 `layout.tsx`）**module top-level** 注入，確保 SSR 與 client 都能在第一個 API 呼叫前拿到 routes：

```ts
import { myAppMocks } from '@/fixtures'
import { setMockRoutes } from '@/mocks'

setMockRoutes(myAppMocks)
```

> flag 沒開時 `myAppMocks` 是 `[]`、`setMockRoutes` 是 no-op，prod 不需要再包 `if`。

## 6. 整合 HTTP client

在你的 fetcher 中呼叫 `resolveMockResponse`，命中就短路，沒命中就繼續走真實 API：

```ts
import { resolveMockResponse } from '@/mocks'

// Axios interceptor 範例
axios.interceptors.request.use(async (config) => {
  const outcome = await resolveMockResponse({ url: config.url!, body: config.data })
  if (outcome) {
    // 命中 mock，直接短路
    config.adapter = async () => ({
      data: outcome.data,
      status: 200,
      statusText: 'OK',
      headers: {},
      config,
    })
  }
  return config
})
```

## （進階）在測試中直接建 cookie

```ts
import { MOCK_COOKIE_NAME, mockSelectionKey, stringifyMockCookie } from '@/mocks'

document.cookie = `${MOCK_COOKIE_NAME}=${encodeURIComponent(
  stringifyMockCookie({
    [mockSelectionKey('api/user')]: { behavior: 'slow' },
  })
)}; path=/`
```

---

# How it works

## 啟用 / 停用：兩層 build-time picker

real / noop 的切換放在 **export 層**，不靠 webpack alias、也不在呼叫端做 runtime `if`。兩層各有一個 picker，條件都是同一個 `NEXT_PUBLIC_ENABLE_MOCKS`：

| 層      | 檔案               | flag 開（real）                                                                             | flag 關（noop）                                                                                       |
| ------- | ------------------ | ------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| 引擎    | `index.ts`         | `mock-real`：真正的 `DevMockPanel` / `defineMock` / `setMockRoutes` / `resolveMockResponse` | `mock-noop`：同名 stub（panel 回 `null`、`setMockRoutes` no-op、`resolveMockResponse` 一律回 `null`） |
| fixture | `fixtures/index.ts`| `real.ts`：完整 fixture 陣列                                                                | `noop.ts`：`[]`                                                                                       |

picker 寫成 `process.env['NEXT_PUBLIC_ENABLE_MOCKS'] === 'true' && process.env['NEXT_PUBLIC_ENV'] !== 'PRD' ? require('./real') : require('./noop')`。`DefinePlugin` 在 build 時把這個環境變數 inline 成字面值，prod 折成死碼後，**未走到的那支 `require` 連同其相依（引擎程式碼、fixture 資料）會被 DCE 整段移除**。

## DCE 驗證

prod build 後，手動確認 canary 字串不存在於 bundle：

- **引擎層 canary**：`mock-real.ts` 匯出 `mockEngineBundleCanary = 'MOCK_ENGINE_BUNDLE_CANARY'`
- **fixture 層 canary**：`fixtures/real.ts` 匯出 `fixtureBundleCanary = 'FIXTURE_BUNDLE_CANARY'`

```bash
# 確認 bundle 裡不含這兩個字串
grep -r "MOCK_ENGINE_BUNDLE_CANARY" .next/
grep -r "FIXTURE_BUNDLE_CANARY" .next/
```

## 解析流程（Resolver 規則）

1. **URL suffix match**：`api/user` 可命中 `api/user/profile`
2. **Request shallow partial match**：`request` 每個 key 都要 strict equal
3. **Cookie selection match**：先找 body-specific，再 fallback 到 `url::*`
4. **Forced fixture**：有 `fixture` 時，在同 URL routes 裡找該 id
5. **Most-specific-wins**：`request` keys 越多越優先
6. **沒命中**：pass-through，走真實 API

## Cookie schema

系統只透過 `mock-variants` cookie 控制：

```json
{
  "api/user::*": { "behavior": "slow", "delayMs": 2000 },
  "api/user::userId=\"1\"": { "behavior": "httpError", "status": 401 },
  "api/user::userId=\"2\"": { "behavior": "apiError", "errorCode": 1001, "message": "User suspended" }
}
```

Key 格式為 `url::body`：

- `url::*`：該 URL 任意 body 都可命中
- `url::userId="1"`：只命中特定 body pattern（body-specific 優先於 `url::*`）
- value 內 `fixture` 可指定同 URL 底下任一 fixture id
- `delayMs` 只在 `slow` 生效；`status` 只在 `httpError` 生效，省略則 500；`errorCode` / `message` 只在 `apiError` 生效

## 檔案結構

```txt
cookie-base-mock/
├── utils/
│   ├── cookie.ts                  # mock-variants cookie 的 parse / stringify
│   ├── keys.ts                    # selection key 格式（url::body）
│   ├── match.ts                   # URL match / body match / specificity
│   ├── validate.ts                # duplicate id 檢查
│   └── index.ts
├── component/
│   ├── DevMockFab.tsx             # 右下角浮動按鈕（狀態指示、拖曳吸附）
│   ├── DevMockPanel.tsx           # 主 controller
│   ├── DevMockPanelExpanded.tsx   # 展開後的 UI（Add / Applied 兩區）
│   ├── MockSelect.tsx             # custom dropdown
│   ├── useCornerSnapDrag.ts       # 拖曳 + 吸附角落
│   └── useMockSelectionsCookie.ts # cookie 讀寫 + dirty state
├── define.ts                      # defineMock() 泛型包裝
├── index.ts                       # 引擎 picker：real / noop
├── mock-real.ts                   # 真實引擎 re-export（含 MOCK_ENGINE_BUNDLE_CANARY）
├── mock-noop.ts                   # 同名 stub（prod 走這支）
├── registry.ts                    # setMockRoutes / getMockRoutes / getMockUrls
├── resolver.ts                    # resolveMock / executeMock / resolveMockResponse
└── types.ts

fixtures/                          # 你的專案 fixture（不包含在此引擎內）
├── <feature>.ts                   # defineMock，export xxxMocks
├── real.ts                        # spread 全部 fixture（含 FIXTURE_BUNDLE_CANARY）
├── noop.ts                        # export myAppMocks = []
└── index.ts                       # fixture picker：real / noop
```

> DevMockPanel 是 dev-only tool，文字維持 hardcoded，不走 i18n。
