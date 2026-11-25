import { getMockRoutes } from './registry'
import { IMockRequest, IMockRoute, IMockSelection, TMockSelections } from './types'
import { MOCK_COOKIE_NAME, extractCookieValue, parseMockCookie } from './utils/cookie'
import {
	FIXTURE_BODY_ANY,
	fixtureKey,
	mockSelectionKey,
	routeSelectionKey,
	serializeMockRequestBody,
} from './utils/keys'
import { describeRoute, matchesRequest, parseBody, specificity, urlMatchesRoute } from './utils/match'

export const mockEngineBundleCanary = 'MOCK_ENGINE_BUNDLE_CANARY'

export class MockHttpError extends Error {
	public readonly status: number
	public readonly code = mockEngineBundleCanary

	// Shaped like an axios error so mocked HTTP errors flow through the app's real
	// error handling instead of being special-cased.
	// Downstream code keys on `error.response?.status`.
	public readonly response: { status: number; data: { errorCode: number; message: string } }

	constructor(status: number, message: string) {
		super(message)
		Object.setPrototypeOf(this, new.target.prototype)
		this.name = 'MockHttpError'
		this.status = status
		this.response = { status, data: { errorCode: status, message } }
	}
}

// behavior === 'httpError' 未指定 status 時使用的預設 HTTP status。
const DEFAULT_ERROR_STATUS = 500
const DEFAULT_API_ERROR_CODE = -1

export const isMockEnabled = (): boolean =>
	process.env.NODE_ENV !== 'production' &&
	process.env.NEXT_PUBLIC_ENABLE_MOCKS === 'true' &&
	process.env.NEXT_PUBLIC_ENV !== 'PRD'

export const readMockSelections = (cookieHeader?: string): TMockSelections => {
	if (typeof document !== 'undefined') {
		return parseMockCookie(extractCookieValue(document.cookie, MOCK_COOKIE_NAME))
	}
	return parseMockCookie(extractCookieValue(cookieHeader, MOCK_COOKIE_NAME))
}

export interface IMockResolution {
	route: IMockRoute
	selection: IMockSelection
}

export interface IMockOutcome {
	data: unknown
	errorCode?: number
	message?: string
}

const getRouteSelection = (
	route: IMockRoute,
	requestBody: Record<string, unknown>,
	selections: TMockSelections
): { selection: IMockSelection; priority: number } | undefined => {
	const requestKey = serializeMockRequestBody(requestBody)
	const exact = requestKey === FIXTURE_BODY_ANY ? undefined : selections[mockSelectionKey(route.url, requestKey)]
	if (exact) return { selection: exact, priority: 2 }

	const routeKey = routeSelectionKey(route)
	const fallbackKey = mockSelectionKey(route.url, FIXTURE_BODY_ANY)
	const pattern = routeKey === fallbackKey ? undefined : selections[routeKey]
	if (pattern) return { selection: pattern, priority: 1 }

	const fallback = selections[fallbackKey]
	return fallback ? { selection: fallback, priority: 0 } : undefined
}

export const resolveMock = (request: IMockRequest, selections: TMockSelections): IMockResolution | null => {
	const body = parseBody(request.body)

	const urlMatched = getMockRoutes().filter(route => urlMatchesRoute(request.url, route.url))
	if (urlMatched.length === 0) return null

	const bodyMatched = urlMatched.filter(route =>
		matchesRequest(route.request as Record<string, unknown> | undefined, body)
	)

	const sorted = bodyMatched
		.flatMap(route => {
			const match = getRouteSelection(route, body, selections)
			return match ? [{ route, ...match }] : []
		})
		.sort((a, b) => b.priority - a.priority || specificity(b.route) - specificity(a.route))
	const [winner, ...shadowed] = sorted
	if (!winner) return null

	const { selection, route } = winner
	if (selection.fixture) {
		// A fixture can override its own URL's body match, but cannot cross URLs.
		const forced = urlMatched.find(candidate => candidate.url === route.url && fixtureKey(candidate) === selection.fixture)
		if (forced) return { route: forced, selection }
		console.warn(`[mock] forced fixture "${selection.fixture}" not found under ${route.url} — falling back to body match.`)
	}

	const firstShadowed = shadowed[0]
	if (
		firstShadowed &&
		firstShadowed.priority === winner.priority &&
		specificity(firstShadowed.route) === specificity(route)
	) {
		// eslint-disable-next-line no-console
		console.warn(
			`[mock] ${winner.route.url}: ${
				sorted.length
			} routes matched with the same specificity — using first.\n  ✔ winner: ${describeRoute(
				winner.route
			)}\n  ↳ shadowed:\n${shadowed.map(s => `      • ${describeRoute(s.route)}`).join('\n')}`,
			'\n  request body:',
			body
		)
	}

	return { route, selection }
}

const sleep = (ms: number): Promise<void> =>
	new Promise(resolve => {
		setTimeout(resolve, ms)
	})

// slow 預設延遲區間（未自訂 delayMs 時用 1~3 秒隨機，模擬網路抖動）
const SLOW_DEFAULT_MIN_MS = 1000
const SLOW_DEFAULT_MAX_MS = 3000
// 自訂 delayMs 上限：slow 在 SSR 會 block server render，夾住避免誤填把整頁卡死
export const SLOW_MAX_MS = 10000

const resolveSlowDelay = (delayMs?: number): number => {
	if (typeof delayMs === 'number' && delayMs > 0) {
		return Math.min(delayMs, SLOW_MAX_MS)
	}
	return SLOW_DEFAULT_MIN_MS + Math.random() * (SLOW_DEFAULT_MAX_MS - SLOW_DEFAULT_MIN_MS)
}

export const executeMock = async (resolution: IMockResolution): Promise<IMockOutcome> => {
	const { selection } = resolution

	if (selection.behavior === 'slow') {
		await sleep(resolveSlowDelay(selection.delayMs))
	}

	if (selection.behavior === 'httpError') {
		const status = selection.status ?? DEFAULT_ERROR_STATUS
		throw new MockHttpError(status, `Mocked HTTP ${status}`)
	}

	if (selection.behavior === 'apiError') {
		return {
			data: resolution.route.response,
			errorCode: selection.errorCode ?? DEFAULT_API_ERROR_CODE,
			message: selection.message ?? '',
		}
	}

	return { data: resolution.route.response }
}

// 給各 fetcher 用的一站式入口：讀 cookie selection → 比對 route → 執行 behavior。
// 回傳 mock payload；沒命中任何 route 時回 null（呼叫端 fallback 走真實 API）。
// behavior === 'httpError' 時 executeMock 會 throw MockHttpError，呼叫端讓它往上拋給既有錯誤處理。
// 信封（errorCode / message 等 app-specific 形狀）留在呼叫端組，引擎維持 axios-agnostic。
export const resolveMockResponse = async (
	request: IMockRequest,
	cookieHeader?: string
): Promise<IMockOutcome | null> => {
	const resolution = resolveMock(request, readMockSelections(cookieHeader))
	if (!resolution) return null
	return executeMock(resolution)
}
