/**
 * The toolbar's font-size stepper: one number that sets how large every card
 * reads, raised and lowered one pixel at a time inside a fixed range.
 *
 * The monitor owns this choice. It sits beside **Cards** and **Per row** and
 * writes the page's `--dsm-fs` custom property, so the toolbar, the transcript
 * and the embedded Progress view all scale from it together. It is deliberately
 * separate from the harness's own content-font setting: enlarging this panel
 * never enlarges the conversation in the centre column.
 *
 * Like the card budget, the field is editable and owns a draft, so a half-typed
 * number never reaches the store; the value clamps before it reports, and the
 * store clamps again on its own.
 *
 * @module dsh-session-monitor/client/FontSizeControl
 */

import { useCallback, useEffect, useState, type ReactElement } from 'react'
import type { MonitorTranslate } from './locales.ts'
import { clampFontSize, MAX_FONT_SIZE, MIN_FONT_SIZE } from './model.ts'

/** Props of the font-size stepper. */
export interface FontSizeControlProps {
  /** Bound translate seat. */
  readonly t: MonitorTranslate
  /** The size the panel uses now, in pixels. */
  readonly value: number
  /** Receive a new size, already inside the supported range. */
  readonly onChange: (value: number) => void
}

/** Id of the number field, so the visible label can name it. */
const INPUT_ID = 'dsm-font-size'

/**
 * Render the font-size stepper.
 * @param props - translate seat, current size and the change callback.
 * @returns the stepper control.
 */
export function FontSizeControl({ t, value, onChange }: FontSizeControlProps): ReactElement {
  const [draft, setDraft] = useState<string>(() => String(value))

  useEffect(() => {
    setDraft(String(value))
  }, [value])

  const step = useCallback(
    (delta: number): void => {
      onChange(clampFontSize(value + delta))
    },
    [onChange, value],
  )

  return (
    <div className="dsm-budget">
      <label className="dsm-budgetLabel" htmlFor={INPUT_ID}>
        {t('fontSize')}
      </label>
      <div className="dsm-stepper" role="group" aria-label={t('fontSize')}>
        <button
          type="button"
          className="dsm-stepperBtn"
          aria-label={t('smallerFont')}
          title={t('smallerFont')}
          disabled={value <= MIN_FONT_SIZE}
          onClick={() => step(-1)}
        >
          −
        </button>
        <input
          id={INPUT_ID}
          className="dsm-stepperValue"
          type="number"
          inputMode="numeric"
          min={MIN_FONT_SIZE}
          max={MAX_FONT_SIZE}
          step={1}
          value={draft}
          aria-label={t('fontSize')}
          onChange={(event) => {
            const raw = event.target.value
            setDraft(raw)
            const parsed = Number(raw)
            if (
              raw.trim() !== '' &&
              Number.isInteger(parsed) &&
              parsed >= MIN_FONT_SIZE &&
              parsed <= MAX_FONT_SIZE
            ) {
              onChange(parsed)
            }
          }}
          onBlur={() => {
            const parsed = Math.trunc(Number(draft))
            if (draft.trim() === '' || !Number.isFinite(parsed)) {
              setDraft(String(value))
              return
            }
            const next = clampFontSize(parsed)
            setDraft(String(next))
            onChange(next)
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter') event.currentTarget.blur()
          }}
        />
        <button
          type="button"
          className="dsm-stepperBtn"
          aria-label={t('largerFont')}
          title={t('largerFont')}
          disabled={value >= MAX_FONT_SIZE}
          onClick={() => step(1)}
        >
          +
        </button>
      </div>
    </div>
  )
}
