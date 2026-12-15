'use client'

import Link from 'next/link'
import React, { useCallback, useEffect, useId, useRef, useState } from 'react'

import { IconMore } from './icons'

type MenuProps = {
  /** Accessible name of the trigger button, e.g. "More actions for Algebra 1" */
  label: string
  children: React.ReactNode
  /** Trigger content; defaults to a three-dot icon */
  trigger?: React.ReactNode
  /** Trigger class; defaults to a small quiet icon button */
  triggerClassName?: string
  /** Open below (default) or above the trigger */
  placement?: 'bottom' | 'top'
  /** Align the menu to the trigger's end (default) or start edge */
  align?: 'start' | 'end'
  className?: string
}

const items = (list: HTMLElement | null) =>
  Array.from(
    list?.querySelectorAll<HTMLElement>('[role="menuitem"]:not([aria-disabled="true"])') ?? [],
  )

/**
 * Overflow menu: a button with aria-haspopup="menu" and a list of MenuItem children.
 * Keyboard: Enter/Space/ArrowDown opens and focuses the first item, arrows/Home/End move,
 * Esc closes and returns focus to the button, Tab closes. Clicking outside closes.
 */
export function Menu({
  label,
  children,
  trigger,
  triggerClassName = 'btn btn-quiet btn-icon btn-sm',
  placement = 'bottom',
  align = 'end',
  className = '',
}: MenuProps) {
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const focusLast = useRef(false)
  const id = useId()

  const close = useCallback((returnFocus: boolean) => {
    setOpen(false)
    if (returnFocus) buttonRef.current?.focus()
  }, [])

  useEffect(() => {
    if (!open) return
    const list = items(listRef.current)
    ;(focusLast.current ? list[list.length - 1] : list[0])?.focus()
    focusLast.current = false
    const onPointer = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) close(false)
    }
    document.addEventListener('pointerdown', onPointer)
    return () => document.removeEventListener('pointerdown', onPointer)
  }, [open, close])

  const onListKey = (e: React.KeyboardEvent) => {
    const list = items(listRef.current)
    const at = list.indexOf(document.activeElement as HTMLElement)
    const move = (i: number) => {
      e.preventDefault()
      list[(i + list.length) % list.length]?.focus()
    }
    if (e.key === 'ArrowDown') move(at + 1)
    else if (e.key === 'ArrowUp') move(at - 1)
    else if (e.key === 'Home') move(0)
    else if (e.key === 'End') move(list.length - 1)
    else if (e.key === 'Escape') {
      e.preventDefault()
      close(true)
    } else if (e.key === 'Tab') close(false)
  }

  return (
    <div className={`menu ${className}`} ref={rootRef}>
      <button
        ref={buttonRef}
        type="button"
        className={triggerClassName}
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => setOpen((o) => !o)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault()
            focusLast.current = e.key === 'ArrowUp'
            setOpen(true)
          }
        }}
      >
        {trigger ?? <IconMore />}
      </button>
      {open ? (
        <div
          ref={listRef}
          id={id}
          role="menu"
          aria-label={label}
          className={`menu-list is-${placement} is-${align}`}
          onKeyDown={onListKey}
          onClick={(e) => {
            if ((e.target as HTMLElement).closest('[role="menuitem"]')) close(false)
          }}
        >
          {children}
        </div>
      ) : null}
    </div>
  )
}

type MenuItemProps = {
  children: React.ReactNode
  /** Link target. Use `external` for pages outside the Next app (e.g. /admin). */
  href?: string
  external?: boolean
  onSelect?: () => void
  icon?: React.ReactNode
  danger?: boolean
  disabled?: boolean
}

/** One entry of a Menu: a link when `href` is set, otherwise a button. */
export function MenuItem({
  children,
  href,
  external,
  onSelect,
  icon,
  danger,
  disabled,
}: MenuItemProps) {
  const className = `menu-item${danger ? ' is-danger' : ''}`
  const content = (
    <>
      {icon}
      <span>{children}</span>
    </>
  )
  if (href && !disabled) {
    return external ? (
      // A full page load (e.g. the Payload admin has its own root layout)
      <a role="menuitem" tabIndex={-1} className={className} href={href}>
        {content}
      </a>
    ) : (
      <Link role="menuitem" tabIndex={-1} className={className} href={href}>
        {content}
      </Link>
    )
  }
  return (
    <button
      type="button"
      role="menuitem"
      tabIndex={-1}
      className={className}
      disabled={disabled}
      aria-disabled={disabled || undefined}
      onClick={onSelect}
    >
      {content}
    </button>
  )
}

export const MenuSeparator = () => <div role="separator" className="menu-sep" />

/** Non-interactive heading inside a menu (e.g. the signed-in user's name). */
export const MenuLabel = ({ children }: { children: React.ReactNode }) => (
  <div role="presentation" className="menu-label">
    {children}
  </div>
)
