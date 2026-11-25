import type { IMockSelection } from '../types'
import type { UnmockedRequestGuard } from './unmockedRequestGuard'

interface ScenarioRoute<Id extends string> {
	reply: (fixture: Id) => ScenarioBehavior<Id>
	reset: () => ScenarioRoute<Id>
	remove: () => ScenarioRoute<Id>
}

interface ScenarioBehavior<Id extends string> extends ScenarioRoute<Id> {
	slow: (delayMs?: number) => ScenarioBehavior<Id>
	httpError: (status?: number) => ScenarioBehavior<Id>
	apiError: (errorCode?: number, message?: string) => ScenarioBehavior<Id>
}

export function createMockScenario<Id extends string, Response>(
	guard: UnmockedRequestGuard,
	url: string,
	responses: Readonly<Record<Id, Response>>,
	method = 'GET'
): (body?: Record<string, unknown>) => ScenarioRoute<Id> {
	return body => {
		const request = { method, url, body }
		const apply = (fixture: Id, selection: IMockSelection): ScenarioBehavior<Id> => {
			if (!Object.hasOwn(responses, fixture)) {
				throw new Error(`Unknown fixture "${fixture}" for ${method} ${url}`)
			}
			guard.mockApi.set(request, fixture, responses[fixture], selection)

			return {
				...route,
				slow: delayMs => apply(fixture, { behavior: 'slow', delayMs }),
				httpError: status => apply(fixture, { behavior: 'httpError', status }),
				apiError: (errorCode, message) => apply(fixture, { behavior: 'apiError', errorCode, message }),
			}
		}

		const route: ScenarioRoute<Id> = {
			reply: fixture => apply(fixture, { behavior: 'normal' }),
			reset: () => {
				guard.mockApi.reset(request)
				return route
			},
			remove: () => {
				guard.mockApi.remove(request)
				return route
			},
		}

		return route
	}
}
