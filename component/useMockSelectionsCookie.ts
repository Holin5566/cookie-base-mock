import { useEffect, useState } from 'react'
import type { TMockSelections } from '../types'
import { MOCK_COOKIE_NAME, parseMockCookie, stringifyMockCookie } from '../utils/cookie'

const readSelections = (): TMockSelections => {
	if (typeof window === 'undefined') return {}
	const cookie = document.cookie
		.split(';')
		.map(segment => segment.trim())
		.find(segment => segment.startsWith(`${MOCK_COOKIE_NAME}=`))

	return parseMockCookie(cookie?.split('=').slice(1).join('='))
}

const writeSelections = (selections: TMockSelections): void => {
	const empty = Object.keys(selections).length === 0
	if (empty) {
		document.cookie = `${MOCK_COOKIE_NAME}=; path=/; max-age=0; SameSite=Lax`
		return
	}
	document.cookie = `${MOCK_COOKIE_NAME}=${encodeURIComponent(
		stringifyMockCookie(selections)
	)}; path=/; max-age=604800; SameSite=Lax`
}

const selectionsEqual = (a: TMockSelections, b: TMockSelections): boolean => {
	const keysA = Object.keys(a)
	const keysB = Object.keys(b)
	if (keysA.length !== keysB.length) return false
	return keysA.every(key => {
		const sa = a[key]
		const sb = b[key]
		if (!sa || !sb) return sa === sb
		if (sa.behavior !== sb.behavior) return false
		if (sa.fixture !== sb.fixture) return false
		if (sa.behavior === 'slow' && sb.behavior === 'slow') return sa.delayMs === sb.delayMs
		if (sa.behavior === 'httpError' && sb.behavior === 'httpError') return sa.status === sb.status
		if (sa.behavior === 'apiError' && sb.behavior === 'apiError') {
			return sa.errorCode === sb.errorCode && sa.message === sb.message
		}
		return true
	})
}

export type TPanelStatus = 'idle' | 'dirty' | 'active'

export interface IPanelStatusInfo {
	status: TPanelStatus
	title: string
	label: string
}

export const computeStatusInfo = (isDirty: boolean, anyMocked: boolean, count: number): IPanelStatusInfo => {
	if (isDirty) return { status: 'dirty', title: 'Settings changed — reload to apply', label: 'Reload to apply' }
	if (anyMocked) {
		return {
			status: 'active',
			title: 'Mocks active',
			label: `${count} mock${count === 1 ? '' : 's'} active`,
		}
	}
	return { status: 'idle', title: 'No mocks', label: 'DevMockPanel' }
}

interface IUseMockSelectionsCookie {
	selections: TMockSelections
	setSelections: (next: TMockSelections) => void
	isDirty: boolean
	hydrated: boolean
	appliedCount: number
}

export const useMockSelectionsCookie = (enabled: boolean): IUseMockSelectionsCookie => {
	const [selections, setSelectionsState] = useState<TMockSelections>({})
	const [loadedSelections, setLoadedSelections] = useState<TMockSelections>({})
	const [hydrated, setHydrated] = useState<boolean>(false)

	useEffect(() => {
		if (!enabled) return
		const initial = readSelections()
		setSelectionsState(initial)
		setLoadedSelections(initial)
		setHydrated(true)
	}, [enabled])

	const setSelections = (next: TMockSelections): void => {
		writeSelections(next)
		setSelectionsState(next)
	}

	return {
		selections,
		setSelections,
		isDirty: !selectionsEqual(selections, loadedSelections),
		hydrated,
		appliedCount: Object.keys(loadedSelections).length,
	}
}
