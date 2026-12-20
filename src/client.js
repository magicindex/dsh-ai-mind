'use strict'

const React = require('react')
const { useEffect, useMemo, useRef, useState } = React
const h = React.createElement

const TAB_ID = 'dsh-ai-mind:mind'
const STYLE_ID = 'dsh-ai-mind-style'
const PLUGIN_VERSION = typeof AI_MIND_VERSION === 'string' ? AI_MIND_VERSION : 'dev'
const CLOSED_SESSIONS = new Set()
const AUTO_OPENED = new Set()

const ICONS = {
  spark: ['M12 2.8l1.9 5.4 5.4 1.9-5.4 1.9L12 17.4l-1.9-5.4L4.7 10l5.4-1.9z', 'M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z'],
  goal: ['M12 21a9 9 0 100-18 9 9 0 000 18z', 'M12 15a3 3 0 100-6 3 3 0 000 6z', 'M12 3v2', 'M12 19v2', 'M3 12h2', 'M19 12h2'],
  think: ['M9.5 4.5a4 4 0 00-4 4c0 .8.2 1.5.7 2.1A4.5 4.5 0 009 18h1', 'M14.5 4.5a4 4 0 014 4c0 .8-.2 1.5-.7 2.1A4.5 4.5 0 0115 18h-1', 'M9 8h6', 'M9 12h6', 'M10 16h4'],
  terminal: ['M4 5h16v14H4z', 'M8 10l2.5 2L8 14', 'M13 14h3'],
  file: ['M6 3h8l4 4v14H6z', 'M14 3v5h4'],
  edit: ['M4 20h4l10-10-4-4L4 16z', 'M13 6l4 4'],
  search: ['M11 4a7 7 0 100 14 7 7 0 000-14z', 'M16.5 16.5L21 21'],
  web: ['M12 3a9 9 0 100 18 9 9 0 000-18z', 'M3 12h18', 'M12 3c2.5 2.7 4 5.7 4 9s-1.5 6.3-4 9c-2.5-2.7-4-5.7-4-9s1.5-6.3 4-9z'],
  check: ['M4 12.5l5 5L20 6.5'],
  agent: ['M12 3v3', 'M5 8h14v10H5z', 'M9 12h.01', 'M15 12h.01', 'M9 18v3', 'M15 18v3'],
  flow: ['M5 4h5v5H5z', 'M14 15h5v5h-5z', 'M7.5 9v3a3 3 0 003 3h6'],
  job: ['M4 6h16v12H4z', 'M8 6V4h8v2', 'M4 11h16'],
  skill: ['M12 3l2.2 4.6L19 8.5l-3.5 3.6.8 5-4.3-2.4-4.3 2.4.8-5L5 8.5l4.8-.9z'],
  zip: ['M6 3h12v18H6z', 'M12 3v4', 'M10.5 7h3', 'M10.5 10h3', 'M10.5 13h3', 'M11 16h2v3h-2z'],
  present: ['M4 4h16v12H4z', 'M12 16v5', 'M8 21h8'],
  panel: ['M3 5h18v14H3z', 'M15 5v14'],
  chat: ['M4 5h16v11H9l-5 5z'],
  tool: ['M14.5 6.5a4 4 0 01-5 5L5 16l3 3 4.5-4.5a4 4 0 015-5l-2-2z'],
  image: ['M4 5h16v14H4z', 'M8 11a1.5 1.5 0 100-3 1.5 1.5 0 000 3z', 'M4 16l5-5 4 4 3-3 4 4'],
  code: ['M8 8l-4 4 4 4', 'M16 8l4 4-4 4', 'M13 5l-2 14'],
  ask: ['M12 21a9 9 0 100-18 9 9 0 000 18z', 'M9.5 9a2.5 2.5 0 115 0c0 2-2.5 2-2.5 4', 'M12 17h.01'],
  pause: ['M9 5v14', 'M15 5v14'],
  sun: ['M12 8a4 4 0 100 8 4 4 0 000-8z', 'M12 2v2', 'M12 20v2', 'M2 12h2', 'M20 12h2', 'M4.9 4.9l1.4 1.4', 'M17.7 17.7l1.4 1.4', 'M19.1 4.9l-1.4 1.4', 'M6.3 17.7l-1.4 1.4'],
  moon: ['M20 14.5A8.5 8.5 0 019.5 4 7 7 0 1020 14.5z'],
  star: ['M12 3.5l2.6 5.3 5.9.9-4.3 4.2 1 5.8-5.2-2.8-5.2 2.8 1-5.8L3.5 9.7l5.9-.9z'],
  wallet: ['M4 7h16v12H4z', 'M4 10h16', 'M15 14h3v3h-3z'],
  gear: [
    'M12 15a3 3 0 100-6 3 3 0 000 6z',
    'M19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 01-2.83 2.83l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 01-4 0v-.09a1.65 1.65 0 00-1-1.51 1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 01-2.83-2.83l.06-.06a1.65 1.65 0 00.33-1.82 1.65 1.65 0 00-1.51-1H3a2 2 0 010-4h.09a1.65 1.65 0 001.51-1 1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 012.83-2.83l.06.06a1.65 1.65 0 001.82.33H9a1.65 1.65 0 001-1.51V3a2 2 0 014 0v.09a1.65 1.65 0 001 1.51 1.65 1.65 0 001.82-.33l.06-.06a2 2 0 012.83 2.83l-.06.06a1.65 1.65 0 00-.33 1.82V9a1.65 1.65 0 001.51 1H21a2 2 0 010 4h-.09a1.65 1.65 0 00-1.51 1z',
  ],
  back: ['M15 5l-7 7 7 7'],
}

const BALANCE_PATH = 'dsh-ai-mind/balance'
const LATENCY_PATH = 'dsh-ai-mind/latency'
const FAVORITES_PATH = 'dsh-ai-mind/favorites'
const FAVORITES_CHANGED_EVENT = 'dsh-ai-mind:favorites-changed'
const FAVORITE_SELECTION_TARGET = 'ai-mind-selection'
const FAVORITE_INTERACTION_ID = 'ai-mind-favorite'
const FAVORITE_SOURCE_LABELS = {
  user: '用户消息',
  steering: '用户消息',
  'assistant-step': '助手回复',
  'tool-call': '工具调用',
  'turn-process': '过程',
  'turn-tail': '轮次',
  'turn-trigger': '轮次',
}
const TOP_UP_URL = 'https://platform.deepseek.com/top_up'
const BALANCE_REFRESH_MS = 60_000
const LATENCY_PROBE_MS = 30_000
let balanceCache = null
let balanceRequest = null

const PHASE_ICON = {
  idle: 'spark',
  waiting: 'spark',
  thinking: 'think',
  writing: 'chat',
  acting: 'terminal',
  done: 'check',
  error: 'ask',
}

function cx(...parts) {
  return parts.filter(Boolean).join(' ')
}

function fmtDuration(ms) {
  const total = Math.max(0, Math.floor((Number(ms) || 0) / 1000))
  if (total < 60) return `${total}s`
  const minutes = Math.floor(total / 60)
  const seconds = total % 60
  if (minutes < 60) return `${minutes}:${String(seconds).padStart(2, '0')}`
  const hours = Math.floor(minutes / 60)
  return `${hours}:${String(minutes % 60).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
}

function fmtLatency(ms) {
  const value = Math.max(0, Math.round(Number(ms) || 0))
  if (!value) return '—'
  if (value < 1000) return `${value}ms`
  return `${(value / 1000).toFixed(value < 10_000 ? 1 : 0)}s`
}

function fmtClock(ms) {
  const n = Number(ms)
  if (!n) return ''
  const d = new Date(n)
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}`
}

function fmtTokens(value) {
  const n = Number(value) || 0
  if (!n) return '—'
  if (n < 1000) return String(n)
  if (n < 1_000_000) return `${(n / 1000).toFixed(n < 10_000 ? 1 : 0)}k`
  return `${(n / 1_000_000).toFixed(1)}m`
}

function truncate(text, max) {
  const value = String(text ?? '')
  return value.length > max ? `${value.slice(0, max - 1)}…` : value
}

function Icon({ name, size = 14, className }) {
  const paths = ICONS[name] || ICONS.tool
  return h(
    'svg',
    {
      className: cx('aim-icon', className),
      width: size,
      height: size,
      viewBox: '0 0 24 24',
      fill: 'none',
      stroke: 'currentColor',
      strokeWidth: 1.6,
      strokeLinecap: 'round',
      strokeLinejoin: 'round',
      'aria-hidden': 'true',
    },
    paths.map((d, index) => h('path', { key: index, d })),
  )
}

function Orb({ name, size = 'md' }) {
  return h(
    'div',
    { className: cx('aim-orb', `aim-orb-${size}`) },
    h('span', { className: 'aim-orb-halo' }),
    h('span', { className: 'aim-orb-core' }),
    h('span', { className: 'aim-orb-glyph' }, h(Icon, { name, size: size === 'lg' ? 20 : 15 })),
  )
}

function SectionHead({ icon, title, hint, live, right }) {
  return h(
    'div',
    { className: 'aim-sec-head' },
    h('span', { className: 'aim-sec-icon' }, h(Icon, { name: icon, size: 13 })),
    h('span', { className: 'aim-sec-title' }, title),
    hint ? h('span', { className: 'aim-sec-hint' }, hint) : null,
    live ? h('span', { className: 'aim-sec-live' }, h('i'), 'STREAM') : null,
    right || null,
  )
}

const THEME_KEY = 'dsh-ai-mind:theme'

function detectTheme() {
  try {
    return document.body?.hasAttribute('data-ds-dark-theme') ? 'dark' : 'light'
  } catch {
    return 'light'
  }
}

function readTheme() {
  try {
    const stored = localStorage.getItem(THEME_KEY)
    if (stored === 'light' || stored === 'dark') return { mode: stored, explicit: true }
  } catch {
    // private mode / storage disabled
  }
  return { mode: detectTheme(), explicit: false }
}

function useAimTheme() {
  const [state, setState] = useState(readTheme)

  useEffect(() => {
    if (state.explicit) return undefined
    const body = document.body
    if (!body) return undefined
    const observer = new MutationObserver(() => {
      setState({ mode: detectTheme(), explicit: false })
    })
    observer.observe(body, { attributes: true, attributeFilter: ['data-ds-dark-theme'] })
    return () => observer.disconnect()
  }, [state.explicit])

  const toggle = () => {
    setState((previous) => {
      const mode = previous.mode === 'light' ? 'dark' : 'light'
      try {
        localStorage.setItem(THEME_KEY, mode)
      } catch {
        // keep the in-memory choice
      }
      return { mode, explicit: true }
    })
  }

  return { mode: state.mode, toggle }
}

// 380px is the compact single-column width. The 品型 (two-column bento) preset
// is 640px. The right dock is DSH's and defaults to 45% of the frame, so every
// 心流 open is pinned to the configured width.
const PANEL_SINGLE_WIDTH = 380
const PANEL_DOUBLE_WIDTH = 640
// The board stacks until its content box passes 460px, so a panel up to 484px
// is still single-column; the quick switch follows the actual layout.
const PANEL_SINGLE_LIMIT = 484
const WIDTH_FLOOR = PANEL_SINGLE_WIDTH

// Per-browser preferences. They belong to the panel, not to a session, so a
// localStorage record is enough and the host needs no extra settings route.
const SETTINGS_KEY = 'dsh-ai-mind:settings'
const PROBE_MIN_SECONDS = 10
const PROBE_MAX_SECONDS = 600
const PANEL_MIN_WIDTH = 320
const PANEL_MAX_WIDTH = 960
const AIM_DEFAULTS = { probe: true, probeSeconds: 30, width: WIDTH_FLOOR }
const SEARCH_HIGHLIGHT = 'dsh-ai-mind-search'
const SEARCH_NODE_KINDS = {
  input: 'input-message',
  assistant: 'assistant-step',
  tool: 'tool-call',
}

function clampNumber(value, min, max, fallback) {
  const number = Math.round(Number(value))
  if (!Number.isFinite(number)) return fallback
  return Math.min(max, Math.max(min, number))
}

function normalizeSettings(value) {
  const source = value && typeof value === 'object' ? value : {}
  return {
    probe: source.probe !== false,
    probeSeconds: clampNumber(source.probeSeconds, PROBE_MIN_SECONDS, PROBE_MAX_SECONDS, AIM_DEFAULTS.probeSeconds),
    width: clampNumber(source.width, PANEL_MIN_WIDTH, PANEL_MAX_WIDTH, AIM_DEFAULTS.width),
  }
}

function readSettings() {
  try {
    if (typeof localStorage === 'undefined') return normalizeSettings(null)
    const stored = JSON.parse(localStorage.getItem(SETTINGS_KEY) || 'null')
    const settings = normalizeSettings(stored)
    // 480px and 400px were the previous single-column presets.
    if (stored && (stored.width === 480 || stored.width === 400)) settings.width = PANEL_SINGLE_WIDTH
    return settings
  } catch {
    return normalizeSettings(null)
  }
}

function saveSettings(value) {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(SETTINGS_KEY, JSON.stringify(value))
  } catch {
    // private mode or a full quota: the panel keeps working with defaults
  }
}

function useAimSettings() {
  const [settings, setSettings] = useState(readSettings)
  useEffect(() => {
    saveSettings(settings)
  }, [settings])
  const update = (patch) => setSettings((previous) => normalizeSettings({ ...previous, ...patch }))
  return [settings, update]
}

function dockPanels(ctx) {
  const readers = [
    () => ctx?.layout,
    () => ctx?.get?.('layout'),
    () => ctx?.reflect?.get?.('layout'),
    () => ctx?.root?.layout,
  ]
  for (const read of readers) {
    try {
      const controller = read()
      const panels = controller?.panels ?? controller?.actions
      if (panels && typeof panels.setRightbar === 'function') return panels
    } catch {
      // try the next access path; uninjected services throw on read
    }
  }
  return null
}

/**
 * Pin the dock to the configured opened width. The layout service can still be
 * missing on the first frames after page load, so retry briefly until it answers.
 */
function pinRightWidth(ctx, width = WIDTH_FLOOR, delays = [0, 120, 360, 900, 1600]) {
  let stopped = false
  let index = 0
  let timer = 0
  const tick = () => {
    if (stopped) return
    const panels = dockPanels(ctx)
    if (panels) {
      try {
        panels.setRightbar(width)
        stopped = true
        return
      } catch {
        // fall through and retry; older hosts may not expose the setter
      }
    }
    index += 1
    if (index < delays.length) timer = setTimeout(tick, delays[index])
  }
  tick()
  return () => {
    stopped = true
    clearTimeout(timer)
  }
}

/** Every 心流 open starts at the configured width; a manual drag lasts for that visit. */
function useWorkspaceWidth(ctx, visible, width = WIDTH_FLOOR) {
  useEffect(() => {
    if (visible === false) return undefined
    return pinRightWidth(ctx, width)
  }, [ctx, visible, width])
}

// DSH Chat identifies flow rows by a conversation-context key:
// `${kind.length}:${kind}${id}` (input-message by user message id,
// assistant-step by "turn:step", tool-call by call id).
function chatContextKey(kind, id) {
  return `${kind.length}:${kind}${id}`
}

function searchTargetNodeKey(doc) {
  if (!doc) return ''
  if (doc.kind === 'user' && doc.messageId) {
    return chatContextKey(SEARCH_NODE_KINDS.input, doc.messageId)
  }
  if ((doc.kind === 'answer' || doc.kind === 'reasoning') && doc.turn && doc.step) {
    return chatContextKey(SEARCH_NODE_KINDS.assistant, `${doc.turn}:${doc.step}`)
  }
  if ((doc.kind === 'tool' || doc.kind === 'tool-result') && doc.callId) {
    return chatContextKey(SEARCH_NODE_KINDS.tool, doc.callId)
  }
  return ''
}

function findConversationSearchRoot() {
  if (typeof document === 'undefined' || typeof document.querySelector !== 'function') return null
  try {
    return (
      document.querySelector('[data-conversation-content][data-conversation-variant="main"] [data-conversation-scroll]') ||
      document.querySelector('[data-conversation-scroll]')
    )
  } catch {
    return null
  }
}

function findConversationSearchTarget(root, doc, query) {
  if (!root || typeof root.querySelectorAll !== 'function') return null
  const key = searchTargetNodeKey(doc)
  const needle = String(query || '').toLowerCase()
  const candidates = []
  if (key) {
    for (const element of root.querySelectorAll('[data-chat-node-key]')) {
      if (element.getAttribute('data-chat-node-key') === key) candidates.push(element)
    }
  }
  if (!candidates.length && doc.turn) {
    for (const element of root.querySelectorAll('[data-chat-turn]')) {
      if (Number(element.getAttribute('data-chat-turn')) === Number(doc.turn)) candidates.push(element)
    }
  }
  if (!candidates.length) return null
  if (needle) {
    const withText = candidates.find((element) => String(element.textContent || '').toLowerCase().includes(needle))
    if (withText) return withText
  }
  return candidates[0]
}

function revealSearchHiddenAncestors(element) {
  if (!element || typeof element.hasAttribute !== 'function') return false
  const hidden = []
  let node = element
  while (node && node.nodeType === 1) {
    if (node.hasAttribute('hidden')) hidden.push(node)
    if (node.hasAttribute('data-conversation-scroll')) break
    node = node.parentElement
  }
  let changed = false
  for (let index = hidden.length - 1; index >= 0; index -= 1) {
    try {
      hidden[index].dispatchEvent(new Event('beforematch'))
      changed = true
    } catch {
      // best-effort reveal; scrolling still lands on the nearest known row
    }
  }
  return changed
}

function stopSearchScroll(state) {
  if (!state) return
  for (const timer of state.timers || []) clearTimeout(timer)
  if (state.timers) state.timers.length = 0
  if (typeof state.cleanup === 'function') {
    const cleanup = state.cleanup
    state.cleanup = null
    try {
      cleanup()
    } catch {
      // listeners may already be detached
    }
  }
}

function clearSearchHighlight(state) {
  stopSearchScroll(state)
  try {
    if (typeof CSS !== 'undefined' && CSS.highlights) CSS.highlights.delete(SEARCH_HIGHLIGHT)
  } catch {
    // highlight API unavailable
  }
  try {
    if (typeof document !== 'undefined' && typeof document.querySelectorAll === 'function') {
      for (const element of document.querySelectorAll('[data-aim-search-flash]')) {
        element.removeAttribute('data-aim-search-flash')
      }
    }
  } catch {
    // ignore detached targets
  }
}

function highlightSearchTarget(element, query) {
  const needle = String(query || '').toLowerCase()
  if (!needle || !element || typeof document === 'undefined') return false
  try {
    if (
      typeof CSS === 'undefined' ||
      !CSS.highlights ||
      typeof Highlight !== 'function' ||
      typeof document.createTreeWalker !== 'function'
    ) {
      return false
    }
    const walker = document.createTreeWalker(element, 4)
    const ranges = []
    let node = walker.nextNode()
    while (node) {
      const text = node.nodeValue || ''
      const lower = text.toLowerCase()
      let from = 0
      while (from <= lower.length - needle.length) {
        const index = lower.indexOf(needle, from)
        if (index < 0) break
        const range = document.createRange()
        range.setStart(node, index)
        range.setEnd(node, index + needle.length)
        ranges.push(range)
        from = index + Math.max(1, needle.length)
      }
      node = walker.nextNode()
    }
    if (!ranges.length) return false
    CSS.highlights.set(SEARCH_HIGHLIGHT, new Highlight(...ranges))
    return true
  } catch {
    return false
  }
}

function scheduleSearchScroll(element, state) {
  stopSearchScroll(state)
  const scroll = () => {
    try {
      element.scrollIntoView({ block: 'center', behavior: 'smooth' })
    } catch {
      // target may have been replaced by a re-render
    }
  }
  const events = ['wheel', 'pointerdown', 'touchstart', 'keydown']
  const root = findConversationSearchRoot()
  const interrupt = () => {
    stopSearchScroll(state)
    try {
      element.removeAttribute('data-aim-search-flash')
    } catch {
      // ignore
    }
  }
  if (root && typeof root.addEventListener === 'function') {
    for (const type of events) root.addEventListener(type, interrupt, { passive: true, capture: true })
    state.cleanup = () => {
      for (const type of events) root.removeEventListener(type, interrupt, { capture: true })
    }
  }
  scroll()
  state.timers.push(setTimeout(scroll, 160))
  state.timers.push(setTimeout(scroll, 460))
  state.timers.push(
    setTimeout(() => {
      try {
        element.removeAttribute('data-aim-search-flash')
      } catch {
        // ignore
      }
    }, 1800),
  )
}

function formatFavoriteTime(value) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  const now = new Date()
  const sameYear = date.getFullYear() === now.getFullYear()
  return date.toLocaleString('zh-CN', {
    ...(sameYear ? {} : { year: 'numeric' }),
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
}

async function copyToClipboard(text) {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text)
      return true
    } catch {
      // permission or insecure-origin rejection: try the legacy fallback
    }
  }
  if (typeof document === 'undefined' || !document.body) return false
  const area = document.createElement('textarea')
  area.value = text
  area.setAttribute('readonly', '')
  area.style.position = 'fixed'
  area.style.opacity = '0'
  document.body.appendChild(area)
  area.select()
  let ok = false
  try {
    ok = document.execCommand('copy')
  } catch {
    ok = false
  }
  area.remove()
  return ok
}

function notifyFavoritesChanged() {
  try {
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
      window.dispatchEvent(new Event(FAVORITES_CHANGED_EVENT))
    }
  } catch {
    // refresh notification is best-effort
  }
}

async function fetchFavoritesApi() {
  const response = await fetch(FAVORITES_PATH, {
    cache: 'no-store',
    headers: { Accept: 'application/json' },
  })
  const data = await response.json().catch(() => null)
  if (!response.ok || !data?.ok) throw new Error(data?.reason || `HTTP ${response.status}`)
  const items = Array.isArray(data.items) ? data.items : []
  const total = Number(data.total)
  return { items, total: Number.isFinite(total) ? total : items.length }
}

async function saveFavoriteApi(value) {
  const response = await fetch(FAVORITES_PATH, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(value),
  })
  const data = await response.json().catch(() => null)
  if (!response.ok || !data?.ok) throw new Error(data?.reason || `HTTP ${response.status}`)
  notifyFavoritesChanged()
  return data.item
}

async function deleteFavoriteApi(id) {
  const response = await fetch(`${FAVORITES_PATH}/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: { Accept: 'application/json' },
  })
  const data = await response.json().catch(() => null)
  if (response.status === 404) return
  if (!response.ok || !data?.ok) throw new Error(data?.reason || `HTTP ${response.status}`)
  notifyFavoritesChanged()
}

function favoriteMenuPoint() {
  try {
    const selection = window.getSelection?.()
    if (selection && selection.rangeCount) {
      const rect = selection.getRangeAt(0).getBoundingClientRect()
      if (rect.width || rect.height) {
        return {
          x: Math.max(8, Math.min(window.innerWidth - 16, rect.left + Math.min(rect.width / 2, 140))),
          y: Math.max(8, Math.min(window.innerHeight - 16, rect.bottom + 4)),
        }
      }
    }
  } catch {
    // fall back to a viewport-relative point
  }
  return { x: 24, y: 24 }
}

function favoriteSelectionSnapshot(ctx, request, text) {
  let sourceKind = ''
  let turn = null
  try {
    const selection = window.getSelection?.()
    const anchor = selection?.anchorNode || null
    const element = anchor?.nodeType === 1 ? anchor : anchor?.parentElement || null
    const source = element?.closest?.('[data-chat-flow-kind]') || null
    sourceKind = source?.getAttribute?.('data-chat-flow-kind') || ''
    const turnRaw =
      source?.getAttribute?.('data-chat-turn') ||
      element?.closest?.('[data-chat-turn]')?.getAttribute?.('data-chat-turn') ||
      ''
    const parsedTurn = Number(turnRaw)
    if (Number.isInteger(parsedTurn) && parsedTurn > 0) turn = parsedTurn
  } catch {
    // selection metadata is best-effort
  }
  let sessionTitle = ''
  try {
    const info = ctx.sessions?.list?.getSnapshot?.()?.byId?.[request.sessionId]
    sessionTitle = String(info?.displayTitle || info?.title || '')
  } catch {
    sessionTitle = ''
  }
  return {
    text,
    sessionId: request.sessionId ? String(request.sessionId) : '',
    sessionTitle: sessionTitle.slice(0, 500),
    sourceKind,
    sourceLabel: FAVORITE_SOURCE_LABELS[sourceKind] || '对话选区',
    turn,
  }
}

function registerFavoriteContextMenu(ctx) {
  return ctx.contextMenus.register({
    id: 'ai-mind-save-selection',
    target: FAVORITE_SELECTION_TARGET,
    order: 100,
    resolve(target) {
      const value = target && typeof target === 'object' ? target : null
      if (!value || typeof value.text !== 'string' || !value.text.trim()) return []
      return [
        {
          id: 'ai-mind-copy-selection',
          label: '复制选中的文本',
          failureLabel: '复制失败，请手动选择文本复制',
          run: async () => {
            const copied = await copyToClipboard(value.text)
            if (!copied) throw new Error('copy failed')
            try {
              ctx.contextMenus.notify('已复制', true)
            } catch {
              // menu notice is best-effort
            }
          },
        },
        {
          id: 'ai-mind-save-favorite',
          label: '保存到 AI 心流收藏夹',
          failureLabel: '收藏失败，请稍后重试',
          run: async () => {
            await saveFavoriteApi(value)
            try {
              ctx.contextMenus.notify('已收藏到 AI 心流', true)
            } catch {
              // menu notice is best-effort
            }
          },
        },
      ]
    },
  })
}

function registerFavoriteInteraction(ctx) {
  return ctx.uiConversation.interactions.register({
    id: FAVORITE_INTERACTION_ID,
    onInteraction(request) {
      if (request.trigger !== 'contextmenu' || !request.hasSelection) return
      const text = request.readText()
      if (!text || !text.trim()) return
      const value = favoriteSelectionSnapshot(ctx, request, text)
      try {
        ctx.contextMenus.open({ kind: FAVORITE_SELECTION_TARGET, value }, favoriteMenuPoint())
      } catch (cause) {
        console.warn('[dsh-ai-mind]', cause)
        return
      }
      request.preventDefault()
    },
  })
}

function installFavoriteFallbackContextMenu(ctx) {
  if (typeof document === 'undefined') return () => {}
  const onContextMenu = (event) => {
    if (event.defaultPrevented) return
    const target = event.target
    if (!target || typeof target.closest !== 'function') return
    const root = findConversationSearchRoot()
    if (!root || !root.contains(target)) return
    if (target.closest('button, input, textarea, [contenteditable="true"], [data-text-interaction-exclude]')) return
    const selection = typeof window !== 'undefined' ? window.getSelection?.() : null
    if (!selection || selection.rangeCount !== 1 || selection.isCollapsed) return
    const range = selection.getRangeAt(0)
    if (!root.contains(range.startContainer) && !root.contains(range.commonAncestorContainer)) return
    const keyboard = event.clientX === 0 && event.clientY === 0
    const inside =
      keyboard ||
      [...range.getClientRects()].some(
        (rect) =>
          event.clientX >= rect.left &&
          event.clientX <= rect.right &&
          event.clientY >= rect.top &&
          event.clientY <= rect.bottom,
      )
    if (!inside) return
    const sourceOf = (node) => {
      if (!node) return null
      const element = node.nodeType === 1 ? node : node.parentElement || null
      return element?.closest?.('[data-text-interaction-source]') || null
    }
    const startSource = sourceOf(range.startContainer)
    const endSource = sourceOf(range.endContainer)
    // DSH's text-interaction dispatch covers single-source selections. Handle
    // cross-message, tool-output and other selections that have no such source.
    if (startSource && endSource === startSource) return
    const text = String(selection.toString() || '')
    if (!text.trim()) return
    const content = root.closest?.('[data-conversation-content]') || null
    const sessionId = content?.getAttribute?.('data-conversation-session') || ''
    const value = favoriteSelectionSnapshot(ctx, { sessionId }, text)
    try {
      ctx.contextMenus.open(
        { kind: FAVORITE_SELECTION_TARGET, value },
        keyboard ? favoriteMenuPoint() : { x: event.clientX, y: event.clientY },
      )
      event.preventDefault()
    } catch (cause) {
      console.warn('[dsh-ai-mind]', cause)
    }
  }
  document.addEventListener('contextmenu', onContextMenu, true)
  return () => document.removeEventListener('contextmenu', onContextMenu, true)
}

function loadBalance(force) {
  if (!force && balanceCache && Date.now() - balanceCache.at < 60_000) {
    return Promise.resolve(balanceCache.value)
  }
  if (balanceRequest) return balanceRequest
  balanceRequest = fetch(BALANCE_PATH, { cache: 'no-store', headers: { Accept: 'application/json' } })
    .then(async (response) => {
      const data = await response.json().catch(() => null)
      if (!response.ok || !data?.ok) {
        const error = new Error(data?.reason || `HTTP ${response.status}`)
        error.reason = data?.reason || 'http'
        throw error
      }
      balanceCache = { at: Date.now(), value: data }
      return data
    })
    .finally(() => {
      balanceRequest = null
    })
  return balanceRequest
}

function loadModelLatency(model, signal) {
  const query = `?model=${encodeURIComponent(model)}`
  return fetch(`${LATENCY_PATH}${query}`, {
    cache: 'no-store',
    headers: { Accept: 'application/json' },
    signal,
  }).then(async (response) => {
    const data = await response.json().catch(() => null)
    if (!response.ok || !data?.ok) {
      const error = new Error(data?.reason || `HTTP ${response.status}`)
      error.reason = data?.reason || 'http'
      throw error
    }
    return data
  })
}

function useDeepSeekBalance() {
  const [state, setState] = useState({ status: 'loading' })

  useEffect(() => {
    let alive = true
    let retry = null
    const load = (force) => {
      if (retry) {
        clearTimeout(retry)
        retry = null
      }
      loadBalance(force)
        .then((data) => {
          if (alive) setState({ status: 'ready', data })
        })
        .catch((error) => {
          if (!alive) return
          setState({ status: 'error', reason: error?.reason || 'network' })
          // The balance route arrives with a host restart; keep trying while
          // the server is still booting or a transient upstream error clears.
          retry = setTimeout(() => load(true), 15_000)
        })
    }
    load(false)
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') load(true)
    }, BALANCE_REFRESH_MS)
    const onVisible = () => {
      if (document.visibilityState === 'visible') load(true)
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      alive = false
      clearInterval(timer)
      if (retry) clearTimeout(retry)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [])

  return state
}

function useModelProbe(model, visible, intervalMs = LATENCY_PROBE_MS) {
  const [state, setState] = useState({ status: 'idle' })

  useEffect(() => {
    if (!model || visible === false) return undefined
    setState((prev) => (prev.status === 'ready' ? prev : { status: 'loading' }))
    let alive = true
    let busy = false
    let controller = null
    const sample = () => {
      if (!alive || busy) return
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return
      busy = true
      controller = typeof AbortController === 'function' ? new AbortController() : null
      loadModelLatency(model, controller?.signal)
        .then((data) => {
          if (!alive) return
          const ms = Number(data?.ms)
          if (ms > 0) setState({ status: 'ready', ms, at: Number(data.at) || Date.now() })
          else setState({ status: 'error', reason: 'protocol' })
        })
        .catch((error) => {
          if (!alive || error?.name === 'AbortError') return
          setState({ status: 'error', reason: error?.reason || 'network' })
        })
        .finally(() => {
          busy = false
        })
    }
    sample()
    const timer = setInterval(sample, intervalMs)
    const onVisible = () => {
      if (document.visibilityState === 'visible') sample()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      alive = false
      clearInterval(timer)
      controller?.abort()
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [model, visible, intervalMs])

  return state
}

function AimSettings({ settings, update, theme, onClose }) {
  const hourly = Math.round(3600 / settings.probeSeconds)
  const presets = [15, 30, 60, 120]
  const widths = [380, 640, 720, 900]
  return h(
    'div',
    { className: 'aim-root aim-settings', 'data-aim-theme': theme },
    h(
      'header',
      { className: 'aim-set-head' },
      h(
        'button',
        { type: 'button', className: 'aim-set-back', onClick: onClose, title: '返回心流', 'aria-label': '返回心流' },
        h(Icon, { name: 'back', size: 15 }),
      ),
      h('div', { className: 'aim-set-title' }, h('b', null, '设置'), h('span', null, 'AI MIND SETTINGS')),
      h(
        'button',
        { type: 'button', className: 'aim-set-reset', onClick: () => update(AIM_DEFAULTS) },
        '恢复默认',
      ),
    ),

    h(
      'section',
      { className: 'aim-card aim-set-card' },
      h(
        'div',
        { className: 'aim-set-row' },
        h(
          'div',
          { className: 'aim-set-copy' },
          h('b', null, '实时延时探测'),
          h('span', null, '仅在模型工作时定时请求当前模型，测量真实响应延时'),
        ),
        h(
          'button',
          {
            type: 'button',
            role: 'switch',
            className: cx('aim-switch', settings.probe && 'is-on'),
            'aria-checked': settings.probe,
            onClick: () => update({ probe: !settings.probe }),
            title: settings.probe ? '关闭延时探测' : '开启延时探测',
          },
          h('i'),
        ),
      ),
      h(
        'p',
        { className: 'aim-set-note' },
        '开启后每次只生成 1 个 token（max_tokens=1），用于测量当前模型的真实延时；请求本身会计入极少量输入 token，费用可忽略。',
      ),
      settings.probe
        ? h(
            'div',
            { className: 'aim-set-field' },
            h(
              'div',
              { className: 'aim-set-label' },
              h('span', null, '采集间隔'),
              h('b', null, `${settings.probeSeconds} 秒`),
            ),
            h('input', {
              type: 'range',
              className: 'aim-range',
              min: PROBE_MIN_SECONDS,
              max: PROBE_MAX_SECONDS,
              step: 5,
              value: settings.probeSeconds,
              'aria-label': '采集间隔（秒）',
              onChange: (event) => update({ probeSeconds: Number(event.target.value) }),
            }),
            h(
              'div',
              { className: 'aim-set-presets' },
              presets.map((seconds) =>
                h(
                  'button',
                  {
                    key: seconds,
                    type: 'button',
                    className: cx('aim-preset', settings.probeSeconds === seconds && 'is-on'),
                    onClick: () => update({ probeSeconds: seconds }),
                  },
                  `${seconds}s`,
                ),
              ),
            ),
            h('p', { className: 'aim-set-hint' }, `模型工作时每小时最多约 ${hourly} 次；空闲与页面隐藏时暂停。`),
          )
        : h('p', { className: 'aim-set-hint' }, '已关闭：不会向模型发出任何探测请求。'),
    ),

    h(
      'section',
      { className: 'aim-card aim-set-card' },
      h(
        'div',
        { className: 'aim-set-copy' },
        h('b', null, '快速布局'),
        h('span', null, '一键切换单列阅读或双列品型'),
      ),
      h(
        'div',
        { className: 'aim-layout-switch' },
        h(
          'button',
          {
            type: 'button',
            className: cx('aim-layout-option', settings.width <= PANEL_SINGLE_LIMIT && 'is-on'),
            'aria-pressed': settings.width <= PANEL_SINGLE_LIMIT,
            onClick: () => update({ width: PANEL_SINGLE_WIDTH }),
          },
          h('b', null, '单列'),
          h('span', null, `${PANEL_SINGLE_WIDTH}px`),
        ),
        h(
          'button',
          {
            type: 'button',
            className: cx('aim-layout-option', settings.width > PANEL_SINGLE_LIMIT && 'is-on'),
            'aria-pressed': settings.width > PANEL_SINGLE_LIMIT,
            onClick: () => update({ width: PANEL_DOUBLE_WIDTH }),
          },
          h('b', null, '双列'),
          h('span', null, `${PANEL_DOUBLE_WIDTH}px`),
        ),
      ),
      h(
        'div',
        { className: 'aim-set-label' },
        h('span', null, '打开宽度'),
        h('b', null, `${settings.width}px`),
      ),
      h('input', {
        type: 'range',
        className: 'aim-range',
        min: PANEL_MIN_WIDTH,
        max: PANEL_MAX_WIDTH,
        step: 10,
        value: settings.width,
        'aria-label': '打开宽度（像素）',
        onChange: (event) => update({ width: Number(event.target.value) }),
      }),
      h(
        'div',
        { className: 'aim-set-presets' },
        widths.map((width) =>
          h(
            'button',
            {
              key: width,
              type: 'button',
              className: cx('aim-preset', settings.width === width && 'is-on'),
              onClick: () => update({ width }),
            },
            `${width}px`,
          ),
        ),
      ),
      h(
        'p',
        { className: 'aim-set-hint' },
        '单列 380px 是紧凑的单列宽度；双列 640px 展开品型两栏。也可拖动滑杆自定义，实际宽度受宿主可用空间限制。',
      ),
    ),

    h('footer', { className: 'aim-set-foot' }, `AI 心流 v${PLUGIN_VERSION} · 设置保存在本机浏览器`),
  )
}

function walletDisplay(data) {
  const wallets = Array.isArray(data?.balances) ? data.balances : []
  const main = wallets.find((wallet) => wallet.currency === 'CNY') || wallets[0]
  if (!main) return null
  const total = Number(main.total)
  const amount = Number.isFinite(total) ? total.toFixed(2) : String(main.total || '0')
  const symbol = main.currency === 'CNY' ? '¥' : '$'
  const detail = wallets
    .map((wallet) => `${wallet.currency} ${wallet.total}（充值 ${wallet.toppedUp} · 赠送 ${wallet.granted}）`)
    .join('\n')
  return {
    text: `${symbol}${amount}`,
    title: `DeepSeek 充值中心余额\n${detail}\n点击打开充值中心`,
    low: Number(main.total) <= 0 || data?.available === false,
  }
}

function useSessionMind(ctx, sessionId, visible) {
  const [tick, setTick] = useState(0)
  const [ready, setReady] = useState(false)
  const [error, setError] = useState('')
  const dataRef = useRef({ entries: [], running: false, hasMore: false, loadingOlder: false })
  const bindingRef = useRef(null)

  useEffect(() => {
    let alive = true
    let hold
    let offEvents
    let offList
    let offSession
    setReady(false)
    setError('')

    const read = () => {
      if (!alive) return
      const binding = bindingRef.current
      if (!binding) return
      let entries = []
      try {
        entries = binding.eventSource.getSnapshot()?.entries || []
      } catch (cause) {
        setError(cause?.message ? String(cause.message) : '读取会话事件失败')
      }
      let running = false
      let selection = null
      let hasMore = false
      let loadingOlder = false
      try {
        const info = ctx.sessions?.list?.getSnapshot?.()?.byId?.[sessionId]
        running = Boolean(info?.running)
        selection = info?.projectionValues?.modelSelection || null
      } catch {
        // running is best-effort; the event window still drives the panel
      }
      try {
        const snapshot = binding.session?.getSnapshot?.()
        hasMore = Boolean(snapshot?.hasMore)
        loadingOlder = Boolean(snapshot?.loadingOlder)
      } catch {
        // older-history state is best-effort
      }
      dataRef.current = { entries, running, selection, hasMore, loadingOlder }
      setReady(true)
      setTick((value) => value + 1)
    }

    const attach = (binding) => {
      if (!alive || !binding) return
      try { offEvents?.() } catch { /* replace stale subscription */ }
      try { offList?.() } catch { /* replace stale subscription */ }
      try { offSession?.() } catch { /* replace stale subscription */ }
      offEvents = undefined
      offList = undefined
      offSession = undefined
      bindingRef.current = binding
      try {
        offEvents = binding.eventSource.subscribe(read)
      } catch (cause) {
        setError(cause?.message ? String(cause.message) : '订阅会话事件失败')
      }
      try {
        offList = ctx.sessions?.list?.subscribe?.(read)
      } catch {
        // noop
      }
      try {
        offSession = binding.session?.subscribe?.(read)
      } catch {
        // noop
      }
      read()
    }

    try {
      const binding = ctx.sessions?.binding?.(sessionId)
      if (binding) {
        attach(binding)
      } else if (ctx.sessions?.retain) {
        hold = ctx.sessions.retain(sessionId, { source: 'gateway' })
        attach(hold?.binding)
        if (hold?.ready?.then) {
          hold.ready
            .then((resolved) => {
              if (alive) attach(resolved)
            })
            .catch((cause) => {
              if (!alive) return
              setReady(true)
              setError(cause?.message ? String(cause.message) : '会话尚未就绪')
            })
        }
      } else {
        setReady(true)
        setError('会话服务不可用')
      }
    } catch (cause) {
      setReady(true)
      setError(cause?.message ? String(cause.message) : '无法连接会话')
    }

    return () => {
      alive = false
      try {
        offEvents?.()
      } catch {
        // noop
      }
      try {
        offList?.()
      } catch {
        // noop
      }
      try {
        offSession?.()
      } catch {
        // noop
      }
      try {
        hold?.release?.()
      } catch {
        // noop
      }
    }
  }, [ctx, sessionId])

  useEffect(() => {
    if (!visible) return undefined
    const timer = setInterval(() => setTick((value) => value + 1), 1000)
    return () => clearInterval(timer)
  }, [visible, sessionId])

  const mind = useMemo(() => {
    if (!ready) return emptyMind()
    return deriveMind(dataRef.current.entries, {
      running: dataRef.current.running,
      selection: dataRef.current.selection,
      now: Date.now(),
    })
  }, [ready, tick, sessionId])

  const loadOlder = () => {
    const session = bindingRef.current?.session
    if (!session || typeof session.loadOlder !== 'function') return Promise.resolve()
    try {
      return session.loadOlder()
    } catch (cause) {
      return Promise.reject(cause)
    }
  }

  return {
    mind,
    ready,
    error,
    entries: dataRef.current.entries,
    hasMore: Boolean(dataRef.current.hasMore),
    loadingOlder: Boolean(dataRef.current.loadingOlder),
    loadOlder,
  }
}

function ThoughtMap({ nodes, phaseLabel }) {
  const items = nodes.slice(0, 6)
  const count = Math.max(items.length, 1)
  const width = 340
  const height = 220
  const center = { x: 170, y: 111 }
  const radiusX = count <= 3 ? 92 : 118
  const radiusY = count <= 3 ? 56 : 78
  const points = items.map((node, index) => {
    const angle = (-90 + (360 / count) * index) * (Math.PI / 180)
    return {
      node,
      x: center.x + radiusX * Math.cos(angle),
      y: center.y + radiusY * Math.sin(angle),
    }
  })

  return h(
    'div',
    { className: 'aim-map' },
    h(
      'svg',
      {
        className: 'aim-map-svg',
        viewBox: `0 0 ${width} ${height}`,
        preserveAspectRatio: 'none',
        'aria-hidden': 'true',
      },
      h(
        'defs',
        null,
        h(
          'radialGradient',
          { id: 'aim-core-fill', cx: '50%', cy: '50%', r: '50%' },
          h('stop', { offset: '0%', stopColor: 'currentColor', stopOpacity: '0.34' }),
          h('stop', { offset: '100%', stopColor: 'currentColor', stopOpacity: '0' }),
        ),
      ),
      h('circle', { className: 'aim-map-aura', cx: center.x, cy: center.y, r: 58, fill: 'url(#aim-core-fill)' }),
      points.map((point) => {
        const midX = (center.x + point.x) / 2
        const midY = (center.y + point.y) / 2
        const bend = point.node.kind === 'goal' ? 0.1 : 0.2
        const d = `M${center.x} ${center.y} C${midX} ${center.y - (center.y - midY) * bend}, ${midX} ${midY}, ${point.x} ${point.y}`
        return h('path', {
          key: `link-${point.node.id}`,
          d,
          className: cx('aim-map-link', point.node.active && 'is-active'),
          fill: 'none',
        })
      }),
    ),
    h(
      'div',
      { className: 'aim-map-core', style: { left: `${(center.x / width) * 100}%`, top: `${(center.y / height) * 100}%` } },
      h('span', { className: 'aim-core-pulse' }),
      h('span', { className: 'aim-core-word' }, 'AI'),
      h('span', { className: 'aim-core-state' }, phaseLabel),
    ),
    points.map((point) =>
      h(
        'div',
        {
          key: `node-${point.node.id}`,
          className: cx(
            'aim-map-node',
            `aim-kind-${point.node.kind}`,
            point.node.active && 'is-active',
            point.node.status === 'error' && 'is-error',
          ),
          style: { left: `${(point.x / width) * 100}%`, top: `${(point.y / height) * 100}%` },
          title: `${point.node.label}：${point.node.text}`,
        },
        h('span', { className: 'aim-map-node-dot' }),
        h('span', { className: 'aim-map-node-label' }, point.node.label),
        h('span', { className: 'aim-map-node-text' }, truncate(point.node.text, 28)),
      ),
    ),
  )
}

function TaskMap({ mind }) {
  const active = mind.activeTask || null
  const allTasks = active ? mind.tasks.filter((task) => task.id !== active.sourceId) : mind.tasks
  const tasks = allTasks.slice(0, 8)
  const hidden = Math.max(0, allTasks.length - tasks.length)
  const labels = { completed: '完成', in_progress: '进行中', pending: '待办', error: '异常' }

  return h(
    'div',
    { className: 'aim-tasks' },
    h(
      'div',
      { className: 'aim-task aim-task-root' },
      h('span', { className: 'aim-task-rail' }, h('span', { className: 'aim-rail-dot' })),
      h(
        'div',
        { className: 'aim-task-body' },
        h(
          'div',
          { className: 'aim-task-top' },
          h('span', { className: 'aim-task-kicker' }, '本轮目标'),
          h('span', { className: 'aim-task-index' }, `T${mind.turn}`),
        ),
        h('div', { className: 'aim-task-title' }, mind.promptShort || '等待指令'),
      ),
    ),
    active
      ? h(
          'div',
          { className: 'aim-task is-in_progress is-active aim-task-live' },
          h('span', { className: 'aim-task-rail' }, h('span', { className: 'aim-rail-dot' })),
          h(
            'div',
            { className: 'aim-task-body' },
            h(
              'div',
              { className: 'aim-task-top' },
              h('span', { className: 'aim-task-index' }, 'NOW'),
              h('span', { className: 'aim-task-state is-in_progress' }, '进行中'),
            ),
            h('div', { className: 'aim-task-title' }, active.title),
          ),
        )
      : null,
    tasks.length
      ? tasks.map((task, index) =>
          h(
            'div',
            {
              key: task.id,
              className: cx('aim-task', `is-${task.status}`, task.status === 'in_progress' && 'is-active'),
              style: { animationDelay: `${80 + index * 45}ms` },
            },
            h('span', { className: 'aim-task-rail' }, h('span', { className: 'aim-rail-dot' })),
            h(
              'div',
              { className: 'aim-task-body' },
              h(
                'div',
                { className: 'aim-task-top' },
                h('span', { className: 'aim-task-index' }, String(index + 1).padStart(2, '0')),
                h('span', { className: cx('aim-task-state', `is-${task.status}`) }, labels[task.status] || task.status),
              ),
              h('div', { className: 'aim-task-title' }, task.title),
            ),
          ),
        )
      : h(
          'div',
          { className: 'aim-task aim-task-ghost' },
          h('span', { className: 'aim-task-rail' }, h('span', { className: 'aim-rail-dot' })),
          h(
            'div',
            { className: 'aim-task-body' },
            h('div', { className: 'aim-task-title' }, 'AI 开始行动后，任务会在这里逐项展开'),
          ),
        ),
    hidden > 0 ? h('div', { className: 'aim-task-more' }, `还有 ${hidden} 项未展开`) : null,
  )
}

function Skeleton() {
  return h(
    'div',
    { className: 'aim-root aim-skeleton', 'data-tone': 'idle' },
    h('div', { className: 'aim-skel aim-skel-head' }),
    h('div', { className: 'aim-skel aim-skel-hero' }),
    h('div', { className: 'aim-skel aim-skel-line' }),
    h('div', { className: 'aim-skel aim-skel-line short' }),
    h('div', { className: 'aim-skel aim-skel-map' }),
    h('div', { className: 'aim-skel aim-skel-line' }),
    h('div', { className: 'aim-skel aim-skel-line short' }),
  )
}

function CodeArtifact({ item }) {
  const lines = String(item.content || '').replace(/\n$/, '').split('\n')
  const visible = lines.slice(0, 80)
  const hidden = lines.length - visible.length
  return h(
    'div',
    { className: cx('aim-code', item.live && 'is-live') },
    h(
      'div',
      { className: 'aim-code-head' },
      h('span', { className: 'aim-code-dots', 'aria-hidden': 'true' }, h('i'), h('i'), h('i')),
      h('span', { className: 'aim-code-file', title: item.path || item.file }, item.file || '未命名文件'),
      item.previousLineCount
        ? h('span', { className: 'aim-code-diff' }, `−${item.previousLineCount} +${item.lineCount}`)
        : h('span', { className: 'aim-code-lines' }, `+${item.lineCount}`),
      h('span', { className: 'aim-code-lang' }, item.language || 'text'),
    ),
    item.path && item.path !== item.file ? h('span', { className: 'aim-code-path', title: item.path }, item.path) : null,
    h('pre', { className: 'aim-code-body' }, h('code', null, visible.join('\n') || '（空内容）')),
    hidden > 0 || item.truncated
      ? h('div', { className: 'aim-code-more' }, item.truncated ? '内容过长，仅展示部分预览' : `还有 ${hidden} 行`)
      : null,
  )
}

function FlowFeed({ items, thoughtLive, innerRef, onScroll }) {
  const rows = []
  items.forEach((item, index) => {
    const clock = fmtClock(item.time)
    const previousClock = index > 0 ? fmtClock(items[index - 1].time) : ''
    const isCode = item.kind === 'code'
    const latestThought = !isCode && thoughtLive && index === items.length - 1
    const isLive = isCode ? Boolean(item.live) : Boolean(item.live && latestThought)
    if (clock && clock !== previousClock) {
      rows.push(
        h(
          'div',
          { key: `time-${item.id || index}`, className: 'aim-flow-time', 'aria-hidden': 'true' },
          h('i'),
          h('span', null, clock),
          h('i'),
        ),
      )
    }
    rows.push(
      h(
        'article',
        {
          key: item.id || `${item.kind}-${index}`,
          className: cx('aim-flow-item', isCode ? 'is-code' : 'is-thought', isLive && 'is-live'),
          role: 'listitem',
        },
        h(
          'div',
          { className: 'aim-flow-meta' },
          h(
            'span',
            { className: cx('aim-flow-tag', isCode ? 'is-code' : 'is-thought') },
            h(Icon, { name: isCode ? 'code' : 'think', size: 10 }),
            isCode ? (item.live ? '代码创作中' : '代码创作') : '思路',
          ),
          isCode
            ? h('span', { className: 'aim-flow-file', title: item.path || item.file }, `${item.action} ${item.file}`)
            : h('span', { className: 'aim-flow-step' }, `步骤 ${item.step || '—'}`),
          isLive ? h('em', null, 'LIVE') : null,
        ),
        isCode
          ? h(CodeArtifact, { item })
          : h('p', null, item.text, latestThought ? h('span', { className: 'aim-caret' }) : null),
      ),
    )
  })
  return h(
    'div',
    {
      className: 'aim-thought aim-flow',
      ref: innerRef,
      role: 'list',
      'aria-label': '当前思路与代码创作过程',
      onScroll,
    },
    rows,
  )
}

const DETAIL_HOLD_MS = 15_000
const MODEL_JAM_MS = 12_000

/**
 * Whether the detail line recently needed two rows. Keep the two-row height for
 * a grace period after the latest wrap, so a streaming sentence that alternates
 * between one and two lines stops pumping the whole panel height.
 */
function useDetailHold(text, ref, ready) {
  const [reserve, setReserve] = useState(0)
  const timer = useRef(0)

  useEffect(() => () => clearTimeout(timer.current), [])

  useEffect(() => {
    if (!ready) return undefined
    const el = ref.current
    if (!el) return undefined
    const style = getComputedStyle(el)
    const line = parseFloat(style.lineHeight) || 0
    if (!line) return undefined
    if (Number(style.webkitLineClamp) === 1) {
      clearTimeout(timer.current)
      setReserve((value) => (value ? 0 : value))
      return undefined
    }
    const rows = Math.round(el.getBoundingClientRect().height / line)
    if (rows < 2) return undefined
    const twoRows = line * 2
    setReserve((value) => (value === twoRows ? value : twoRows))
    clearTimeout(timer.current)
    timer.current = setTimeout(() => setReserve(0), DETAIL_HOLD_MS)
    return undefined
  }, [text, ready, ref])

  return reserve
}

function AiMindView(props) {
  const { ctx, scope, visible } = props
  const sessionId = scope?.sessionId
  const { mind, ready, error, entries, hasMore, loadingOlder, loadOlder } = useSessionMind(
    ctx,
    sessionId,
    visible,
  )
  const { mode: theme, toggle: toggleTheme } = useAimTheme()
  const [settings, updateSettings] = useAimSettings()
  const [showSettings, setShowSettings] = useState(false)
  const [showProcess, setShowProcess] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [searchActive, setSearchActive] = useState(0)
  const [searchNote, setSearchNote] = useState('')
  const [searchPositioned, setSearchPositioned] = useState(false)
  const [favoritesOpen, setFavoritesOpen] = useState(false)
  const [favorites, setFavorites] = useState([])
  const [favoritesTotal, setFavoritesTotal] = useState(0)
  const [favoritesLoading, setFavoritesLoading] = useState(false)
  const [favoritesError, setFavoritesError] = useState('')
  const [favoriteConfirmId, setFavoriteConfirmId] = useState(null)
  const [copiedFavoriteId, setCopiedFavoriteId] = useState(null)
  const [deletedFavorite, setDeletedFavorite] = useState(null)
  const processRef = useRef(null)
  const thoughtRef = useRef(null)
  const detailRef = useRef(null)
  const stickRef = useRef(true)
  const flowStickRef = useRef(true)
  const searchInputRef = useRef(null)
  const searchButtonRef = useRef(null)
  const favoriteButtonRef = useRef(null)
  const searchScrollRef = useRef({ timers: [], cleanup: null })
  const searchJumpedRef = useRef(-1)
  const closeSearchRef = useRef(null)
  const closeFavoritesRef = useRef(null)
  const favoriteCopyTimerRef = useRef(null)
  const favoriteConfirmTimerRef = useRef(null)
  const thoughtHistory = Array.isArray(mind.thoughtHistory) ? mind.thoughtHistory : []
  const timeline = Array.isArray(mind.timeline) ? mind.timeline : []
  const codeCount = mind.codeCount || timeline.filter((item) => item.kind === 'code').length
  const canShowProcess = thoughtHistory.length > 1
  const searchCorpus = useMemo(
    () => (searchOpen ? buildSearchDocs(entries) : []),
    [entries, entries?.length, searchOpen, sessionId],
  )
  const searchResult = useMemo(() => searchDocs(searchCorpus, searchQuery), [searchCorpus, searchQuery])
  const searchMatches = searchResult.matches
  const activeSearchIndex = searchMatches.length ? Math.min(searchActive, searchMatches.length - 1) : 0
  const searchCountText = searchQuery.trim()
    ? searchMatches.length
      ? searchPositioned
        ? `${activeSearchIndex + 1}/${searchMatches.length}${searchResult.truncated ? '+' : ''}`
        : `${searchMatches.length} 条`
      : '0'
    : ''
  const balance = useDeepSeekBalance()
  const wallet = balance.status === 'ready' ? walletDisplay(balance.data) : null
  const balanceTitle =
    balance.status === 'loading'
      ? '正在读取 DeepSeek 充值中心余额'
      : balance.status === 'error'
        ? balance.reason === 'no-key'
          ? '未配置 DEEPSEEK_API_KEY，点击打开充值中心'
          : '余额读取失败，点击打开充值中心'
        : wallet?.title || '点击打开 DeepSeek 充值中心'

  useEffect(() => {
    setShowProcess(false)
    stickRef.current = true
    flowStickRef.current = true
    clearSearchHighlight(searchScrollRef.current)
    searchJumpedRef.current = -1
    setSearchOpen(false)
    setSearchQuery('')
    setSearchActive(0)
    setSearchNote('')
    setSearchPositioned(false)
  }, [sessionId])

  useEffect(() => {
    if (!searchOpen) return
    try {
      searchInputRef.current?.focus?.()
    } catch {
      // focus is best-effort
    }
  }, [searchOpen])

  useEffect(() => {
    if (!searchOpen || typeof document === 'undefined') return undefined
    const onKeyDown = (event) => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      closeSearchRef.current?.()
    }
    document.addEventListener('keydown', onKeyDown, true)
    return () => document.removeEventListener('keydown', onKeyDown, true)
  }, [searchOpen])

  useEffect(() => {
    if (!favoritesOpen || typeof document === 'undefined') return undefined
    const onKeyDown = (event) => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      closeFavoritesRef.current?.()
    }
    document.addEventListener('keydown', onKeyDown, true)
    return () => document.removeEventListener('keydown', onKeyDown, true)
  }, [favoritesOpen])

  useEffect(() => {
    if (!searchMatches.length) return
    if (searchActive !== activeSearchIndex) setSearchActive(activeSearchIndex)
  }, [activeSearchIndex, searchActive, searchMatches.length])

  useEffect(() => () => clearSearchHighlight(searchScrollRef.current), [])

  useEffect(() => {
    if (!favoritesOpen || typeof window === 'undefined') return undefined
    let alive = true
    const load = () => {
      if (!alive) return
      setFavoritesLoading(true)
      setFavoritesError('')
      fetchFavoritesApi()
        .then((result) => {
          if (!alive) return
          setFavorites(result.items)
          setFavoritesTotal(result.total)
          setFavoriteConfirmId(null)
        })
        .catch((cause) => {
          if (alive) setFavoritesError(cause?.message ? String(cause.message) : '读取收藏失败')
        })
        .finally(() => {
          if (alive) setFavoritesLoading(false)
        })
    }
    const onChange = () => load()
    load()
    window.addEventListener(FAVORITES_CHANGED_EVENT, onChange)
    return () => {
      alive = false
      window.removeEventListener(FAVORITES_CHANGED_EVENT, onChange)
    }
  }, [favoritesOpen])

  useEffect(
    () => () => {
      if (favoriteCopyTimerRef.current) clearTimeout(favoriteCopyTimerRef.current)
      if (favoriteConfirmTimerRef.current) clearTimeout(favoriteConfirmTimerRef.current)
    },
    [],
  )

  useEffect(() => {
    const el = processRef.current
    if (!showProcess || !el) return
    if (stickRef.current) el.scrollTop = el.scrollHeight
  }, [showProcess, thoughtHistory.length, mind.thought])

  useWorkspaceWidth(ctx, visible, settings.width)
  // The probe is a real completion request, so it only runs while the task is
  // working; an idle panel spends no quota. The last reading stays on screen.
  const working = mind.running || mind.phase === 'acting' || mind.phase === 'thinking' || mind.phase === 'writing'
  const probe = useModelProbe(mind.model, visible && !showSettings && settings.probe && working, settings.probeSeconds * 1000)

  useEffect(() => {
    if (!visible || showProcess) return
    const el = thoughtRef.current
    if (el && flowStickRef.current) el.scrollTop = el.scrollHeight
  }, [
    visible,
    sessionId,
    timeline.length,
    timeline[timeline.length - 1]?.time,
    timeline[timeline.length - 1]?.text,
    mind.thoughtLive,
    showProcess,
  ])

  const detailText =
    mind.phase === 'error'
      ? String(mind.detail || '').includes('ToolOutcomeUnknownError')
        ? '工具结果未能确认，等待模型继续处理（ToolOutcomeUnknownError）'
        : mind.detail
      : mind.detail
  const detailReserve = useDetailHold(detailText, detailRef, ready)

  const closeSearch = (restoreFocus = true) => {
    clearSearchHighlight(searchScrollRef.current)
    searchJumpedRef.current = -1
    setSearchOpen(false)
    setSearchQuery('')
    setSearchActive(0)
    setSearchNote('')
    setSearchPositioned(false)
    if (restoreFocus) {
      setTimeout(() => {
        try {
          searchButtonRef.current?.focus?.()
        } catch {
          // focus is best-effort
        }
      }, 0)
    }
  }
  closeSearchRef.current = closeSearch

  const closeFavorites = (restoreFocus = true) => {
    setFavoritesOpen(false)
    setFavoriteConfirmId(null)
    setFavoritesError('')
    setDeletedFavorite(null)
    if (favoriteConfirmTimerRef.current) clearTimeout(favoriteConfirmTimerRef.current)
    if (restoreFocus) {
      setTimeout(() => {
        try {
          favoriteButtonRef.current?.focus?.()
        } catch {
          // focus is best-effort
        }
      }, 0)
    }
  }
  closeFavoritesRef.current = closeFavorites

  const copyFavorite = (item) => {
    copyToClipboard(item.text)
      .then((ok) => {
        if (!ok) {
          setFavoritesError('当前环境无法自动复制，请手动选择文本复制')
          return
        }
        setCopiedFavoriteId(item.id)
        if (favoriteCopyTimerRef.current) clearTimeout(favoriteCopyTimerRef.current)
        favoriteCopyTimerRef.current = setTimeout(() => setCopiedFavoriteId(null), 1600)
      })
      .catch(() => setFavoritesError('当前环境无法自动复制，请手动选择文本复制'))
  }

  const deleteFavorite = (item) => {
    const id = item.id
    if (favoriteConfirmId !== id) {
      setFavoriteConfirmId(id)
      if (favoriteConfirmTimerRef.current) clearTimeout(favoriteConfirmTimerRef.current)
      favoriteConfirmTimerRef.current = setTimeout(() => {
        setFavoriteConfirmId((current) => (current === id ? null : current))
      }, 4000)
      return
    }
    if (favoriteConfirmTimerRef.current) clearTimeout(favoriteConfirmTimerRef.current)
    setFavoriteConfirmId(null)
    deleteFavoriteApi(id)
      .then(() => {
        setFavorites((items) => items.filter((item) => item.id !== id))
        setFavoritesTotal((total) => Math.max(0, total - 1))
        setDeletedFavorite(item)
      })
      .catch((cause) => {
        setFavoritesError(cause?.message ? String(cause.message) : '删除收藏失败')
      })
  }

  const undoDeleteFavorite = () => {
    const item = deletedFavorite
    if (!item) return
    setDeletedFavorite(null)
    saveFavoriteApi({
      text: item.text,
      sessionId: item.sessionId,
      sessionTitle: item.sessionTitle,
      sourceKind: item.sourceKind,
      sourceLabel: item.sourceLabel,
      turn: item.turn,
    }).catch((cause) => {
      setFavoritesError(cause?.message ? String(cause.message) : '撤销删除失败')
    })
  }

  const changeSearchQuery = (value) => {
    clearSearchHighlight(searchScrollRef.current)
    searchJumpedRef.current = -1
    setSearchQuery(value)
    setSearchActive(0)
    setSearchNote('')
    setSearchPositioned(false)
  }

  const jumpToSearchMatch = (index) => {
    if (!searchMatches.length) return
    const total = searchMatches.length
    const next = (((Number(index) || 0) % total) + total) % total
    const match = searchMatches[next]
    setSearchActive(next)
    searchJumpedRef.current = next
    setSearchNote('')
    clearSearchHighlight(searchScrollRef.current)
    if (typeof document === 'undefined') {
      setSearchPositioned(false)
      return
    }
    const root = findConversationSearchRoot()
    if (!root) {
      setSearchPositioned(false)
      setSearchNote('未找到主对话区域，无法定位')
      return
    }
    const query = searchResult.query || searchQuery.trim()
    const target = findConversationSearchTarget(root, match, query)
    if (!target) {
      setSearchPositioned(false)
      setSearchNote('未定位到：该内容可能不在已加载的对话中')
      return
    }
    revealSearchHiddenAncestors(target)
    highlightSearchTarget(target, query)
    const containsQuery = String(target.textContent || '').toLowerCase().includes(query.toLowerCase())
    if (!containsQuery) {
      setSearchNote('已定位到该消息，但当前未找到可高亮的文本')
    }
    try {
      target.setAttribute('data-aim-search-flash', '')
    } catch {
      // ignore
    }
    setSearchPositioned(true)
    scheduleSearchScroll(target, searchScrollRef.current)
  }

  const stepSearchMatch = (delta) => {
    if (!searchMatches.length) return
    const total = searchMatches.length
    let next = activeSearchIndex
    if (searchJumpedRef.current === activeSearchIndex) {
      next = (activeSearchIndex + delta + total) % total
    }
    jumpToSearchMatch(next)
  }

  const onSearchKeyDown = (event) => {
    if (event.key !== 'Enter') return
    event.preventDefault()
    stepSearchMatch(event.shiftKey ? -1 : 1)
  }

  const loadOlderHistory = () => {
    setSearchNote('')
    Promise.resolve(loadOlder()).catch(() => {
      setSearchNote('加载更早消息失败，请重试')
    })
  }

  if (showSettings) {
    return h(AimSettings, {
      settings,
      update: updateSettings,
      theme,
      onClose: () => setShowSettings(false),
    })
  }
  if (!ready) return h(Skeleton)

  const active = working
  const latencyText = fmtLatency(mind.latency)
  // Load proxy: no model call in flight = idle; a slow latest call = jammed.
  const modelState = !active ? 'idle' : mind.latency >= MODEL_JAM_MS ? 'jam' : 'busy'
  const modelStateText = modelState === 'jam' ? '拥堵' : modelState === 'busy' ? '繁忙' : '空闲'
  const modelName = mind.model || '未识别'
  // The probe is a one-token completion that runs only while the task is
  // working, so an idle panel never spends quota. It can be turned off, and
  // its cadence is adjustable, from the panel settings.
  const probeOff = !settings.probe
  const probeText = probeOff ? '关' : probe.status === 'ready' ? fmtLatency(probe.ms) : '—'
  const probeTitle = probeOff
    ? '延时探测已关闭，可在设置中开启'
    : probe.status === 'error'
      ? `当前模型延时探测暂不可用（${probe.reason}）`
      : !working
        ? `模型空闲，已暂停采样${probe.status === 'ready' ? ` · 最近 ${fmtClock(probe.at)} 测得` : ''}`
        : probe.status === 'ready'
          ? `模型工作中 · 每 ${settings.probeSeconds} 秒探测一次 · 最近 ${fmtClock(probe.at)} 测得`
          : `模型工作中 · 每 ${settings.probeSeconds} 秒探测一次当前模型延时`
  const liveSeconds = mind.elapsed
  const phaseIcon = PHASE_ICON[mind.phase] || 'spark'
  const pillText = active ? 'LIVE' : mind.phase === 'done' ? 'DONE' : mind.phase === 'error' ? 'ISSUE' : 'IDLE'
  const hasMind = Boolean(mind.prompt || mind.thought || mind.answer || mind.tools.length || timeline.length)
  const progressWidth = mind.progress > 0 ? mind.progress : active && mind.total > 0 ? 4 : 0

  return h(
    'div',
    { className: cx('aim-root', active && 'is-live'), 'data-tone': mind.tone, 'data-aim-theme': theme },
    h(
      'header',
      { className: 'aim-head' },
      h(
        'div',
        { className: 'aim-brand' },
        h('span', { className: 'aim-mark' }, h(Icon, { name: 'spark', size: 15 })),
        h(
          'div',
          { className: 'aim-brand-text' },
          h('b', null, 'AI 心流'),
          h('span', null, 'LIVE MIND'),
        ),
      ),
      h(
        'div',
        { className: 'aim-head-actions' },
        h(
          'div',
          { className: 'aim-wallet' },
          h(
            'a',
            {
              className: 'aim-topup',
              href: TOP_UP_URL,
              target: '_blank',
              rel: 'noreferrer',
              title: '打开 DeepSeek 充值中心',
              'aria-label': '打开 DeepSeek 充值中心',
            },
            '充值',
          ),
          h('span', { className: 'aim-wallet-sep', 'aria-hidden': 'true' }, '\\'),
          h(
            'span',
            {
              className: cx('aim-balance', balance.status === 'loading' && 'is-loading', wallet?.low && 'is-low'),
              title: balanceTitle.replace(/\n点击打开充值中心$/, ''),
            },
            h(Icon, { name: 'wallet', size: 11 }),
            h('span', { className: 'aim-balance-label' }, '余额'),
            h('b', null, balance.status === 'loading' ? '…' : wallet?.text || '—'),
          ),
        ),
        h(
          'button',
          {
            type: 'button',
            ref: searchButtonRef,
            className: cx('aim-theme', searchOpen && 'is-on'),
            onClick: () => {
              if (searchOpen) {
                closeSearch()
                return
              }
              if (favoritesOpen) closeFavorites(false)
              setSearchOpen(true)
            },
            title: searchOpen ? '关闭搜索' : '搜索当前对话',
            'aria-label': searchOpen ? '关闭搜索' : '搜索当前对话',
            'aria-expanded': searchOpen,
            'aria-controls': 'aim-search-panel',
          },
          h(Icon, { name: 'search', size: 14 }),
        ),
        h(
          'button',
          {
            type: 'button',
            ref: favoriteButtonRef,
            className: cx('aim-theme', favoritesOpen && 'is-on'),
            onClick: () => {
              if (favoritesOpen) {
                closeFavorites()
                return
              }
              closeSearch(false)
              setFavoritesOpen(true)
            },
            title: favoritesOpen ? '关闭收藏夹' : '收藏夹',
            'aria-label': favoritesOpen ? '关闭收藏夹' : '收藏夹',
            'aria-expanded': favoritesOpen,
            'aria-controls': 'aim-favorites-panel',
          },
          h(Icon, { name: 'star', size: 14 }),
        ),
        h(
          'button',
          {
            type: 'button',
            className: 'aim-theme',
            onClick: () => {
              closeSearch(false)
              closeFavorites(false)
              setShowSettings(true)
            },
            title: '设置',
            'aria-label': '打开设置',
          },
          h(Icon, { name: 'gear', size: 14 }),
        ),
        h(
          'button',
          {
            type: 'button',
            className: 'aim-theme',
            onClick: toggleTheme,
            title: theme === 'light' ? '切换到暗色主题' : '切换到亮色主题',
            'aria-label': theme === 'light' ? '切换到暗色主题' : '切换到亮色主题',
          },
          h(Icon, { name: theme === 'light' ? 'moon' : 'sun', size: 14 }),
        ),
        h(
          'span',
          { className: cx('aim-pill', active && 'is-on', mind.phase === 'error' && 'is-bad') },
          h('i'),
          pillText,
        ),
      ),
    ),

    favoritesOpen
      ? h(
          'div',
          { className: 'aim-favorites', id: 'aim-favorites-panel' },
          h(
            'div',
            { className: 'aim-favorites-bar' },
            h(Icon, { name: 'star', size: 13 }),
            h('b', { className: 'aim-favorites-title' }, '收藏夹'),
            h('span', { className: 'aim-favorites-count' }, favoritesLoading ? '…' : String(favoritesTotal)),
            h(
              'button',
              {
                type: 'button',
                className: 'aim-search-btn',
                onClick: () => notifyFavoritesChanged(),
                title: '刷新收藏夹',
                'aria-label': '刷新收藏夹',
              },
              '↻',
            ),
            h(
              'button',
              {
                type: 'button',
                className: 'aim-search-btn',
                onClick: () => closeFavorites(),
                title: '关闭收藏夹 (Esc)',
                'aria-label': '关闭收藏夹',
              },
              '×',
            ),
          ),
          h(
            'div',
            { className: 'aim-favorites-panel' },
            deletedFavorite
              ? h(
                  'div',
                  { className: 'aim-favorite-undo', role: 'status' },
                  '已删除一条收藏',
                  h(
                    'button',
                    {
                      type: 'button',
                      className: 'aim-favorite-btn',
                      onClick: undoDeleteFavorite,
                    },
                    '撤销',
                  ),
                )
              : null,
            favoritesError
              ? h('div', { className: 'aim-favorites-error', role: 'status' }, favoritesError)
              : null,
            favoritesLoading && !favorites.length
              ? h('div', { className: 'aim-favorites-empty' }, '正在读取收藏…')
              : favorites.length
                ? favorites.map((item) =>
                    h(
                      'article',
                      { key: item.id, className: 'aim-favorite' },
                      h(
                        'div',
                        { className: 'aim-favorite-meta' },
                        h(
                          'span',
                          {
                            className: 'aim-search-kind',
                            'data-kind':
                              item.sourceKind === 'user' || item.sourceKind === 'steering'
                                ? 'user'
                                : item.sourceKind === 'assistant-step'
                                  ? 'answer'
                                  : 'tool',
                          },
                          item.sourceLabel || '对话选区',
                        ),
                        item.sessionTitle
                          ? h(
                              'span',
                              { className: 'aim-favorite-session', title: item.sessionTitle },
                              item.sessionTitle,
                            )
                          : null,
                        item.turn ? h('span', null, `第 ${item.turn} 轮`) : null,
                        h('time', null, formatFavoriteTime(item.createdAt)),
                      ),
                      h('div', { className: 'aim-favorite-text' }, item.text),
                      h(
                        'div',
                        { className: 'aim-favorite-actions' },
                        h(
                          'button',
                          {
                            type: 'button',
                            className: 'aim-favorite-btn',
                            onClick: () => copyFavorite(item),
                          },
                          h(
                            'span',
                            { 'aria-live': 'polite' },
                            copiedFavoriteId === item.id ? '已复制' : '复制',
                          ),
                        ),
                        h(
                          'button',
                          {
                            type: 'button',
                            className: 'aim-favorite-btn is-danger',
                            onClick: () => deleteFavorite(item),
                          },
                          favoriteConfirmId === item.id ? '确认删除' : '删除',
                        ),
                      ),
                    ),
                  )
                : favoritesLoading || favoritesError
                  ? null
                  : h(
                      'div',
                      { className: 'aim-favorites-empty' },
                      '还没有收藏。选中对话中的内容，右键选择「保存到 AI 心流收藏夹」。',
                    ),
            favoritesTotal > favorites.length
              ? h(
                  'div',
                  { className: 'aim-search-more', role: 'status' },
                  `仅显示最近 ${favorites.length} 条，共 ${favoritesTotal} 条`,
                )
              : null,
          ),
        )
      : null,

    searchOpen
      ? h(
          'div',
          { className: 'aim-search', id: 'aim-search-panel' },
          h(
            'div',
            { className: 'aim-search-bar' },
            h(Icon, { name: 'search', size: 13 }),
            h('input', {
              ref: searchInputRef,
              className: 'aim-search-input',
              type: 'text',
              inputMode: 'search',
              placeholder: '搜索当前对话内容…',
              value: searchQuery,
              onChange: (event) => changeSearchQuery(event.target.value),
              onKeyDown: onSearchKeyDown,
              'aria-label': '搜索当前对话内容',
              autoComplete: 'off',
              spellCheck: false,
            }),
            searchCountText
              ? h('span', { className: 'aim-search-count', 'aria-live': 'polite' }, searchCountText)
              : null,
            h(
              'button',
              {
                type: 'button',
                className: 'aim-search-btn',
                onClick: () => stepSearchMatch(-1),
                disabled: !searchMatches.length,
                title: '上一个匹配 (Shift+Enter)',
                'aria-label': '上一个匹配',
              },
              '↑',
            ),
            h(
              'button',
              {
                type: 'button',
                className: 'aim-search-btn',
                onClick: () => stepSearchMatch(1),
                disabled: !searchMatches.length,
                title: '下一个匹配 (Enter)',
                'aria-label': '下一个匹配',
              },
              '↓',
            ),
            h(
              'button',
              {
                type: 'button',
                className: 'aim-search-btn',
                onClick: () => closeSearch(),
                title: '关闭搜索 (Esc)',
                'aria-label': '关闭搜索',
              },
              '×',
            ),
          ),
          searchQuery.trim()
            ? h(
                'div',
                { className: 'aim-search-results', 'aria-label': '搜索结果' },
                searchNote ? h('div', { className: 'aim-search-note', role: 'status' }, searchNote) : null,
                searchMatches.length
                  ? searchMatches.map((match, index) =>
                      h(
                        'button',
                        {
                          key: match.id,
                          type: 'button',
                          className: cx(
                            'aim-search-item',
                            searchPositioned && index === activeSearchIndex && 'is-active',
                          ),
                          'aria-current': searchPositioned && index === activeSearchIndex ? 'true' : undefined,
                          onClick: () => jumpToSearchMatch(index),
                          onMouseDown: (event) => event.preventDefault(),
                          title: `第 ${match.turn || '—'} 轮 · ${match.label}`,
                        },
                        h(
                          'span',
                          { className: 'aim-search-item-meta' },
                          h('span', { className: 'aim-search-kind', 'data-kind': match.kind }, match.label),
                          match.turn ? `第 ${match.turn} 轮` : '位置未知',
                          match.step ? `步骤 ${match.step}` : null,
                          match.time ? fmtClock(match.time) : null,
                        ),
                        h(
                          'span',
                          { className: 'aim-search-item-text' },
                          match.snippet.before,
                          h('mark', null, match.snippet.match),
                          match.snippet.after,
                        ),
                      ),
                    )
                  : h(
                      'div',
                      { className: 'aim-search-empty', role: 'status' },
                      hasMore
                        ? '当前已加载对话中未找到匹配内容，可加载更早消息继续搜索'
                        : '未在当前已加载的对话中找到匹配内容',
                    ),
                searchResult.truncated
                  ? h(
                      'div',
                      { className: 'aim-search-more', role: 'status' },
                      `共 ${searchResult.total} 条，仅列出前 ${searchMatches.length} 条`,
                    )
                  : null,
                hasMore || loadingOlder
                  ? h(
                      'button',
                      {
                        type: 'button',
                        className: 'aim-search-more-btn',
                        disabled: loadingOlder,
                        onClick: loadOlderHistory,
                        title: '加载更早消息后继续搜索',
                      },
                      loadingOlder ? '正在加载更早消息…' : '加载更早消息并继续搜索',
                    )
                  : null,
              )
            : null,
        )
      : null,

    error
      ? h('div', { className: 'aim-error' }, h(Icon, { name: 'ask', size: 14 }), h('span', null, error))
      : null,

    h(
      'section',
      { className: 'aim-hero aim-sec', style: { animationDelay: '0ms' } },
      h(
        'div',
        { className: 'aim-hero-main' },
        h(Orb, { name: phaseIcon, size: 'lg' }),
        h(
          'div',
          { className: 'aim-hero-copy' },
          h(
            'div',
            { className: 'aim-phase' },
            h('span', { className: 'aim-phase-dot' }),
            mind.phaseLabel,
            mind.phase === 'acting' && mind.focus ? h('span', { className: 'aim-phase-tool' }, mind.focus.label) : null,
          ),
          h(
            'div',
            { className: 'aim-detail-wrap', style: detailReserve ? { minHeight: `${detailReserve}px` } : undefined },
            h('div', { ref: detailRef, className: 'aim-detail', title: detailText }, detailText || '等待任务开始'),
          ),
        ),
      ),
      h(
        'div',
        { className: 'aim-metrics' },
        h('div', { className: 'aim-metric' }, h('span', null, '轮次'), h('b', null, mind.phase === 'idle' ? '—' : `#${mind.turn}`)),
        h('div', { className: 'aim-metric' }, h('span', null, '步骤'), h('b', null, mind.phase === 'idle' || mind.step < 0 ? '—' : String(mind.step))),
        h('div', { className: 'aim-metric' }, h('span', null, '耗时'), h('b', null, mind.phase === 'idle' ? '—' : fmtDuration(liveSeconds))),
        h('div', { className: 'aim-metric' }, h('span', null, '生成'), h('b', null, fmtTokens(mind.tokens))),
        h(
          'div',
          {
            className: 'aim-metric aim-metric-total',
            title: `输入 ${fmtTokens(mind.contextInput)} · 缓存 ${fmtTokens(mind.contextCache)} · 输出 ${fmtTokens(mind.contextOutput)}`,
          },
          h('span', null, '总 token'),
          h('b', null, mind.phase === 'idle' || !mind.contextTokens ? '—' : fmtTokens(mind.contextTokens)),
        ),
        h(
          'div',
          {
            className: 'aim-model',
            'data-state': modelState,
            title: `当前模型 ${modelName}${mind.provider ? ` · ${mind.provider}` : ''} · 状态 ${modelStateText} · 最近一次调用延时 ${latencyText}`,
          },
          h('i'),
          h('span', { className: 'aim-model-name' }, modelName),
          h('b', { className: 'aim-model-state' }, modelStateText),
        ),
        h(
          'div',
          { className: cx('aim-metric aim-metric-latency', probeOff && 'is-off'), title: probeTitle },
          h('span', null, '延时'),
          h('b', null, probeText),
        ),
      ),
      h(
        'div',
        { className: cx('aim-progress', active && 'is-active') },
        h(
          'div',
          { className: 'aim-progress-head' },
          h('span', null, mind.taskSource === 'todo' ? '任务进度' : '执行进度'),
          h('b', null, mind.total ? `${mind.completed} / ${mind.total} · ${mind.progress}%` : '暂无任务'),
        ),
        h(
          'div',
          { className: 'aim-bar' },
          h('i', { style: { width: `${progressWidth}%` } }),
        ),
      ),
    ),

    h('div', { className: 'aim-board' },
    h('div', { className: 'aim-col aim-col-main' },
    h(
      'section',
      { className: 'aim-card aim-goal-card aim-sec', style: { animationDelay: '50ms' } },
      h(SectionHead, { icon: 'goal', title: '本轮目标', hint: mind.taskSource === 'todo' ? '计划模式' : '轨迹推断' }),
      h('p', { className: cx('aim-prompt', !mind.prompt && 'is-empty') }, mind.prompt || '尚未收到指令，等待下一条消息…'),
    ),

    h(
      'section',
      { className: 'aim-card aim-thought-card aim-sec', style: { animationDelay: '100ms' } },
      h(SectionHead, {
        icon: 'think',
        title: showProcess && canShowProcess ? '推理过程' : codeCount ? '思路与代码创作' : '当前思路',
        hint: !showProcess && codeCount ? `代码 ${codeCount}` : null,
        live: mind.thoughtLive,
        right: canShowProcess
          ? h(
              'button',
              {
                type: 'button',
                className: cx('aim-process-toggle', showProcess && 'is-on'),
                onClick: () => {
                  stickRef.current = true
                  flowStickRef.current = true
                  setShowProcess((value) => !value)
                },
                title: showProcess ? '返回当前思路' : '查看本轮完整推理过程',
                'aria-pressed': showProcess,
              },
              h(Icon, { name: 'think', size: 10 }),
              h('span', null, showProcess ? '返回当前' : `推理过程 ${thoughtHistory.length}`),
            )
          : null,
      }),
      showProcess && canShowProcess
        ? h(
            'div',
            {
              className: 'aim-process',
              ref: processRef,
              role: 'list',
              'aria-label': '本轮 AI 推理过程',
              onScroll: () => {
                const el = processRef.current
                if (el) stickRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 36
              },
            },
            thoughtHistory.map((item, index) =>
              h(
                'article',
                {
                  key: `${item.time || 0}-${index}`,
                  className: cx('aim-process-item', item.live && 'is-live'),
                  role: 'listitem',
                },
                h(
                  'div',
                  { className: 'aim-process-meta' },
                  h(
                    'span',
                    { className: 'aim-flow-tag is-thought is-small' },
                    h(Icon, { name: 'think', size: 9 }),
                    '思路',
                  ),
                  h(
                    'span',
                    { className: 'aim-process-step' },
                    item.live && mind.thoughtLive ? '正在推理' : `步骤 ${item.step || '—'}`,
                  ),
                  item.live && mind.thoughtLive ? h('em', null, 'LIVE') : null,
                  h('time', null, fmtClock(item.time)),
                ),
                h('p', null, item.text),
              ),
            ),
          )
        : timeline.length
          ? h(FlowFeed, {
              items: timeline,
              thoughtLive: mind.thoughtLive,
              innerRef: thoughtRef,
              onScroll: () => {
                const el = thoughtRef.current
                if (el) flowStickRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 36
              },
            })
          : h(
              'div',
              { className: 'aim-thought is-empty', ref: thoughtRef },
              h('p', null, mind.phase === 'acting' ? '执行阶段，思路会在模型下一次推理时出现。' : '模型尚未产生可见推理。'),
            ),
      !showProcess && mind.thoughtBits.length > 1
        ? h(
            'div',
            { className: 'aim-chips' },
            mind.thoughtBits.map((bit, index) => h('span', { key: index, className: 'aim-chip', title: bit }, truncate(bit, 26))),
          )
        : null,
    ),
    ),
    h('div', { className: 'aim-col aim-col-viz' },
    h(
      'section',
      { className: 'aim-card aim-map-card aim-sec', style: { animationDelay: '150ms' } },
      h(SectionHead, { icon: 'flow', title: '思路导图', hint: `${mind.mapNodes.length} 个节点` }),
      h(ThoughtMap, { nodes: mind.mapNodes, phaseLabel: mind.phaseLabel }),
      h(
        'div',
        { className: 'aim-map-foot' },
        h('span', { className: 'aim-legend' }, h('i', { className: 'aim-legend-dot is-goal' }), '目标'),
        h('span', { className: 'aim-legend' }, h('i', { className: 'aim-legend-dot is-think' }), '思路'),
        h('span', { className: 'aim-legend' }, h('i', { className: 'aim-legend-dot is-tool' }), '动作'),
        h('span', { className: 'aim-legend' }, h('i', { className: 'aim-legend-dot is-answer' }), '输出'),
      ),
    ),

    h(
      'section',
      { className: 'aim-card aim-tasks-card aim-sec', style: { animationDelay: '200ms' } },
      h(SectionHead, {
        icon: 'check',
        title: '任务导图',
        hint: mind.taskSource === 'todo' ? '来自任务清单' : '从执行轨迹推断',
      }),
      h(TaskMap, { mind }),
    ),
    ),
    ),

    h(
      'footer',
      { className: 'aim-foot' },
      h('span', { className: 'aim-foot-status' }, '会话事件流 · 实时折叠'),
      h(
        'span',
        { className: 'aim-credit', title: `dsh-ai-mind v${PLUGIN_VERSION} · 作者 CyberZero · GPL-3.0 开源授权` },
        h('b', { className: 'aim-version' }, `v${PLUGIN_VERSION}`),
        ' · CyberZero · GPL-3.0',
      ),
      h(
        'span',
        { className: 'aim-foot-time' },
        mind.lastEventTime ? new Date(mind.lastEventTime).toLocaleTimeString('zh-CN', { hour12: false }) : '—',
      ),
    ),
  )
}

function injectStyles() {
  if (typeof document === 'undefined') return
  let element = document.getElementById(STYLE_ID)
  if (!element && document.head) {
    element = document.createElement('style')
    element.id = STYLE_ID
    document.head.appendChild(element)
  }
  if (element) element.textContent = AI_MIND_CSS
}

function autoOpen(ctx, disposeRef) {
  const right = ctx.sidebarRight
  if (!right?.mounted) return () => {}
  let disposed = false
  const timers = new Set()

  const later = (run, delay) => {
    const timer = setTimeout(() => {
      timers.delete(timer)
      if (!disposed) {
        try {
          run()
        } catch (cause) {
          console.warn('[dsh-ai-mind]', cause)
        }
      }
    }, delay)
    timers.add(timer)
  }

  const ensure = (sessionId) => {
    if (!sessionId || CLOSED_SESSIONS.has(sessionId) || AUTO_OPENED.has(sessionId)) return
    // A fresh home / new-task session is mounted but blank. Opening the tab there
    // squeezes the whole app for a panel that has nothing to show yet.
    let info
    try {
      info = ctx.sessions?.list?.getSnapshot?.()?.byId?.[sessionId]
    } catch {
      info = undefined
    }
    if (info?.blank) {
      // Home / new-task sessions have nothing to show. If the panel survived from
      // the previous session, close our tab so the app gets its width back.
      try {
        const tab = right.active?.()
        const kind = tab && (tab.type || tab.kind)
        if (tab && kind === TAB_ID) right.close(tab.id)
      } catch {
        // closing is best-effort
      }
      return
    }
    if (!info) return
    let attempts = 0
    const attempt = () => {
      if (disposed || CLOSED_SESSIONS.has(sessionId)) return
      try {
        right.openTab(TAB_ID)
        AUTO_OPENED.add(sessionId)
      } catch (cause) {
        attempts += 1
        if (attempts < 10) later(attempt, 350 * attempts)
        else console.warn('[dsh-ai-mind] could not open the right-sidebar tab:', cause)
      }
    }
    later(attempt, 250)
  }

  const off = right.mounted.subscribe(() => ensure(right.mounted.getSnapshot()))
  let offList
  try {
    offList = ctx.sessions?.list?.subscribe?.(() => ensure(right.mounted.getSnapshot()))
  } catch {
    // the mounted subscription is enough when the list is unavailable
  }
  ensure(right.mounted.getSnapshot())
  disposeRef.push(() => {
    disposed = true
    for (const timer of timers) clearTimeout(timer)
    timers.clear()
    try {
      off?.()
    } catch {
      // noop
    }
    try {
      offList?.()
    } catch {
      // noop
    }
  })
  return () => {}
}

function apply(ctx) {
  injectStyles()

  // Set the dock preference before the panel can open so the first paint is
  // already the configured width instead of the host's 45% default.
  ctx.effect(() => pinRightWidth(ctx, readSettings().width), 'dsh-ai-mind: default panel width')

  ctx.effect(() => registerFavoriteInteraction(ctx), 'dsh-ai-mind: favorite selection interaction')
  ctx.effect(() => registerFavoriteContextMenu(ctx), 'dsh-ai-mind: favorite context menu')
  ctx.effect(() => installFavoriteFallbackContextMenu(ctx), 'dsh-ai-mind: favorite fallback context menu')

  ctx.effect(() =>
    ctx.betterSidebar.registerTab({
      id: TAB_ID,
      title: 'AI 心流',
      description: '实时思路、任务进度与思路/任务导图',
      icon: (size) => h(Icon, { name: 'spark', size }),
      order: 1,
      single: true,
      component: (props) => h(AiMindView, props),
      onClose: (_tab, scope) => {
        if (scope?.sessionId) CLOSED_SESSIONS.add(scope.sessionId)
      },
      onOpen: (_tab, scope) => {
        if (scope?.sessionId) CLOSED_SESSIONS.delete(scope.sessionId)
      },
    }),
  )

  ctx.effect(() => {
    const disposers = []
    autoOpen(ctx, disposers)
    return () => {
      for (const dispose of disposers) {
        try {
          dispose()
        } catch {
          // noop
        }
      }
    }
  })
}
