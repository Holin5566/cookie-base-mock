import { IMockRoute } from './types'

export const defineMock = <TReq, TRes>(route: IMockRoute<TReq, TRes>): IMockRoute<TReq, TRes> => route
