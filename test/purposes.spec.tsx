// @vitest-environment jsdom
/**
 * The flow view's command descriptions, and the route they are allowed to use.
 *
 * The monitor asks the companion `dsh-session-progress` host route for phrases.
 * What this test pins is the routing rule the feature exists for: the request
 * carries **that card's** Session and the provider/model its composer shows, and
 * a card without a route asks nothing at all. There is no fallback route.
 *
 * @module dsh-session-monitor/test/purposes
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react-dom/test-utils'
import { createRoot, type Root } from 'react-dom/client'
import { renderToStaticMarkup } from 'react-dom/server'
import { FlowView } from '../src/client/FlowView.tsx'
import { en, type MonitorKey } from '../src/client/locales.ts'
import type { EventEntryLike } from '../src/client/types.ts'
import type { PurposeContextLike } from '../src/client/usePurposes.ts'

declare global {
  /** React asks the host to flag an act-enabled test environment. */
  // eslint-disable-next-line no-var
  var IS_REACT_ACT_ENVIRONMENT: boolean
}

globalThis.IS_REACT_ACT_ENVIRONMENT = true

/** Translate one key through the real English dictionary. */
function t(key: MonitorKey, params?: Record<string, string | number>): string {
  const template = en[key]
  if (params === undefined) return template
  return template.replace(/\{(\w+)\}/g, (match, name: string) =>
    name in params ? String(params[name]) : match,
  )
}

/** One shell step the flow view needs a phrase for. */
function shellEntries(command: string): EventEntryLike[] {
  return [
  { type: 'durable', event: { type: 'user/message', seq: 1, time: 1_000, data: {
    id: 'm1', content: [{ type: 'text', text: 'Run the tests' }], source: { kind: 'user' },
  } } },
  { type: 'durable', event: { type: 'step/start', seq: 2, time: 2_000, data: { turn: 1, step: 1 } } },
  { type: 'durable', event: { type: 'tool/call', seq: 3, time: 3_000, data: {
    callId: 'c1', name: 'bash', arguments: JSON.stringify({ command }),
  } } },
  { type: 'durable', event: { type: 'tool/result', seq: 4, time: 4_000, data: {
    toolCallId: 'c1', message: { isError: false },
  } } },
  { type: 'durable', event: { type: 'step/end', seq: 5, time: 5_000, data: { turn: 1, step: 1 } } },
  { type: 'durable', event: { type: 'turn/end', seq: 6, time: 6_000, data: { turn: 1, reason: 'completed' } } },
  ]
}

let container: HTMLDivElement
let root: Root | undefined

beforeEach(() => {
  container = document.createElement('div')
  root = undefined
  vi.resetModules()
})

afterEach(() => {
  if (root !== undefined) act(() => root?.unmount())
  root = undefined
  vi.restoreAllMocks()
})

/**
 * Mount the flow view and wait for one describing batch to settle.
 * @param route - the provider/model the card's Session uses.
 * @returns the rendered text.
 */
async function mountFlow(
  route: { provider: string; model: string } | undefined,
  command: string,
): Promise<string> {
  root = createRoot(container)
  await act(async () => {
    root?.render(
      <FlowView
        t={t}
        sessionId="session-1"
        localeOf={() => 'en'}
        modelRoute={route}
        entries={shellEntries(command)}
        running={false}
        pending={undefined}
        opening={false}
        failed={false}
      />,
    )
  })
  await act(async () => {})
  return container.textContent ?? ''
}

describe('flow view purposes', () => {
  it('asks for a phrase on the Session’s own provider/model', async () => {
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => new Response(
      JSON.stringify({ purposes: ['run the test suite'], analyzed: 1 }),
      { status: 200, headers: { 'content-type': 'application/json' } },
    ))
    vi.stubGlobal('fetch', fetchMock)
    const text = await mountFlow({ provider: 'zenosic-gateway', model: 'deepseek-v4.1-flash-1017' }, 'pnpm test')
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const init = fetchMock.mock.calls[0]?.[1]
    const body = JSON.parse(String(init?.body)) as {
      sessionId?: string
      route?: { provider?: string; model?: string }
    }
    expect(body.sessionId).toBe('session-1')
    expect(body.route).toEqual({ provider: 'zenosic-gateway', model: 'deepseek-v4.1-flash-1017' })
    expect(text).toContain('Run the test suite')
  })

  it('never asks without a Session route, and keeps the local phrase', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    const text = await mountFlow(undefined, 'cargo build')
    expect(fetchMock).not.toHaveBeenCalled()
    expect(text).toContain('Building the project')
  })

  it('stops asking once the companion host route is absent', async () => {
    const fetchMock = vi.fn(async () => new Response('{"error":"not found"}', { status: 404 }))
    vi.stubGlobal('fetch', fetchMock)
    const identity: PurposeContextLike = {
      sessionId: 'session-1',
      route: { provider: 'p', model: 'm' },
    }
    const { useCommandPurposes } = await import('../src/client/usePurposes.ts')
    function Probe(): JSX.Element {
      const purposeOf = useCommandPurposes(['pnpm test'], 'en', identity)
      return <span>{purposeOf('pnpm test') ?? 'local'}</span>
    }
    root = createRoot(container)
    await act(async () => {
      root?.render(<Probe />)
    })
    await act(async () => {})
    expect(container.textContent).toBe('local')
    expect(fetchMock).toHaveBeenCalledTimes(1)
    // The flag is module state: a second mount this page does not ask again.
    await act(async () => {
      root?.render(<Probe />)
    })
    await act(async () => {})
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})

describe('FlowView markup without a describing route', () => {
  it('renders the local phrase, never the command', () => {
    const markup = renderToStaticMarkup(
      <FlowView
        t={t}
        entries={shellEntries('rg --files')}
        running={false}
        pending={undefined}
        opening={false}
        failed={false}
      />,
    )
    expect(markup).toContain('Searching the code')
    expect(markup).not.toContain('rg --files')
  })
})
