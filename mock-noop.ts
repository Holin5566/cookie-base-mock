import type { IMockRoute, TMockRoute } from './types'

export const DevMockPanel = (): null => null

export const defineMock = <TReq, TRes>(route: IMockRoute<TReq, TRes>): IMockRoute<TReq, TRes> => route

export const setMockRoutes = (_routes: TMockRoute[]): void => undefined

export const addMockRoutes = (_routes: TMockRoute[]): void => undefined

export const resolveMockResponse = (..._params: unknown[]): Promise<{ data: unknown } | null> => Promise.resolve(null)

export type { IMockOutcome } from './resolver'
export type { TMockRoute } from './types'
