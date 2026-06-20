import { IMockRoute } from '../types'

const stripLeadingSlash = (url: string): string => url.replace(/^\/+/, '')

export const urlMatchesRoute = (configUrl: string | undefined, routeUrl: string): boolean => {
	if (!configUrl) return false
	const stripped = stripLeadingSlash(configUrl)
	const target = stripLeadingSlash(routeUrl)
	return stripped === target || stripped.startsWith(`${target}/`)
}

export const parseBody = (raw: unknown): Record<string, unknown> => {
	if (!raw) return {}
	if (typeof raw === 'string') {
		try {
			const parsed: unknown = JSON.parse(raw)
			return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {}
		} catch {
			return {}
		}
	}
	if (typeof raw === 'object') return raw as Record<string, unknown>
	return {}
}

export const matchesRequest = (
	pattern: Partial<Record<string, unknown>> | undefined,
	body: Record<string, unknown>
): boolean => {
	if (!pattern) return true
	return Object.keys(pattern).every(key => pattern[key] === body[key])
}

export const specificity = (route: IMockRoute): number => {
	const req = route.request as Record<string, unknown> | undefined
	return req ? Object.keys(req).length : 0
}

export const describeRoute = (route: IMockRoute): string => {
	const req = route.request as Record<string, unknown> | undefined
	if (!req || Object.keys(req).length === 0) return `${route.url} (any)`
	return `${route.url} ${JSON.stringify(req)}`
}
