// Keep the checks inline so Next.js can eliminate the real module at build time.
let impl: typeof import('./mock-real')

if (
	process.env.NODE_ENV !== 'production' &&
	process.env.NEXT_PUBLIC_ENABLE_MOCKS === 'true' &&
	process.env.NEXT_PUBLIC_ENV !== 'PRD'
) {
	impl = require('./mock-real')
} else {
	impl = require('./mock-noop')
}

export const { DevMockPanel, defineMock, setMockRoutes, addMockRoutes, resolveMockResponse } = impl
export type { IMockSelection, TMockRoute } from './types'
export type { IMockRequest } from './types'
export type { IMockOutcome } from './resolver'
export { MOCK_COOKIE_NAME, extractCookieValue, parseMockCookie, stringifyMockCookie } from './utils/cookie'
export { mockSelectionKey, serializeMockRequestBody } from './utils/keys'
