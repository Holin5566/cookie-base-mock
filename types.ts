export type TMockBehavior = 'normal' | 'slow' | 'httpError' | 'apiError'

export type IMockSelection =
	| { behavior: 'normal'; fixture?: string }
	| { behavior: 'slow'; fixture?: string; delayMs?: number }
	| { behavior: 'httpError'; fixture?: string; status?: number }
	| { behavior: 'apiError'; fixture?: string; errorCode?: number; message?: string }

export type TMockSelections = Record<string, IMockSelection>

export interface IMockRequest {
	url: string
	body?: unknown
	method?: string
}

export interface IMockRoute<TReq = unknown, TRes = unknown> {
	id: string
	url: string
	request?: Partial<TReq>
	response: TRes
}

export type TMockRoute = IMockRoute<unknown, unknown>
