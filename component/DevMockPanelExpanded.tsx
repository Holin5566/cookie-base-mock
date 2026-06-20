'use client'

import classNames from 'classnames'
import { ChangeEvent, JSX, useMemo, useState } from 'react'
import { getMockRoutes, getMockUrls } from '../registry'
import { resolveMock } from '../resolver'
import type { IMockRoute, IMockSelection, TMockBehavior, TMockSelections } from '../types'
import { stringifyMockCookie } from '../utils/cookie'
import {
	FIXTURE_BODY_ANY,
	MOCK_SELECTION_KEY_SEPARATOR,
	fixtureBody,
	fixtureKey,
	mockSelectionKey,
} from '../utils/keys'
import styles from './DevMockPanelExpanded.module.scss'
import { MockSelect } from './MockSelect'
import type { IPanelDragProps } from './useCornerSnapDrag'
import type { TPanelStatus } from './useMockSelectionsCookie'

const BEHAVIORS: TMockBehavior[] = ['normal', 'slow', 'httpError', 'apiError']
const FIXTURE_AUTO = ''
const URL_NONE = ''

const describeBody = (body: string): string => (body === FIXTURE_BODY_ANY ? '(any)' : body.replace(/&/g, ', '))

const parseSelectionKey = (key: string): { url: string; body: string } => {
	const [url = '', ...bodyParts] = key.split(MOCK_SELECTION_KEY_SEPARATOR)
	return {
		url,
		body: bodyParts.length > 0 ? bodyParts.join(MOCK_SELECTION_KEY_SEPARATOR) : FIXTURE_BODY_ANY,
	}
}

const parsePositiveInt = (raw: string): number | undefined => {
	const trimmed = raw.trim()
	if (!trimmed) return undefined
	const value = Number(trimmed)
	return Number.isFinite(value) && value > 0 ? value : undefined
}

const parseInteger = (raw: string): number | undefined => {
	const trimmed = raw.trim()
	if (!trimmed) return undefined
	const value = Number(trimmed)
	return Number.isInteger(value) ? value : undefined
}

interface INormalizeSelectionInput {
	behavior: TMockBehavior
	fixture?: string
	delayMs?: number
	status?: number
	errorCode?: number
	message?: string
}

// delayMs / status / errorCode / message 只在對應 behavior 下有意義，其餘一律丟棄，避免 cookie 殘留無用欄位
const normalizeSelection = ({
	behavior,
	fixture,
	delayMs,
	status,
	errorCode,
	message,
}: INormalizeSelectionInput): IMockSelection => {
	if (behavior === 'slow') {
		return { behavior, fixture, ...(typeof delayMs === 'number' && delayMs > 0 ? { delayMs } : {}) }
	}
	if (behavior === 'httpError') {
		return { behavior, fixture, ...(typeof status === 'number' && status > 0 ? { status } : {}) }
	}
	if (behavior === 'apiError') {
		return {
			behavior,
			fixture,
			...(typeof errorCode === 'number' ? { errorCode } : {}),
			...(message?.trim() ? { message: message.trim() } : {}),
		}
	}
	return { behavior: 'normal', fixture }
}

// Applied 清單上 behavior badge 的文字：slow 帶延遲、httpError 帶 status、apiError 帶 errorCode。
const formatBehaviorLabel = (selection: IMockSelection): string => {
	if (selection.behavior === 'slow') return `slow${selection.delayMs ? ` ${selection.delayMs}ms` : ''}`
	if (selection.behavior === 'httpError') return `httpError ${selection.status ?? 500}`
	if (selection.behavior === 'apiError') return `apiError ${selection.errorCode ?? -1}`
	return selection.behavior
}

const copyText = async (text: string): Promise<void> => {
	try {
		if (navigator.clipboard) {
			await navigator.clipboard.writeText(text)
		}
	} catch (error) {
		// eslint-disable-next-line no-console
		console.warn('[mock] copy failed', error)
	}
}

const copyMockSettings = (settings: TMockSelections): Promise<void> => copyText(stringifyMockCookie(settings))

// Reverses fixtureBody() serialisation: "key=jsonValue&..." → { key: value }
const parseBodyFromKey = (bodyStr: string): Record<string, unknown> =>
	Object.fromEntries(
		bodyStr.split('&').map(part => {
			const idx = part.indexOf('=')
			return [part.slice(0, idx), JSON.parse(part.slice(idx + 1))] as [string, unknown]
		})
	)

interface IStatusDotProps {
	mocked: boolean
}

const StatusDot = ({ mocked }: IStatusDotProps): JSX.Element => (
	<span
		title={mocked ? 'mock' : 'server'}
		className={classNames(styles['dot'], mocked ? styles['mock'] : styles['server'])}
	/>
)

export interface IPanelHeaderProps {
	hydrated: boolean
	status: TPanelStatus
	label: string
	title: string
	isDirty: boolean
	onReload: () => void
	onReset: () => void
	onCollapse: () => void
}

interface IDevMockPanelExpandedProps {
	drag: IPanelDragProps
	header: IPanelHeaderProps
	selections: TMockSelections
	onSelectionsChange: (next: TMockSelections) => void
}

export const DevMockPanelExpanded = ({
	drag,
	header,
	selections,
	onSelectionsChange,
}: IDevMockPanelExpandedProps): JSX.Element => {
	const [pickedUrl, setPickedUrl] = useState<string>(URL_NONE)
	const [pickedBody, setPickedBody] = useState<string>(FIXTURE_BODY_ANY)
	const [pickedFixture, setPickedFixture] = useState<string>(FIXTURE_AUTO)
	const [pickedBehavior, setPickedBehavior] = useState<TMockBehavior>('normal')
	const [pickedDelayMs, setPickedDelayMs] = useState<string>('')
	const [pickedStatus, setPickedStatus] = useState<string>('')
	const [pickedErrorCode, setPickedErrorCode] = useState<string>('')
	const [pickedMessage, setPickedMessage] = useState<string>('')

	const routes = getMockRoutes()
	const urls = getMockUrls()

	const routesByUrl = useMemo(
		() =>
			routes.reduce<Record<string, IMockRoute[]>>((map, route) => {
				const list = map[route.url] ?? []
				return { ...map, [route.url]: [...list, route] }
			}, {}),
		[routes]
	)

	const anyMocked = Object.keys(selections).length > 0
	const pickedRoutes = pickedUrl ? routesByUrl[pickedUrl] ?? [] : []
	const canAdd = pickedUrl !== URL_NONE
	const distinctBodies = Array.from(new Set(pickedRoutes.map(route => fixtureBody(route))))
	const filteredRoutes =
		pickedBody === FIXTURE_BODY_ANY ? pickedRoutes : pickedRoutes.filter(route => fixtureBody(route) === pickedBody)
	const shouldShowFixtureSelect = pickedBody === FIXTURE_BODY_ANY || filteredRoutes.length > 1
	const singleFilteredRoute = filteredRoutes[0]
	const resolvedPickedFixture =
		!shouldShowFixtureSelect && singleFilteredRoute ? fixtureKey(singleFilteredRoute) : pickedFixture

	const resetForm = (): void => {
		setPickedUrl(URL_NONE)
		setPickedBody(FIXTURE_BODY_ANY)
		setPickedFixture(FIXTURE_AUTO)
		setPickedBehavior('normal')
		setPickedDelayMs('')
		setPickedStatus('')
		setPickedErrorCode('')
		setPickedMessage('')
	}

	const handlePickUrl = (url: string): void => {
		setPickedUrl(url)
		setPickedBody(FIXTURE_BODY_ANY)
		setPickedFixture(FIXTURE_AUTO)
	}

	const handlePickBody = (body: string): void => {
		setPickedBody(body)
		setPickedFixture(FIXTURE_AUTO)
	}

	const handleAdd = (): void => {
		if (!canAdd) return
		const key = mockSelectionKey(pickedUrl, pickedBody)
		const next: TMockSelections = {
			...selections,
			[key]: normalizeSelection({
				behavior: pickedBehavior,
				fixture: resolvedPickedFixture === FIXTURE_AUTO ? undefined : resolvedPickedFixture,
				delayMs: parsePositiveInt(pickedDelayMs),
				status: parsePositiveInt(pickedStatus),
				errorCode: parseInteger(pickedErrorCode),
				message: pickedMessage,
			}),
		}
		onSelectionsChange(next)
		resetForm()
	}

	const handleRemove = (selectionKey: string): void => {
		const next = { ...selections }
		delete next[selectionKey]
		onSelectionsChange(next)
	}

	const handleNextFixture = (selectionKey: string, selection: IMockSelection): void => {
		const { url, body } = parseSelectionKey(selectionKey)
		const candidates = (routesByUrl[url] ?? []).filter(
			route => body === FIXTURE_BODY_ANY || fixtureBody(route) === body
		)
		if (candidates.length <= 1) return
		const currentIdx = candidates.findIndex(route => fixtureKey(route) === selection.fixture)
		const next = candidates[(currentIdx + 1) % candidates.length]
		if (!next) return
		onSelectionsChange({
			...selections,
			// spread 保留 behavior 及 behavior-specific 欄位，僅覆蓋 fixture
			[selectionKey]: { ...selection, fixture: fixtureKey(next) } as IMockSelection,
		})
	}

	const copyMockSelection = (key: string, selection: IMockSelection): void => {
		const { url, body } = parseSelectionKey(key)

		if (body === FIXTURE_BODY_ANY) {
			const candidates = routesByUrl[url] ?? []
			const route = selection.fixture ? candidates.find(r => fixtureKey(r) === selection.fixture) : candidates[0]
			if (route) {
				copyText(JSON.stringify(route.response, null, 2))
				return
			}
			copyMockSettings({ [key]: normalizeSelection(selection) })
			return
		}

		const reqBody = parseBodyFromKey(body)
		const resolution = resolveMock({ url, body: reqBody }, { [key]: selection })
		if (resolution) {
			copyText(JSON.stringify(resolution.route.response, null, 2))
		} else {
			copyMockSettings({ [key]: normalizeSelection(selection) })
		}
	}

	const copyPickedMockSelection = (): void => {
		if (!canAdd) return
		const key = mockSelectionKey(pickedUrl, pickedBody)
		copyMockSelection(
			key,
			normalizeSelection({
				behavior: pickedBehavior,
				fixture: resolvedPickedFixture === FIXTURE_AUTO ? undefined : resolvedPickedFixture,
				delayMs: parsePositiveInt(pickedDelayMs),
				status: parsePositiveInt(pickedStatus),
				errorCode: parseInteger(pickedErrorCode),
				message: pickedMessage,
			})
		)
	}

	return (
		<div className={styles['panel']} style={drag.positionStyle}>
			<div
				className={classNames(styles['header'], styles['dragHandle'], drag.isDragging && styles['dragging'])}
				onPointerDown={drag.onPointerDown}
				onPointerMove={drag.onPointerMove}
				onPointerUp={drag.onPointerUp}
				onPointerCancel={drag.onPointerCancel}
			>
				<span
					className={classNames(styles['status'], header.hydrated && styles[header.status])}
					title={header.hydrated ? header.title : 'Loading'}
				>
					<span className={classNames(styles['dot'], header.hydrated ? styles[header.status] : styles['idle'])} />
					{header.hydrated ? header.label : 'Loading…'}
				</span>
				<div className={styles['actions']}>
					<button
						type='button'
						disabled={!header.hydrated}
						className={classNames(styles['btn'], header.isDirty && styles['btnDirty'])}
						onClick={header.onReload}
						title={header.isDirty ? 'Settings changed — reload to apply' : 'Reload'}
					>
						{header.isDirty ? 'Reload *' : 'Reload'}
					</button>
					<button
						type='button'
						disabled={!header.hydrated || !anyMocked}
						className={styles['btn']}
						onClick={header.onReset}
					>
						Reset
					</button>
					<button type='button' disabled={!header.hydrated} className={styles['btn']} onClick={header.onCollapse}>
						Collapse
					</button>
				</div>
			</div>
			<div className={styles['body']}>
				<div className={classNames(styles['section'], styles['withBorder'])}>
					<div className={styles['sectionTitle']}>Add mock</div>
					<div className={styles['stack']}>
						<MockSelect
							mono
							value={pickedUrl}
							onChange={handlePickUrl}
							options={[{ value: URL_NONE, label: 'Select URL…' }, ...urls.map(url => ({ value: url, label: url }))]}
						/>
						<MockSelect
							mono
							value={pickedBody}
							disabled={!canAdd}
							onChange={handlePickBody}
							options={[
								{ value: FIXTURE_BODY_ANY, label: '(any request)' },
								...distinctBodies
									.filter(body => body !== FIXTURE_BODY_ANY)
									.map(body => ({ value: body, label: describeBody(body) })),
							]}
						/>
						{shouldShowFixtureSelect ? (
							<MockSelect
								value={pickedFixture}
								disabled={!canAdd}
								onChange={setPickedFixture}
								options={[
									{ value: FIXTURE_AUTO, label: 'Auto (match by request)' },
									...filteredRoutes.map(route => ({ value: fixtureKey(route), label: route.id })),
								]}
							/>
						) : (
							<div className={styles['fixtureBox']}>{resolvedPickedFixture || 'No fixture'}</div>
						)}
						<div className={styles['row']}>
							<MockSelect
								className={styles['behaviorSelect']}
								value={pickedBehavior}
								disabled={!canAdd}
								onChange={value => setPickedBehavior(value as TMockBehavior)}
								options={BEHAVIORS.map(b => ({ value: b, label: b }))}
							/>
							<button type='button' disabled={!canAdd} onClick={copyPickedMockSelection} className={styles['btn']}>
								Copy
							</button>
							<button type='button' disabled={!canAdd} onClick={handleAdd} className={styles['btnAdd']}>
								Add
							</button>
						</div>
						{pickedBehavior === 'slow' && (
							<div className={styles['row']}>
								<input
									type='number'
									className={classNames(styles['select'], styles['paramInput'])}
									value={pickedDelayMs}
									disabled={!canAdd}
									min={0}
									placeholder='Delay ms (blank = 1–3s random)'
									title='Delay in ms. Leave blank for 1–3s random. Capped at 10s.'
									onChange={(event: ChangeEvent<HTMLInputElement>) => setPickedDelayMs(event.target.value)}
								/>
							</div>
						)}
						{pickedBehavior === 'httpError' && (
							<div className={styles['row']}>
								<input
									type='number'
									className={classNames(styles['select'], styles['paramInput'])}
									value={pickedStatus}
									disabled={!canAdd}
									min={0}
									placeholder='HTTP status (blank = 500)'
									title='HTTP status to throw. Leave blank for 500. 401/403 trigger the real re-login / redirect.'
									onChange={(event: ChangeEvent<HTMLInputElement>) => setPickedStatus(event.target.value)}
								/>
							</div>
						)}
						{pickedBehavior === 'apiError' && (
							<>
								<div className={styles['row']}>
									<input
										type='number'
										className={classNames(styles['select'], styles['paramInput'])}
										value={pickedErrorCode}
										disabled={!canAdd}
										placeholder='Error code (blank = -1)'
										title='Business errorCode to return in a 200 response. Leave blank for -1.'
										onChange={(event: ChangeEvent<HTMLInputElement>) => setPickedErrorCode(event.target.value)}
									/>
								</div>
								<div className={styles['row']}>
									<input
										type='text'
										className={classNames(styles['select'], styles['paramInput'])}
										value={pickedMessage}
										disabled={!canAdd}
										placeholder='Message (optional)'
										title='Business error message returned in the mocked 200 response.'
										onChange={(event: ChangeEvent<HTMLInputElement>) => setPickedMessage(event.target.value)}
									/>
								</div>
							</>
						)}
					</div>
				</div>
				<div className={styles['section']}>
					<div className={styles['sectionTitle']}>Applied ({Object.keys(selections).length})</div>
					{!anyMocked && <div className={styles['emptyHint']}>No mocks applied. Pick a URL above and click Add.</div>}
					{Object.entries(selections).map(([selectionKey, selection]) => {
						const behavior = selection.behavior ?? 'normal'
						const fixtureLabel = selection.fixture ?? null
						const { url, body } = parseSelectionKey(selectionKey)
						const bodyLabel = body === FIXTURE_BODY_ANY ? null : describeBody(body)
						return (
							<div key={selectionKey} className={styles['item']}>
								<div className={styles['itemRow']}>
									<StatusDot mocked />
									<div className={styles['url']}>{url}</div>
									<button
										type='button'
										onClick={() => handleNextFixture(selectionKey, selection)}
										className={styles['btnSmall']}
										title='Switch to next matching fixture'
									>
										Switch
									</button>
									<button
										type='button'
										onClick={() => copyMockSelection(selectionKey, selection)}
										className={styles['btnSmall']}
										title='Copy mock response'
									>
										Copy
									</button>
									<button
										type='button'
										onClick={() => handleRemove(selectionKey)}
										className={classNames(styles['btnSmall'], styles['danger'])}
										title='Remove this mock'
									>
										Remove
									</button>
								</div>
								<div className={styles['badges']}>
									<span className={classNames(styles['badge'], styles[behavior])}>
										{formatBehaviorLabel(selection)}
									</span>
									{bodyLabel && <span className={classNames(styles['badge'], styles['body'])}>{bodyLabel}</span>}
									{fixtureLabel && (
										<span className={classNames(styles['badge'], styles['fixture'])}>{fixtureLabel}</span>
									)}
								</div>
							</div>
						)
					})}
				</div>
			</div>
		</div>
	)
}
