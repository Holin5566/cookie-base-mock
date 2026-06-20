// Export 層 picker:true 走 real、false 走 noop。
// process.env['NEXT_PUBLIC_ENABLE_MOCKS'] 由 DefinePlugin inline,prod 折成死碼後
// 未走到的那個 require 會被 dead code elimination 移除 —— 全程不碰 resolver,
// 不會有 alias / tsconfig-paths 優先序問題。
let impl: typeof import('./mock-real')

if (process.env['NEXT_PUBLIC_ENABLE_MOCKS'] === 'true' && process.env['NEXT_PUBLIC_ENV'] !== 'PRD') {
	// eslint-disable-next-line global-require, @typescript-eslint/no-var-requires
	impl = require('./mock-real')
} else {
	// eslint-disable-next-line global-require, @typescript-eslint/no-var-requires
	impl = require('./mock-noop')
}

export const { DevMockPanel, defineMock, setMockRoutes, addMockRoutes, resolveMockResponse } = impl
export type { IMockSelection, TMockRoute } from './types'
export { MOCK_COOKIE_NAME, extractCookieValue, parseMockCookie, stringifyMockCookie } from './utils/cookie'
export { mockSelectionKey, serializeMockRequestBody } from './utils/keys'
