import { executeMock, type IMockOutcome } from '../resolver'
import type { IMockRequest } from '../types'
import { createMockApi } from './mockApi'

export class UnmockedRequestError extends Error {
	readonly code = 'COOKIE_BASE_MOCK_UNMOCKED_REQUEST'

	constructor(requests: string[], declared: string[]) {
		super([
			`Unmocked HTTP request(s): ${requests.join(', ')}`,
			`Declared endpoints: ${declared.join(', ') || '(none)'}`,
			'Declare a scenario reply and check the method, URL, and request body.',
		].join('\n'))
		this.name = 'UnmockedRequestError'
	}
}

export const createUnmockedRequestGuard = () => {
	const mockApi = createMockApi()
	const unmocked = new Set<string>()

	return {
		mockApi,
		async intercept(request: IMockRequest): Promise<IMockOutcome> {
			const match = mockApi.resolve(request)
			if (match) return executeMock(match)

			const summary = mockApi.describeMiss(request)
			unmocked.add(summary)
			throw new UnmockedRequestError([summary], mockApi.endpoints())
		},
		assertNoUnmockedRequests(): void {
			if (unmocked.size) throw new UnmockedRequestError([...unmocked], mockApi.endpoints())
		},
		clear(): void {
			mockApi.clear()
			unmocked.clear()
		},
	}
}

export type UnmockedRequestGuard = ReturnType<typeof createUnmockedRequestGuard>
