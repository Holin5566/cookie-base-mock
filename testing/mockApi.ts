import type { IMockRequest, IMockRoute, IMockSelection } from '../types'
import { serializeMockRequestBody } from '../utils/keys'
import { matchesRequest, parseBody, specificity } from '../utils/match'

export interface ScenarioRequest {
	url: string
	method?: string
	body?: Record<string, unknown>
}

interface MockReply {
	route: IMockRoute<Record<string, unknown>>
	selection: IMockSelection
}

const describeRequest = ({ method, url }: IMockRequest): string =>
	`${(method ?? 'GET').toUpperCase()} ${url}`

export const createMockApi = () => {
	const routes = new Map<string, Map<string, MockReply>>()

	return {
		set(request: ScenarioRequest, id: string, response: unknown, selection: IMockSelection) {
			const endpoint = describeRequest(request)
			const selections = routes.get(endpoint) ?? new Map<string, MockReply>()
			selections.set(serializeMockRequestBody(request.body), {
				route: { url: request.url, id, request: request.body && { ...request.body }, response },
				selection,
			})
			routes.set(endpoint, selections)
		},
		reset(request: ScenarioRequest) {
			const match = routes.get(describeRequest(request))?.get(serializeMockRequestBody(request.body))
			if (match) match.selection = { behavior: 'normal' }
		},
		remove(request: ScenarioRequest) {
			const endpoint = describeRequest(request)
			const selections = routes.get(endpoint)
			selections?.delete(serializeMockRequestBody(request.body))
			if (selections?.size === 0) routes.delete(endpoint)
		},
		resolve(request: IMockRequest): MockReply | undefined {
			const selections = routes.get(describeRequest(request))
			if (!selections) return undefined

			const body = parseBody(request.body)
			return Array.from(selections.values())
				.filter(({ route }) => matchesRequest(route.request, body))
				.sort((a, b) => specificity(b.route) - specificity(a.route))[0]
		},
		describeMiss(request: IMockRequest): string {
			const endpoint = describeRequest(request)
			const selections = routes.get(endpoint)
			if (!selections) return endpoint

			const body = parseBody(request.body)
			const mismatches = Array.from(selections.values(), ({ route }) =>
				Object.entries(route.request ?? {})
					.filter(([key, value]) => body[key] !== value)
					.map(([key]) => key)
					.join(', ')
			).filter(Boolean)
			return mismatches.length ? `${endpoint} (body mismatch: ${mismatches.join(' or ')})` : endpoint
		},
		endpoints: (): string[] => Array.from(routes.keys()),
		clear: (): void => routes.clear(),
	}
}
