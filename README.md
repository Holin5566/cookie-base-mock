# Next.js Runtime API Mock & Testing Boundary Harness

用同一套 fixture 比對與回應行為支援 Next.js 開發和 HTTP 邊界測試。開發時可在 DevMockPanel 切換正常、慢速或錯誤情境，未命中則交回 HTTP client。測試時，每個 test 明確宣告允許的請求與回應，漏宣告立即失敗。

## 架構與雙邊界

| 路徑 | 選擇來源 | 命中 | 未命中 |
| --- | --- | --- | --- |
| Next.js 開發 | App 註冊 routes，DevMockPanel 寫入 `mock-variants` cookie | Runtime resolver 回傳 fixture 或模擬錯誤 | 回傳 `null`，由 HTTP client 呼叫真實 API |
| HTTP 測試 | 每個 test 建立 guard，透過 `createMockScenario().reply()` 明確宣告 | 使用同一個 behavior executor | 立即 reject 並記錄違規。即使應用程式捕捉錯誤，測試結束時仍可斷言失敗 |
| 正式建置 | 引擎與 fixture 入口走 noop | 無 mock 回應，GUI 回傳 `null` | HTTP client 正常處理請求 |

```text
App HTTP client
  ├─ 開發 → resolveMockResponse → cookie + registry → resolveMock → executeMock
  │                            └─ miss → 真實 HTTP
  ├─ 測試 → guard.intercept → 本 test 的 mockApi → executeMock
  │                        └─ miss → UnmockedRequestError
  └─ 正式 → mock-noop → 真實 HTTP

Next.js build → verify-prod-build.mjs → 通過才部署
```

## 開發環境整合

本 repo 以 TypeScript 原始碼整合。將 runtime 原始碼、`component/` 和 `utils/` 放進 Next.js 專案的 `mocks/`。`testing/` 只在測試中匯入。保留原有的 React、SCSS Modules 與 TypeScript 路徑配置，再安裝 `classnames` 與 `sass`。本 repo 的測試需要 Node.js 20 以上。Next.js 專案請遵循自身版本的 Node.js 最低要求。 [Next.js Sass 文件](https://nextjs.org/docs/app/guides/sass)

```bash
npm install classnames
npm install -D sass
```

在應用程式的 `.env.development.local` 加上 `NEXT_PUBLIC_ENABLE_MOCKS=true`，再以 `next dev` 啟動。若環境使用 `NEXT_PUBLIC_ENV=PRD`，即使開啟旗標也會停用。

### 1. 建立 fixture 與建置期入口

以下路徑假設 `@/` 指向應用程式原始碼。fixture 使用合成資料。將固定標記放在實際回應 payload 中，讓掃描器在資料被誤打包時有字串可找。

```ts
// fixtures/real.ts
import type { TMockRoute } from '@/mocks'

export const itemFixtures: TMockRoute[] = [
  {
    id: 'empty',
    url: '/api/items',
    response: { items: [], mockMarker: 'FIXTURE_BUNDLE_CANARY' },
  },
  {
    id: 'owned',
    url: '/api/items',
    request: { owned: true },
    response: { items: [{ id: 'sample' }], mockMarker: 'FIXTURE_BUNDLE_CANARY' },
  },
]
```

```ts
// fixtures/index.ts
import type { TMockRoute } from '@/mocks'

export const itemFixtures: TMockRoute[] =
  process.env.NODE_ENV !== 'production' &&
  process.env.NEXT_PUBLIC_ENABLE_MOCKS === 'true' &&
  process.env.NEXT_PUBLIC_ENV !== 'PRD'
    ? require('./real').itemFixtures
    : []
```

透過 fixture 入口註冊 routes。有瀏覽器與 SSR 兩條執行路徑時，兩端都各自初始化。SSR 的 HTTP client 要在第一次解析請求之前完成註冊。

```tsx
// app/MockTools.tsx
'use client'

import { DevMockPanel, setMockRoutes } from '@/mocks'
import { itemFixtures } from '@/fixtures'

setMockRoutes(itemFixtures)

export function MockTools() {
  return <DevMockPanel />
}
```

將 `<MockTools />` 放在 layout；若 client fetcher 在其他獨立入口使用，也要在請求前載入相同的註冊模組。DevMockPanel 支援選擇 fixture、調整行為和編輯 JSON。SSR 需要將原始請求的 Cookie header 傳給 resolver，變更 cookie 後重新整理才能重跑 SSR。

### 2. 把 resolver 接到 HTTP client

在送出真實 HTTP 前呼叫 resolver。下面的 `makeApiClient` 回傳統一結果，測試可注入同樣簽名的 transport。若正式 HTTP client 已有自己的 HTTP 與業務錯誤處理，保留該處理方式並將 mock 結果轉成相同形狀。

```ts
// lib/api-client.ts
import { resolveMockResponse, type IMockOutcome, type IMockRequest } from '@/mocks'

type Transport = (request: IMockRequest) => Promise<IMockOutcome>

export function makeApiClient(
  realTransport: Transport,
  cookieHeader?: string,
  transport: Transport = async request =>
    (await resolveMockResponse(request, cookieHeader)) ?? realTransport(request),
) {
  return {
    listOwnedItems: () => transport({
      url: '/api/items',
      method: 'POST',
      body: { owned: true },
    }),
  }
}
```

Runtime URL 忽略開頭斜線，接受完全相同的字串或下層路徑。例如 `/api/items/search` 命中 `/api/items`，`/api/items-extra` 不命中。Runtime 不依 method 比對。Body 支援物件或 JSON 字串，使用淺層、strict-equality 的部分比對。Cookie selection 先選完整 body key，其次是 fixture body pattern，最後是同 URL 的 `::*`。同優先級下，欄位較多的 fixture 優先，平手依註冊順序。明確指定的 fixture ID 只會在該 route URL 下查找。同 URL 的 fixture ID 必須唯一。

### 3. 四種回應行為

| 行為 | 回應 |
| --- | --- |
| `normal` | 回傳 `{ data }` |
| `slow` | 延遲後回傳 `{ data }`。未指定時隨機延遲 1–3 秒，指定延遲上限 10 秒 |
| `httpError` | reject `MockHttpError`，可讀取 `error.response.status`，預設 500 |
| `apiError` | 正常 resolve `{ data, errorCode, message }`，預設業務碼 -1、訊息空字串 |

## Testing Boundary Harness

在 test 中把 `guard.intercept` 注入原本 HTTP client 的 transport 邊界。保留測試對象的資料轉換、重試或錯誤處理，讓它們實際接收 fixture。所有使用該 transport 的請求都經 guard；其他 app instance 或直接呼叫的 `fetch` 仍走各自的 transport。

```ts
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { makeApiClient } from '@/lib/api-client'
import { createMockScenario, createUnmockedRequestGuard } from '@/mocks/testing'

test('shows the owned item fixture', async t => {
  const guard = createUnmockedRequestGuard()
  t.after(() => guard.assertNoUnmockedRequests())

  const items = createMockScenario(guard, '/api/items', {
    owned: [{ id: 'sample' }],
    empty: [],
  }, 'POST')

  items({ owned: true }).reply('owned')
  const client = makeApiClient(
    async () => { throw new Error('Unexpected real transport') },
    undefined,
    guard.intercept,
  )

  assert.deepEqual(await client.listOwnedItems(), { data: [{ id: 'sample' }] })
})
```

- `createMockScenario(guard, url, fixtures, method?)` 的 method 預設 `GET`，比對時忽略大小寫。URL 完整字串比對，包含 query 和 origin（如果輸入有提供）。呼叫端須以相同形式傳入 URL。
- `scenario(body).reply(id)` 登記回應。省略 body 代表允許該 method + URL 的任何 body。宣告多種 body pattern 時，欄位較多的匹配優先。這套比對適合字串、數字、布林和 null 等淺層欄位。
- `reply(id).slow(ms)`、`reply(id).httpError(status)`、`reply(id).apiError(code, message)` 可切換情境。`scenario(body).reset()` 保留所選 fixture 並回到 normal，`remove()` 移除宣告。
- 每個 test 建自己的 guard，平行測試可分別登記同一個端點。用 teardown 的 `assertNoUnmockedRequests()` 捕捉被 app 吃掉的 miss。若 test 本身刻意驗證 miss，直接斷言 `UnmockedRequestError`。

## 正式環境的三道防線

1. **環境旗標**。只在 `next dev` 開啟 `NEXT_PUBLIC_ENABLE_MOCKS`。入口以 `NODE_ENV` 與 `NEXT_PUBLIC_ENV` 拒絕正式環境，誤開 enable flag 也會走 noop。
2. **建置期 noop 替換**。從 runtime 與 fixture 入口載入。兩個入口把靜態 env 檢查及條件式 `require` 放在一起，讓 Next.js 建置時消除未使用的分支。正式 build 使用 `mock-noop.ts` 與空的 fixture 陣列。App 程式從入口匯入，避免直接匯入 `mock-real.ts`、`fixtures/real.ts`、resolver 或測試入口。 [Next.js 環境變數文件](https://nextjs.org/docs/app/guides/environment-variables)
3. **部署前掃描**。對實際部署目錄掃描 client/server bundles、HTML、RSC、source maps 與其他文字產物，也讀取受支援的 gzip/Brotli 預壓縮檔。命中標記、沒有可掃描檔案或讀取失敗時回傳非零 exit code。預設略過根目錄的 `cache/`，遇到 symlink 時要求以實際部署檔案重跑。

```bash
next build && node scripts/verify-prod-build.mjs .next
# 有另外輸出的部署目錄或自訂 fixture marker 時
node scripts/verify-prod-build.mjs ./dist --marker MY_APP_FIXTURE_MARKER
```

掃描器預設尋找 `MOCK_ENGINE_BUNDLE_CANARY`、`MOCK_PANEL_BUNDLE_CANARY`、`FIXTURE_BUNDLE_CANARY` 和 `COOKIE_BASE_MOCK_UNMOCKED_REQUEST`。`--marker` 可重複指定。掃描依賴字面標記。請在每組實際會序列化的 fixture payload 放入標記，並掃描打包後要上傳的目錄。若另有 standalone、靜態輸出或外部上傳的 source maps，分別對這些部署內容執行。

## 檔案與驗證

| 路徑 | 用途 |
| --- | --- |
| `index.ts`、`mock-real.ts`、`mock-noop.ts` | Runtime 入口及正式建置分支 |
| `registry.ts`、`resolver.ts`、`utils/` | Fixture 註冊、cookie 選擇、路由匹配與行為執行 |
| `component/` | DevMockPanel 與 cookie 操作 |
| `testing/` | 測試專用請求 guard、scenario 與隔離的 fixture 狀態 |
| `scripts/verify-prod-build.mjs` | 部署產物掃描 CLI |

```bash
npm ci
npm test
```

`npm test` 先做 TypeScript 型別檢查，再跑 Node.js 單元測試。測試涵蓋 URL/body 優先順序、四種回應、guard fail-fast、測試隔離與部署掃描。
