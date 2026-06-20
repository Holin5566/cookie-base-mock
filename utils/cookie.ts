import { TMockSelections } from '../types'

export const MOCK_COOKIE_NAME = 'mock-variants'

export const parseMockCookie = (value: string | undefined | null): TMockSelections => {
	if (!value) return {}
	try {
		const decoded = decodeURIComponent(value)
		const parsed: unknown = JSON.parse(decoded)
		if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
			return parsed as TMockSelections
		}
		return {}
	} catch {
		return {}
	}
}

export const stringifyMockCookie = (selections: TMockSelections): string => JSON.stringify(selections)

export const extractCookieValue = (cookieHeader: string | undefined | null, name: string): string | undefined => {
	if (!cookieHeader) return undefined
	const segments = cookieHeader.split(';')
	const matchedSegment = segments.find(segment => {
		const [rawKey, ...rest] = segment.trim().split('=')
		return rawKey === name && rest.length > 0
	})
	return matchedSegment?.trim().split('=').slice(1).join('=')
}
