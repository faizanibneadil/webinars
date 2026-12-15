import React from 'react'

/** Marigold count pill on a nav item; screen readers hear "3 waiting". */
export const NavCount = ({ n }: { n?: number }) =>
  n && n > 0 ? (
    <span className="count">
      <span aria-hidden>{n > 99 ? '99+' : n}</span>
      <span className="visually-hidden">, {n} waiting</span>
    </span>
  ) : null
