import { IMockRoute } from '../types'

export const FIXTURE_BODY_ANY = '*'
export const MOCK_SELECTION_KEY_SEPARATOR = '::'

export const serializeMockRequestBody = (body?: Record<string, unknown>): string => {
	if (!body || Object.keys(body).length === 0) return FIXTURE_BODY_ANY
	const keys = Object.keys(body).sort()
	return keys.map(key => `${key}=${JSON.stringify(body[key])}`).join('&')
}

export const fixtureBody = (route: IMockRoute): string => {
	const req = route.request as Record<string, unknown> | undefined
	return serializeMockRequestBody(req)
}

export const fixtureKey = (route: IMockRoute): string => route.id

// Selection key is always `url::body`. `body=*` means "any body" (catch-all selection
// that applies to every fixture under that URL). Body-specific keys take precedence
// over `url::*` when both exist for the same URL.
export const mockSelectionKey = (url: string, body: string = FIXTURE_BODY_ANY): string =>
	`${url}${MOCK_SELECTION_KEY_SEPARATOR}${body}`

export const routeSelectionKey = (route: IMockRoute): string => mockSelectionKey(route.url, fixtureBody(route))
