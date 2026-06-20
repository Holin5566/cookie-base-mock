import { CSSProperties, PointerEvent as ReactPointerEvent, useEffect, useRef, useState } from 'react'

const CORNER_STORAGE_KEY = 'devMockPanel:corner'
const DRAG_THRESHOLD = 5
const EDGE_OFFSET = 16

type TCorner = 'rt' | 'rb' | 'lt' | 'lb'

const isCorner = (value: string | null): value is TCorner =>
	value === 'rt' || value === 'rb' || value === 'lt' || value === 'lb'

const computeCornerStyle = (corner: TCorner): CSSProperties => {
	const style: CSSProperties = {}
	if (corner === 'rt' || corner === 'rb') style.right = EDGE_OFFSET
	else style.left = EDGE_OFFSET
	if (corner === 'rt' || corner === 'lt') style.top = EDGE_OFFSET
	else style.bottom = EDGE_OFFSET
	return style
}

const cornerFromPoint = (centerX: number, centerY: number): TCorner => {
	const isRight = centerX > window.innerWidth / 2
	const isBottom = centerY > window.innerHeight / 2
	if (isRight && isBottom) return 'rb'
	if (isRight) return 'rt'
	if (isBottom) return 'lb'
	return 'lt'
}

export interface IPanelDragProps {
	positionStyle: CSSProperties
	isDragging: boolean
	onPointerDown: (event: ReactPointerEvent<HTMLElement>) => void
	onPointerMove: (event: ReactPointerEvent<HTMLElement>) => void
	onPointerUp: (event: ReactPointerEvent<HTMLElement>) => void
	onPointerCancel: (event: ReactPointerEvent<HTMLElement>) => void
}

interface IUseCornerSnapDrag {
	dragProps: IPanelDragProps
	withClickGuard: (handler: () => void) => () => void
}

export const useCornerSnapDrag = (): IUseCornerSnapDrag => {
	const [corner, setCorner] = useState<TCorner>('rb')
	const [dragPos, setDragPos] = useState<{ x: number; y: number } | null>(null)
	const dragInfoRef = useRef<{
		startX: number
		startY: number
		offsetX: number
		offsetY: number
		moved: boolean
	} | null>(null)
	const didDragRef = useRef<boolean>(false)

	useEffect(() => {
		const saved = window.localStorage.getItem(CORNER_STORAGE_KEY)
		if (isCorner(saved)) setCorner(saved)
	}, [])

	const onPointerDown = (event: ReactPointerEvent<HTMLElement>): void => {
		const target = event.target as HTMLElement
		const interactive = target.closest('button, select, input, textarea')
		if (interactive && interactive !== event.currentTarget) return
		const rect = event.currentTarget.getBoundingClientRect()
		event.currentTarget.setPointerCapture(event.pointerId)
		dragInfoRef.current = {
			startX: event.clientX,
			startY: event.clientY,
			offsetX: event.clientX - rect.left,
			offsetY: event.clientY - rect.top,
			moved: false,
		}
	}

	const onPointerMove = (event: ReactPointerEvent<HTMLElement>): void => {
		const info = dragInfoRef.current
		if (!info) return
		const dx = event.clientX - info.startX
		const dy = event.clientY - info.startY
		if (!info.moved && Math.hypot(dx, dy) < DRAG_THRESHOLD) return
		info.moved = true
		setDragPos({ x: event.clientX - info.offsetX, y: event.clientY - info.offsetY })
	}

	const onPointerUp = (event: ReactPointerEvent<HTMLElement>): void => {
		const info = dragInfoRef.current
		if (!info) return
		if (info.moved) {
			const rect = event.currentTarget.getBoundingClientRect()
			const nextCorner = cornerFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2)
			setCorner(nextCorner)
			window.localStorage.setItem(CORNER_STORAGE_KEY, nextCorner)
			didDragRef.current = true
		}
		setDragPos(null)
		dragInfoRef.current = null
		if (event.currentTarget.hasPointerCapture(event.pointerId)) {
			event.currentTarget.releasePointerCapture(event.pointerId)
		}
	}

	const positionStyle: CSSProperties = dragPos
		? { left: dragPos.x, top: dragPos.y, right: 'auto', bottom: 'auto' }
		: computeCornerStyle(corner)

	const withClickGuard = (handler: () => void) => (): void => {
		if (didDragRef.current) {
			didDragRef.current = false
			return
		}
		handler()
	}

	return {
		dragProps: {
			positionStyle,
			isDragging: dragPos !== null,
			onPointerDown,
			onPointerMove,
			onPointerUp,
			onPointerCancel: onPointerUp,
		},
		withClickGuard,
	}
}
