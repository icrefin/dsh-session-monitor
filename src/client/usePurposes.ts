/**
 * Follow the model-written purpose of a shell command in the flow view.
 *
 * A flow card draws the same view as the `dsh-session-progress` panel, so it asks
 * the same host route for the same phrases: one batch per card, cached by
 * command and language for the page's lifetime, and one call per distinct
 * command on the host (`dsh-session-progress` keeps the cache, including a hashed
 * on-disk one, so the two plugins never pay twice for the same command).
 *
 * **The route is the Session's own.** The card sends the provider and model its
 * composer shows for that Session, and the host describes on exactly that pair —
 * there is no configured substitute, no first-advertised provider and no default
 * model to fall back to. A card whose Session exposes no route keeps the local
 * phrase from {@link bashPurposeHint}: it never buys a call on a model the user
 * did not choose.
 *
 * The route exists only while `dsh-session-progress` is also installed (that
 * plugin owns the host half). Without it the request 404s once and the page
 * stops asking; the local phrases still never print the command.
 *
 * @module dsh-session-monitor/client/usePurposes
 */

import { useCallback, useEffect, useMemo, useState } from 'react'
import { normalizeCommandText } from './flowProgress.ts'
import type { PurposeOf } from './flowTitles.ts'

/** The purpose route `dsh-session-progress` serves (documented companion plugin). */
const PURPOSES_API = 'api/dsh-session-progress/purposes'

/** Most commands one request may carry, matching the host's contract. */
const MAX_PURPOSE_COMMANDS = 300

/** Largest command text one request carries; JSON escaping keeps it under 64 KiB. */
const REQUEST_CHARS = 24_000

/** Client-side deadline for one batch. */
const FETCH_TIMEOUT_MS = 15_000

/** One provider/model pair, as the Session records it. */
export interface PurposeRouteLike {
  readonly provider: string
  readonly model: string
}

/** The Session a card shows and the route it uses. */
export interface PurposeContextLike {
  /** Owning Session; the host ties the route to it. */
  readonly sessionId: string
  /** That Session's provider/model, from the model directory the composer reads. */
  readonly route?: PurposeRouteLike | undefined
}

/** Cache key of one command in one language. */
function keyOf(command: string, lang: string): string {
  return `${lang}\u0000${command}`
}

/** Phrases this page load has already received. */
const purposes = new Map<string, string>()

/** Commands this page load has already asked about, answered or not. */
const attempted = new Set<string>()

/** Mounted flow views to re-render when a batch lands. */
const listeners = new Set<() => void>()

/** Set once the companion route answered 404: the host half is not installed. */
let unavailable = false

/**
 * Read the cached phrase for one command, when this page has it.
 * @param command - the normalized command, or undefined.
 * @param lang - phrase language.
 * @returns the phrase, or undefined.
 */
function cached(command: string | undefined, lang: string): string | undefined {
  if (command === undefined) return undefined
  return purposes.get(keyOf(command, lang))
}

/** Re-render every mounted flow view with the current cache. */
function notify(): void {
  for (const listener of listeners) {
    try {
      listener()
    } catch {
      // A retired card is not a reason to stop notifying the others.
    }
  }
}

/**
 * Pick the commands worth sending: distinct, newest first, bounded by count and
 * total characters.
 *
 * @param commands - the view's commands, oldest first.
 * @returns the selected commands, oldest first, matching the host's newest-first
 *   budget order.
 */
export function selectRequestCommands(commands: readonly string[]): string[] {
  const seen = new Set<string>()
  const newestFirst: string[] = []
  let chars = 0
  for (let index = commands.length - 1; index >= 0; index -= 1) {
    if (newestFirst.length >= MAX_PURPOSE_COMMANDS) break
    const normalized = normalizeCommandText(commands[index] ?? '')
    if (normalized === '' || seen.has(normalized)) continue
    if (chars + normalized.length > REQUEST_CHARS) break
    seen.add(normalized)
    newestFirst.push(normalized)
    chars += normalized.length
  }
  newestFirst.reverse()
  return newestFirst
}

/**
 * Ask the companion host route for the phrases this page does not have yet.
 *
 * @param commands - the view's commands, oldest first.
 * @param lang - requested phrase language.
 * @param context - the owning Session and its route.
 */
async function requestPurposes(
  commands: readonly string[],
  lang: string,
  context: PurposeContextLike,
): Promise<void> {
  if (unavailable) return
  const fresh: string[] = []
  for (const command of selectRequestCommands(commands)) {
    const key = keyOf(command, lang)
    if (purposes.has(key) || attempted.has(key)) continue
    fresh.push(command)
  }
  if (fresh.length === 0) return
  for (const command of fresh) attempted.add(keyOf(command, lang))
  try {
    const timeout =
      typeof AbortSignal.timeout === 'function' ? AbortSignal.timeout(FETCH_TIMEOUT_MS) : undefined
    const response = await fetch(PURPOSES_API, {
      method: 'POST',
      headers: { accept: 'application/json', 'content-type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({
        commands: fresh,
        lang,
        sessionId: context.sessionId,
        route: context.route,
      }),
      signal: timeout,
    })
    if (response.status === 404 || response.status === 405) {
      // The companion plugin is not installed; keep the local phrases and stop.
      unavailable = true
      return
    }
    if (!response.ok) return
    const payload = (await response.json()) as { purposes?: readonly unknown[] }
    if (!Array.isArray(payload.purposes)) return
    let changed = false
    for (let index = 0; index < fresh.length; index += 1) {
      const command = fresh[index]
      const phrase = payload.purposes[index]
      if (command === undefined || typeof phrase !== 'string' || phrase === '') continue
      purposes.set(keyOf(command, lang), phrase)
      changed = true
    }
    if (changed) notify()
  } catch {
    // The local phrase remains; the next page load may try again.
  }
}

/**
 * Follow the host's descriptions for the commands a flow view shows.
 *
 * @param commands - the commands the view shows, oldest first.
 * @param locale - active locale id; the request asks for phrases in it.
 * @param context - the owning Session and its route. Both must be present.
 * @returns a lookup for one command's description, when one has arrived.
 */
export function useCommandPurposes(
  commands: readonly string[],
  locale: string,
  context: PurposeContextLike | undefined,
): PurposeOf {
  const lang = locale.toLowerCase().startsWith('zh') ? 'zh' : 'en'
  const [revision, setRevision] = useState(0)

  const signature = useMemo(() => {
    const seen = new Set<string>()
    const kept: string[] = []
    for (const command of commands) {
      const normalized = normalizeCommandText(command)
      if (normalized === '' || seen.has(normalized)) continue
      seen.add(normalized)
      kept.push(normalized)
    }
    return kept.join('\n')
  }, [commands])
  const unique = useMemo(() => (signature === '' ? [] : signature.split('\n')), [signature])

  const sessionId = context?.sessionId ?? ''
  const routeProvider = context?.route?.provider ?? ''
  const routeModel = context?.route?.model ?? ''
  const routable = sessionId !== '' && routeProvider !== '' && routeModel !== ''

  useEffect(() => {
    if (!routable || signature === '') return
    let active = true
    const listener = (): void => {
      if (active) setRevision((value) => value + 1)
    }
    listeners.add(listener)
    void requestPurposes(unique, lang, {
      sessionId,
      route: { provider: routeProvider, model: routeModel },
    })
    return () => {
      active = false
      listeners.delete(listener)
    }
  }, [lang, routable, signature, sessionId, routeProvider, routeModel])

  return useCallback(
    (command: string | undefined): string | undefined => cached(command, lang),
    // `revision` is the re-render trigger; the cache itself is module state.
    [lang, revision],
  )
}