/**
 * Every class the components render has a rule in the stylesheet.
 *
 * A typo in a `className` is invisible to the typechecker and to every
 * behavioural test: the page mounts, the text is right, and the card silently
 * loses its layout. Since this build could not be checked visually, this guard
 * is the substitute for "does the styling actually apply".
 *
 * @module dsh-session-monitor/test/styles
 */

import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { PANEL_CSS, STYLE_ID } from '../src/client/styles.ts'

const clientDir = fileURLToPath(new URL('../src/client/', import.meta.url))
const sources = readdirSync(clientDir)
  .filter((name) => name.endsWith('.tsx'))
  .map((name) => ({ name, text: readFileSync(`${clientDir}${name}`, 'utf8') }))

/** Collect every plugin class token (`dsm-`, `dsf-`) from literal `className` attributes. */
function usedClasses(): Map<string, string> {
  const used = new Map<string, string>()
  for (const source of sources) {
    for (const match of source.text.matchAll(/className="([^"]+)"/g)) {
      for (const token of (match[1] ?? '').split(/\s+/)) {
        if (token.startsWith('dsm-') || token.startsWith('dsf-')) used.set(token, source.name)
      }
    }
  }
  return used
}

describe('stylesheet', () => {
  it('defines a rule for every class the components render', () => {
    const used = usedClasses()
    expect(used.size).toBeGreaterThan(20)
    const missing = [...used].filter(([token]) => !PANEL_CSS.includes(`.${token}`))
    expect(missing.map(([token, file]) => `${file}: .${token}`)).toEqual([])
  })

  it('uses theme tokens instead of literal colours', () => {
    const declarations = PANEL_CSS.match(/[a-z-]+:[^;}{]+;/g) ?? []
    const literal = declarations.filter((rule) => /#[0-9a-fA-F]{3,8}\b/.test(rule))
    // The only permitted literal is a neutral fallback inside var(--token, #...).
    expect(literal.filter((rule) => !rule.includes('var('))).toEqual([])
  })

  it('sizes every transcript length from the toolbar font-size control', () => {
    // One base per surface: the toolbar's Font size stepper writes --dsm-fs on
    // the page root, and every text length below it is a fraction of that one
    // value. The panel owns this choice; it never reads the harness token.
    expect(PANEL_CSS).toMatch(/\.dsm-page\{--dsm-fs:14px;/)
    expect(PANEL_CSS).not.toContain('--dsh-content-font-size')
    expect(PANEL_CSS).toMatch(/\.dsm-page\{[^}]*font-size:var\(--dsm-fs\)/)
    expect(PANEL_CSS).toMatch(/\.dsm-user\{[^}]*font-size:var\(--dsm-fs\)/)
    expect(PANEL_CSS).toMatch(/\.dsm-assistant\{[^}]*font-size:var\(--dsm-fs\)/)
    expect(PANEL_CSS).toMatch(/\.dsm-tool\{[^}]*font-size:calc\(var\(--dsm-fs\)/)
    expect(PANEL_CSS).toMatch(/\.dsm-modeBtn\{[^}]*font-size:calc\(var\(--dsm-fs\)/)
    // No rule may pin text back to a literal pixel size.
    expect(PANEL_CSS).not.toMatch(/font-size:\d/)
  })

  it('sizes the progress view from the same toolbar choice', () => {
    // The ported view is denser than the page, so it keeps its 12.5/14 ratio,
    // applied to the page's own base instead of a literal pixel size.
    expect(PANEL_CSS).toMatch(/\.dsf-root\{[^}]*--dsf-fs:calc\(var\(--dsm-fs,14px\) \* \.893\)/)
    expect(PANEL_CSS).toMatch(/\.dsf-root\{[^}]*font-size:var\(--dsf-fs\)/)
    expect(PANEL_CSS).toMatch(/\.dsf-status\{[^}]*font-size:calc\(var\(--dsf-fs\)/)
    expect(PANEL_CSS).toMatch(/\.dsf-stepTitle\{[^}]*font-size:calc\(var\(--dsf-fs\)/)
    expect(PANEL_CSS).toMatch(/\.dsf-foot\{[^}]*font-size:calc\(var\(--dsf-fs\)/)
  })

  it('sizes the session card head from the same toolbar choice', () => {
    // One source of truth on the card: the title is the panel size plus 4px,
    // and the head's second line is exactly 1.5x smaller than that title.
    expect(PANEL_CSS).toMatch(/\.dsm-card\{[^}]*--dsm-card-title-size:calc\(var\(--dsm-fs\) \+ 4px\)/)
    expect(PANEL_CSS).toMatch(/\.dsm-card\{[^}]*--dsm-card-sub-size:calc\(var\(--dsm-card-title-size\) \/ 1\.5\)/)
    expect(PANEL_CSS).toMatch(/\.dsm-cardTitle\{[^}]*font-size:var\(--dsm-card-title-size\)/)
    expect(PANEL_CSS).toMatch(/\.dsm-cardOpen\{[^}]*font-size:var\(--dsm-card-title-size\)/)
    expect(PANEL_CSS).toMatch(/\.dsm-cardSub\{[^}]*font-size:var\(--dsm-card-sub-size\)/)
    // No narrow-card override may pin the head back to a literal size.
    expect(PANEL_CSS).not.toMatch(/\.dsm-cardTitle\{font-size:\d/)
  })

  it('keeps the usage readout on the same text colour as the selects', () => {
    expect(PANEL_CSS).toMatch(/\.dsm-usage\{[^}]*color:var\(--dsw-alias-label-secondary\)/)
  })

  it('paints the finished-run reminder in the success colour', () => {
    expect(PANEL_CSS).toMatch(/\.dsm-dot\[data-state=completed\]\{[^}]*var\(--dsw-alias-state-success-primary\)/)
  })

  it('draws the flow view with its own class prefix', () => {
    // The embedded progress view keeps `dsf-` classes, so the original plugin's
    // `dsp-` stylesheet cannot reach into a monitor card when both are enabled.
    expect(PANEL_CSS).toContain('.dsf-root')
    expect(PANEL_CSS).toContain('.dsf-step')
    expect(PANEL_CSS).not.toContain('.dsp-')
  })

  it('injects under one stable, plugin-owned tag id', () => {
    expect(STYLE_ID).toBe('dsh-session-monitor-style')
    expect(PANEL_CSS).toContain('.dsm-page')
    expect(PANEL_CSS).toContain('.dsm-card')
    expect(PANEL_CSS).not.toContain("'")
  })
})