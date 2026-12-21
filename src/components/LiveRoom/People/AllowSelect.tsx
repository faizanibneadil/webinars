import React from 'react'

import { panelStyles } from '../panelStyles'
import { type AllowChoice, choiceLabels } from './allowance'

/** Mic only / Camera only / Mic and camera. */
export function AllowSelect({
  id,
  name,
  value,
  disabled,
  onChange,
}: {
  id: string
  name: string
  value: AllowChoice
  disabled?: boolean
  onChange: (c: AllowChoice) => void
}) {
  return (
    <>
      <label className="sr-only" htmlFor={id}>
        What {name} may use
      </label>
      <select
        id={id}
        className={panelStyles.select}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value as AllowChoice)}
      >
        {(Object.keys(choiceLabels) as AllowChoice[]).map((c) => (
          <option key={c} value={c}>
            {choiceLabels[c]}
          </option>
        ))}
      </select>
    </>
  )
}
