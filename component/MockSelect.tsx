'use client'

import classNames from 'classnames'
import { JSX, useEffect, useRef, useState, type CSSProperties } from 'react'
import styles from './MockSelect.module.scss'

export interface IMockSelectOption {
	value: string
	label: string
}

interface IMockSelectProps {
	value: string
	onChange: (value: string) => void
	options: IMockSelectOption[]
	disabled?: boolean
	className?: string
	mono?: boolean
}

const DROPDOWN_MAX_HEIGHT = 160

export const MockSelect = ({ value, onChange, options, disabled, className, mono }: IMockSelectProps): JSX.Element => {
	const [open, setOpen] = useState(false)
	const [dropdownStyle, setDropdownStyle] = useState<CSSProperties>({})
	const triggerRef = useRef<HTMLButtonElement>(null)
	const containerRef = useRef<HTMLDivElement>(null)

	const selectedLabel = options.find(o => o.value === value)?.label ?? ''

	const openDropdown = (): void => {
		if (!triggerRef.current) return
		const rect = triggerRef.current.getBoundingClientRect()
		const spaceBelow = window.innerHeight - rect.bottom
		const openUpward = spaceBelow < DROPDOWN_MAX_HEIGHT && rect.top > spaceBelow

		const style: CSSProperties = { position: 'fixed', left: rect.left, width: rect.width, zIndex: 10000 }
		if (openUpward) {
			style.bottom = window.innerHeight - rect.top + 2
		} else {
			style.top = rect.bottom + 2
		}
		setDropdownStyle(style)
		setOpen(true)
	}

	const handleTriggerClick = (): void => {
		if (open) {
			setOpen(false)
		} else {
			openDropdown()
		}
	}

	useEffect(() => {
		if (!open) return
		const handleClickOutside = (e: MouseEvent): void => {
			if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
				setOpen(false)
			}
		}
		const handleScroll = (): void => setOpen(false)
		document.addEventListener('mousedown', handleClickOutside)
		document.addEventListener('scroll', handleScroll, { capture: true })
		return () => {
			document.removeEventListener('mousedown', handleClickOutside)
			document.removeEventListener('scroll', handleScroll, { capture: true })
		}
	}, [open])

	const handleSelect = (optionValue: string): void => {
		onChange(optionValue)
		setOpen(false)
	}

	return (
		<div ref={containerRef} className={classNames(styles['container'], className, disabled && styles['disabled'])}>
			<button
				ref={triggerRef}
				type='button'
				className={classNames(styles['trigger'], mono && styles['mono'])}
				disabled={disabled}
				onClick={handleTriggerClick}
			>
				<span className={styles['triggerLabel']}>{selectedLabel || ' '}</span>
				<span className={styles['arrow']}>▾</span>
			</button>
			{open && (
				<ul role='listbox' className={classNames(styles['dropdown'], mono && styles['mono'])} style={dropdownStyle}>
					{options.map(option => (
						<li
							key={option.value}
							role='option'
							aria-selected={option.value === value}
							className={classNames(styles['option'], option.value === value && styles['selected'])}
							onClick={() => handleSelect(option.value)}
						>
							{option.label}
						</li>
					))}
				</ul>
			)}
		</div>
	)
}
