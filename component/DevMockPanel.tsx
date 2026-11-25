'use client'

import { JSX, useState } from 'react'
import { isMockEnabled } from '../resolver'
import { DevMockFab } from './DevMockFab'
import { DevMockPanelExpanded } from './DevMockPanelExpanded'
import { useCornerSnapDrag } from './useCornerSnapDrag'
import { computeStatusInfo, useMockSelectionsCookie } from './useMockSelectionsCookie'

export const DevMockPanel = (): JSX.Element | null => {
	const enabled = isMockEnabled()
	const { selections, setSelections, isDirty, hydrated, appliedCount } = useMockSelectionsCookie(enabled)
	const { dragProps, withClickGuard } = useCornerSnapDrag()
	const [collapsed, setCollapsed] = useState<boolean>(true)

	if (!enabled) return null

	const anyMocked = Object.keys(selections).length > 0
	const statusInfo = computeStatusInfo(isDirty, anyMocked, appliedCount)

	if (collapsed) {
		return (
			<DevMockFab
				drag={dragProps}
				summary={{
					hydrated,
					status: statusInfo.status,
					title: statusInfo.title,
					anyMocked,
					appliedCount,
				}}
				onClick={withClickGuard(() => setCollapsed(false))}
			/>
		)
	}

	return (
		<DevMockPanelExpanded
			drag={dragProps}
			header={{
				hydrated,
				status: statusInfo.status,
				label: statusInfo.label,
				title: statusInfo.title,
				isDirty,
				onReload: () => window.location.reload(),
				onReset: () => setSelections({}),
				onCollapse: () => setCollapsed(true),
			}}
			selections={selections}
			onSelectionsChange={setSelections}
		/>
	)
}
