'use client'

import classNames from 'classnames'
import { JSX } from 'react'
import styles from './DevMockFab.module.scss'
import type { IPanelDragProps } from './useCornerSnapDrag'
import type { TPanelStatus } from './useMockSelectionsCookie'

interface IFabSummary {
	hydrated: boolean
	status: TPanelStatus
	title: string
	anyMocked: boolean
	appliedCount: number
}

interface IDevMockFabProps {
	drag: IPanelDragProps
	summary: IFabSummary
	onClick: () => void
}

export const DevMockFab = ({ drag, summary, onClick }: IDevMockFabProps): JSX.Element => {
	const { hydrated, status, title, anyMocked, appliedCount } = summary
	return (
		<button
			type='button'
			data-mock-panel='MOCK_PANEL_BUNDLE_CANARY'
			disabled={!hydrated}
			className={classNames(styles['fab'], hydrated && styles[status], drag.isDragging && styles['dragging'])}
			style={drag.positionStyle}
			onClick={onClick}
			onPointerDown={drag.onPointerDown}
			onPointerMove={drag.onPointerMove}
			onPointerUp={drag.onPointerUp}
			onPointerCancel={drag.onPointerCancel}
			title={hydrated ? `${title} (drag to move)` : 'Loading'}
		>
			<span className={classNames(styles['dot'], hydrated ? styles[status] : styles['idle'])} />
			<span className={styles['fabLabel']}>Mock</span>
			{hydrated && anyMocked && <span className={styles['fabCount']}>{appliedCount}</span>}
		</button>
	)
}
