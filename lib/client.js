window.__ModuleLoader__.load({ id: "dsh-ai-mind", factory: (require) => {
var module = { exports: {} }; var exports = module.exports;

'use strict'

/**
 * Pure folding of a DSH client session-event window into the "AI mind" model.
 *
 * Input is the array carried by `session.eventSource` entries:
 *   { type: 'event', event } | { type: 'transient', event }
 * where transient events are live `assistant/live-chunk` frames.
 * No React, no browser APIs — unit-testable in plain Node.
 */

const TOOL_META = {
  bash: { label: '执行命令', icon: 'terminal' },
  read: { label: '读取文件', icon: 'file' },
  read_image: { label: '查看图片', icon: 'image' },
  write: { label: '写入文件', icon: 'file' },
  edit: { label: '修改文件', icon: 'edit' },
  grep: { label: '搜索内容', icon: 'search' },
  glob: { label: '查找文件', icon: 'search' },
  code: { label: '代码操作', icon: 'code' },
  web_search: { label: '网络搜索', icon: 'web' },
  web_fetch: { label: '抓取网页', icon: 'web' },
  todo_write: { label: '更新任务', icon: 'check' },
  ask_user_question: { label: '询问用户', icon: 'ask' },
  subagent: { label: '委派子代理', icon: 'agent' },
  subagent_fork: { label: '委派子代理', icon: 'agent' },
  workflow: { label: '编排子任务', icon: 'flow' },
  job_output: { label: '读取后台任务', icon: 'job' },
  job_list: { label: '查看后台任务', icon: 'job' },
  skill: { label: '加载技能', icon: 'skill' },
  compress: { label: '压缩上下文', icon: 'zip' },
  present: { label: '展示成果', icon: 'present' },
  sidebar_open: { label: '打开侧栏', icon: 'panel' },
  list_agents: { label: '查看代理', icon: 'agent' },
  send_message: { label: '发送消息', icon: 'chat' },
}

const CODE_TOOLS = new Set(['write', 'edit', 'code'])
const CODE_ACTIONS = { write: '创建', edit: '修改', code: '代码操作' }
const CODE_PREVIEW_LIMIT = 6000
const LANGUAGE_BY_EXT = {
  js: 'javascript',
  cjs: 'javascript',
  mjs: 'javascript',
  jsx: 'jsx',
  ts: 'typescript',
  tsx: 'tsx',
  css: 'css',
  html: 'html',
  htm: 'html',
  json: 'json',
  md: 'markdown',
  py: 'python',
  go: 'go',
  rs: 'rust',
  sh: 'bash',
  bash: 'bash',
  zsh: 'bash',
  yml: 'yaml',
  yaml: 'yaml',
  toml: 'toml',
  sql: 'sql',
  c: 'c',
  h: 'c',
  cpp: 'cpp',
  hpp: 'cpp',
  cs: 'csharp',
  java: 'java',
  kt: 'kotlin',
  swift: 'swift',
  rb: 'ruby',
  php: 'php',
  vue: 'vue',
  svelte: 'svelte',
}

const PHASES = {
  idle: { label: '待命', tone: 'muted' },
  waiting: { label: '等待响应', tone: 'muted' },
  thinking: { label: '推理中', tone: 'violet' },
  writing: { label: '组织回答', tone: 'cyan' },
  acting: { label: '执行操作', tone: 'amber' },
  done: { label: '本轮完成', tone: 'green' },
  error: { label: '需要处理', tone: 'red' },
}

function isObject(value) {
  return value !== null && typeof value === 'object'
}

function parseArgs(raw) {
  if (isObject(raw)) return raw
  if (typeof raw !== 'string' || raw.trim() === '') return {}
  try {
    const parsed = JSON.parse(raw)
    return isObject(parsed) ? parsed : {}
  } catch {
    return {}
  }
}

function partText(part) {
  if (typeof part === 'string') return part
  if (!isObject(part)) return ''
  if (typeof part.text === 'string') return part.text
  if (typeof part.content === 'string') return part.content
  if (Array.isArray(part.content)) return part.content.map(partText).join('')
  return ''
}

function contentText(content) {
  if (typeof content === 'string') return content
  if (Array.isArray(content)) return content.map(partText).join('')
  if (isObject(content)) return partText(content)
  return ''
}

function assistantParts(message) {
  const blocks = Array.isArray(message?.content) ? message.content : []
  let reasoning = ''
  let text = ''
  const tools = []
  for (const block of blocks) {
    if (!isObject(block)) continue
    const type = String(block.type || block.kind || '')
    if (type === 'reasoning' || type === 'reasoning-content' || type === 'thinking') {
      reasoning += contentText(block.text ?? block.reasoning ?? block.content)
    } else if (type === 'tool-call' || type === 'tool_call') {
      tools.push({
        id: block.id ?? block.toolCallId ?? block.tool_call_id,
        name: block.name ?? block.toolName ?? 'tool',
        args: parseArgs(block.arguments ?? block.input),
      })
    } else if (type === 'text' || type === 'output') {
      text += contentText(block.text ?? block.content)
    } else if (typeof block.text === 'string' && !type) {
      text += block.text
    }
  }
  if (!reasoning && typeof message?.reasoning === 'string') reasoning = message.reasoning
  if (!reasoning && typeof message?.reasoning_content === 'string') reasoning = message.reasoning_content
  return { reasoning, text, tools }
}

function collapse(value, max = 240) {
  const text = String(value ?? '').replace(/\s+/g, ' ').trim()
  return text.length > max ? `${text.slice(0, max - 1)}…` : text
}

function splitThoughts(text, limit = 3) {
  const cleaned = String(text ?? '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/[`*_>#]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
  if (!cleaned) return []
  const parts = cleaned
    .split(/(?<=[。！？!?；;])\s*|(?<=\.)\s+(?=[A-Z0-9])|\n+/)
    .map((part) => part.trim())
    .filter((part) => part.length >= 6)
  const picked = parts.length ? parts : [cleaned]
  return picked.slice(-limit).map((part) => collapse(part, 88))
}

function firstLine(value, max = 70) {
  const text = collapse(value, max * 2)
  return collapse(text.split(/(?:\n|&&|\|\||;)/)[0], max)
}

function toolMeta(name) {
  const key = String(name || '').toLowerCase()
  const meta = TOOL_META[key]
  if (meta) return meta
  return { label: key ? key.replace(/[-_]+/g, ' ') : '调用工具', icon: 'tool' }
}

function toolTarget(name, args) {
  if (!isObject(args) || !args) return ''
  const key = String(name || '').toLowerCase()
  const pick = (...names) => {
    for (const candidate of names) {
      if (typeof args[candidate] === 'string' && args[candidate].trim()) return args[candidate]
    }
    return ''
  }
  const raw =
    key === 'bash'
      ? pick('description') || pick('command')
      : pick('description', 'file_path', 'path', 'pattern', 'query', 'url', 'question', 'header', 'name', 'prompt')
  if (key === 'bash' && !pick('description') && pick('command')) return firstLine(raw, 64)
  return firstLine(raw, 64)
}

function describeTool(name, args) {
  const meta = toolMeta(name)
  const target = toolTarget(name, args)
  return {
    name: String(name || 'tool'),
    label: meta.label,
    icon: meta.icon,
    target,
    detail: target ? `${meta.label} · ${target}` : meta.label,
  }
}

function languageFromPath(path) {
  const file = String(path || '').split(/[\\/]/).pop() || ''
  const dot = file.lastIndexOf('.')
  if (dot < 0) return ''
  const ext = file.slice(dot + 1).toLowerCase()
  return LANGUAGE_BY_EXT[ext] || ext
}

function countLines(text) {
  const value = String(text || '').replace(/\n$/, '')
  return value ? value.split('\n').length : 0
}

function codeOperation(tool) {
  if (!isObject(tool)) return null
  const name = String(tool.name || '').toLowerCase()
  if (!CODE_TOOLS.has(name)) return null
  const args = parseArgs(tool.args)
  const path = String(args.file_path ?? args.path ?? args.filename ?? '')
  const previousRaw = name === 'edit' ? contentText(args.old_string ?? '') : ''
  const raw =
    name === 'edit'
      ? contentText(args.new_string ?? args.content ?? '')
      : contentText(args.content ?? args.code ?? args.source ?? '')
  const content = raw.length > CODE_PREVIEW_LIMIT ? raw.slice(0, CODE_PREVIEW_LIMIT) : raw
  if (!path && !content) return null
  const file = path ? String(path).split(/[\\/]/).pop() : '未命名文件'
  return {
    id: `code-${tool.id || tool.at || file}`,
    kind: 'code',
    label: '代码创作',
    time: Number(tool.at) || 0,
    step: Number(tool.step) || 0,
    tool: name,
    action: CODE_ACTIONS[name] || '代码操作',
    path,
    file,
    language: languageFromPath(path),
    content,
    truncated: raw.length > content.length,
    lineCount: countLines(raw),
    previousLineCount: countLines(previousRaw),
    status: tool.status || 'done',
    live: tool.status === 'running',
  }
}

function readUsage(usage) {
  if (!isObject(usage)) return { output: 0, input: 0, cacheRead: 0, cacheWrite: 0, total: 0 }
  const output = Number(usage.outputTokens) || 0
  const input = Number(usage.inputTokens) || 0
  const cacheRead = Number(usage.cacheReadTokens) || 0
  const cacheWrite = Number(usage.cacheWriteTokens) || 0
  const total = Number(usage.totalTokens) || input + output + cacheRead + cacheWrite
  return { output, input, cacheRead, cacheWrite, total }
}

function isTodoTool(name) {
  return /^todo_?write$/i.test(String(name || ''))
}

function todoList(raw) {
  if (!Array.isArray(raw)) return null
  return raw.map((item, index) => {
    const status = String(item?.status || '').toLowerCase()
    return {
      id: String(item?.id ?? index),
      content: collapse(item?.content ?? item?.task ?? item?.title ?? `任务 ${index + 1}`, 120),
      status:
        status === 'completed' || status === 'done'
          ? 'completed'
          : status === 'in_progress' || status === 'running' || status === 'active'
            ? 'in_progress'
            : 'pending',
    }
  })
}

function unwrapEntry(entry) {
  if (!isObject(entry)) return undefined
  if (entry.type === 'event' || entry.type === 'transient') return entry.event
  if (entry.type && entry.seq !== undefined) return entry
  return undefined
}

function deriveMind(entries, options = {}) {
  const now = Number(options.now) || Date.now()
  const running = Boolean(options.running)
  const events = []
  const live = []

  for (const entry of Array.isArray(entries) ? entries : []) {
    const event = unwrapEntry(entry)
    if (!event || !event.type) continue
    if (entry?.type === 'transient' || event.type === 'assistant/live-chunk') live.push(event)
    else events.push(event)
  }

  // A real user prompt (not the runtime/time-context snapshots DSH injects).
  let userIndex = -1
  let prompt = ''
  for (let i = 0; i < events.length; i += 1) {
    const event = events[i]
    if (event.type !== 'user/message') continue
    const kind = event.data?.source?.kind
    if (kind && kind !== 'user') continue
    userIndex = i
    prompt = contentText(event.data?.content ?? event.data?.message?.content ?? event.data?.message)
  }

  const lastTurnStart = [...events].reverse().find((event) => event.type === 'turn/start')
  const turn = lastTurnStart?.data?.turn ?? 0
  const tail = userIndex >= 0 ? events.slice(userIndex) : events.slice(-60)

  let step = 0
  let startedAt = lastTurnStart?.time ?? 0
  let lastEventTime = 0
  let lastUserTime = 0
  let lastAssistant = null
  let lastAssistantStep = -1
  let totalOutput = 0
  let windowUsage = null
  let todos = null
  let lastTodoStep = -1
  let modelName = ''
  let modelProvider = ''
  // The durable selection projection is authoritative even before a request.
  const selection = options.selection?.next ?? options.selection?.lastUsed
  if (selection && typeof selection.model === 'string' && selection.model) modelName = selection.model
  if (selection && typeof selection.provider === 'string' && selection.provider) modelProvider = selection.provider
  // Otherwise the tail only covers the current turn; an idle session still
  // knows which model it is configured with from the last durable event.
  if (!modelName) {
    for (let i = events.length - 1; i >= 0; i -= 1) {
      const kind = events[i].type
      if (kind !== 'model/selection' && kind !== 'request/context') continue
      const data = events[i].data || {}
      if (typeof data.model === 'string' && data.model) modelName = data.model
      if (typeof data.provider === 'string' && data.provider) modelProvider = data.provider
      break
    }
  }
  let modelLatency = 0
  let modelLatencyAt = 0
  let requestAt = 0
  const tools = []
  const byCall = new Map()
  const reasoningHistory = []

  for (const event of tail) {
    const data = event.data || {}
    const time = Number(event.time) || 0
    lastEventTime = Math.max(lastEventTime, time)
    if (event.type === 'turn/start') startedAt = time
    if (event.type === 'request/context') {
      if (time > 0) requestAt = time
    }
    if (event.type === 'step/start') {
      if ((data.step || 0) >= step) step = data.step || step
    }
    if (event.type === 'user/message' && event.data?.source?.kind === 'user') lastUserTime = time
    if (event.type === 'assistant/message') {
      lastAssistant = event
      lastAssistantStep = data.step || 0
      if (requestAt && time > requestAt) {
        modelLatency = time - requestAt
        modelLatencyAt = time
        requestAt = 0
      }
      const usage = readUsage(data.usage ?? data.message?.usage)
      totalOutput += usage.output
      windowUsage = usage
      const parts = assistantParts(data.message)
      if (parts.reasoning) {
        const text = collapse(parts.reasoning, 900)
        const prev = reasoningHistory[reasoningHistory.length - 1]
        if (!prev || prev.text !== text) {
          reasoningHistory.push({
            turn: data.turn || turn,
            step: data.step || step,
            time,
            text,
            live: false,
          })
        }
      }
      for (const call of parts.tools) {
        if (!call.name) continue
        const id = call.id || `${event.seq || time}:${call.name}`
        if (isTodoTool(call.name)) {
          const parsed = todoList(call.args?.todos)
          if (parsed) {
            todos = parsed
            lastTodoStep = data.step || step
          }
          continue
        }
        if (byCall.has(id)) continue
        const tool = {
          id,
          name: call.name,
          args: call.args,
          status: 'done',
          step: data.step || 0,
          at: time,
          fromMessage: true,
        }
        tools.push(tool)
        byCall.set(id, tool)
      }
    }
    if (event.type === 'tool/call') {
      const callId = data.callId || data.id
      if (!callId) continue
      if (isTodoTool(data.name)) {
        const parsed = todoList(parseArgs(data.arguments).todos)
        if (parsed) {
          todos = parsed
          lastTodoStep = data.step || step
        }
        continue
      }
      const known = byCall.get(callId)
      if (known) {
        // assistant/message already exposed this call; the tool/call event marks it live.
        known.status = 'running'
        known.name = data.name || known.name
        if (!known.at) known.at = time
        known.rawArgs = typeof data.arguments === 'string' ? data.arguments : known.rawArgs
      } else {
        const tool = {
          id: callId,
          name: data.name || data.toolName || 'tool',
          args: parseArgs(data.arguments),
          rawArgs: typeof data.arguments === 'string' ? data.arguments : '',
          status: 'running',
          step: data.step || 0,
          at: time,
        }
        tools.push(tool)
        byCall.set(callId, tool)
      }
    }
    if (event.type === 'tool/result') {
      const message = data.message || {}
      const callId = message.source?.callId || message.toolCallId || data.callId
      const tool = byCall.get(callId)
      if (tool) {
        tool.status = data.error || message.isError ? 'error' : 'done'
        tool.endedAt = time
        tool.duration = Math.max(0, time - tool.at)
        const text = contentText(message.content)
        if (text) tool.result = collapse(text, 180)
        if (data.error) tool.error = collapse(data.error.reason || data.error.name || '工具执行失败', 140)
      }
    }
    if (event.type === 'todo/write') {
      const parsed = todoList(data.todos)
      if (parsed) {
        todos = parsed
        lastTodoStep = step
      }
    }
  }

  // Live streaming attempt.
  const liveBlocks = new Map()
  let liveText = ''
  let liveReasoning = ''
  let liveToolName = ''
  let liveToolArgs = ''
  let liveStep = 0
  let liveTurn = 0
  let liveAt = 0
  for (const event of live) {
    const data = event.data || {}
    const chunk = data.chunk
    if (!chunk) continue
    liveAt = Math.max(liveAt, Number(event.time) || 0)
    if (data.step) liveStep = data.step
    if (data.turn) liveTurn = data.turn
    if (chunk.type === 'block-start') {
      liveBlocks.set(chunk.index, {
        kind: chunk.blockType || '',
        text: '',
        name: '',
        args: '',
      })
      continue
    }
    const block =
      liveBlocks.get(chunk.index) ||
      (() => {
        const created = { kind: '', text: '', name: '', args: '' }
        liveBlocks.set(chunk.index, created)
        return created
      })()
    if (chunk.type === 'reasoning-delta') block.text += chunk.text || ''
    else if (chunk.type === 'text-delta') block.text += chunk.text || ''
    else if (chunk.type === 'tool-call-delta') {
      if (chunk.name) block.name = chunk.name
      if (chunk.argumentsDelta) block.args += chunk.argumentsDelta
    } else if (chunk.type === 'block-end' && isObject(chunk.block)) {
      const final = chunk.block
      const kind = final.type || final.kind || block.kind
      if (kind === 'tool-call' || kind === 'tool_call') {
        block.name = final.name || block.name
        block.args = typeof final.arguments === 'string' ? final.arguments : block.args
      } else {
        block.text = contentText(final.text ?? final.content) || block.text
      }
      block.kind = kind || block.kind
    }
    if (!block.kind) {
      if (chunk.type === 'reasoning-delta') block.kind = 'reasoning'
      else if (chunk.type === 'text-delta') block.kind = 'text'
      else if (chunk.type === 'tool-call-delta') block.kind = 'tool-call'
    }
  }
  for (const block of liveBlocks.values()) {
    const kind = String(block.kind || '')
    if (kind === 'reasoning' || kind === 'thinking') liveReasoning += block.text
    else if (kind === 'tool-call' || kind === 'tool_call') {
      liveToolName = block.name || liveToolName
      liveToolArgs = block.args || liveToolArgs
    } else if (kind === 'text') liveText += block.text
    else if (block.text) liveText += block.text
  }
  if (liveStep > step) step = liveStep
  if (liveReasoning) {
    const text = collapse(liveReasoning, 900)
    const prev = reasoningHistory[reasoningHistory.length - 1]
    if (prev && prev.text === text) prev.live = true
    else {
      reasoningHistory.push({
        turn: liveTurn || turn,
        step: liveStep || step,
        time: liveAt || now,
        text,
        live: true,
      })
    }
  }
  const thoughtHistory = reasoningHistory.filter((item) => item.text).slice(-20)

  // One chronological feed for the thought card: reasoning snapshots and the
  // file writes/edits the model performs, so "thinking" and "code creation"
  // can be read together instead of the code disappearing into the tool trace.
  const flowItems = thoughtHistory.map((item) => ({
    id: `thought-${item.time || 0}-${item.step || 0}`,
    kind: 'thought',
    label: '思路',
    turn: item.turn,
    step: item.step || 0,
    time: item.time || 0,
    text: item.text,
    live: Boolean(item.live),
  }))
  for (const tool of tools) {
    const code = codeOperation(tool)
    if (code) flowItems.push(code)
  }
  flowItems.sort((a, b) => (a.time || 0) - (b.time || 0) || (a.kind === 'thought' ? -1 : 1))
  const timeline = flowItems.slice(-24)
  const codeCount = flowItems.filter((item) => item.kind === 'code').length

  const assistant = assistantParts(lastAssistant?.data?.message)
  const reasoning = liveReasoning || assistant.reasoning
  const answer = liveText || assistant.text
  const currentStep = step || lastAssistantStep || 0
  // When a plan has not been refreshed for a long stretch, the tool trace is the
  // only honest picture of what the agent is actually doing.
  const todoStale = Boolean(todos) && lastTodoStep > 0 && currentStep - lastTodoStep > 40
  const activeTool = [...tools].reverse().find((tool) => tool.status === 'running')
  const liveTool = liveToolName
    ? {
        id: 'live',
        name: liveToolName,
        args: parseArgs(liveToolArgs),
        status: 'running',
        live: true,
        step: liveStep || currentStep,
        at: liveAt || now,
      }
    : null
  const focusTool = activeTool || liveTool
  const lastTool = tools[tools.length - 1]
  const lastAssistantTime = Number(lastAssistant?.time) || 0
  const lastIsFailure =
    lastTool &&
    lastTool.status === 'error' &&
    !activeTool &&
    !liveTool &&
    (lastTool.endedAt || 0) >= lastAssistantTime

  let phase = 'idle'
  if (!events.length && !live.length) phase = 'idle'
  else if (!running && !prompt && !tools.length && !lastAssistant && !live.length) phase = 'idle'
  else if (lastIsFailure) phase = 'error'
  else if (focusTool) phase = 'acting'
  else if (liveReasoning || reasoning) phase = running ? 'thinking' : lastAssistant ? 'done' : 'thinking'
  else if (liveText) phase = 'writing'
  else if (running) phase = lastAssistant ? 'thinking' : 'waiting'
  else if (lastAssistant) phase = 'done'
  else phase = 'waiting'

  if (!running && phase === 'acting') phase = 'done'
  if (!events.length) phase = 'idle'

  const focus = focusTool ? describeTool(focusTool.name, focusTool.args) : null
  const detail =
    phase === 'acting' && focus
      ? focus.detail
      : phase === 'error'
        ? lastTool?.error || lastTool?.result || '工具执行失败'
        : phase === 'thinking'
          ? splitThoughts(reasoning, 1)[0] || '模型正在推理下一步'
          : phase === 'writing'
            ? '正在生成回复'
            : phase === 'waiting'
              ? '等待模型响应'
              : phase === 'done'
                ? `本轮已完成${tools.length ? ` · ${tools.length} 次工具调用` : ''}`
                : phase === 'idle'
                  ? '等待任务开始'
                  : ''

  const startAt = startedAt || lastUserTime || tail[0]?.time || now
  const endAt = phase === 'done' || phase === 'error' || phase === 'idle' ? lastEventTime || now : now
  const elapsed = Math.max(0, endAt - startAt)

  let taskSource = 'trace'
  let tasks = []
  if (todos && todos.length && !todoStale) {
    taskSource = 'todo'
    tasks = todos.map((todo) => ({
      id: `todo-${todo.id}`,
      title: todo.content,
      status: todo.status === 'in_progress' ? 'in_progress' : todo.status === 'completed' ? 'completed' : 'pending',
    }))
  } else {
    tasks = tools
      .filter((tool) => !isTodoTool(tool.name))
      .slice(-7)
      .map((tool) => {
        const info = describeTool(tool.name, tool.args)
        return {
          id: tool.id,
          title: info.detail,
          status: tool.status === 'done' ? 'completed' : tool.status === 'running' ? 'in_progress' : tool.status === 'error' ? 'error' : 'pending',
          tool: tool.name,
        }
      })
  }
  const activeTask =
    phase === 'acting' && focusTool
      ? {
          id: `active-${focusTool.id}`,
          sourceId: focusTool.id,
          title: describeTool(focusTool.name, focusTool.args).detail,
          tool: focusTool.name,
          status: 'in_progress',
        }
      : null
  const completed = tasks.filter((task) => task.status === 'completed').length
  const progress = tasks.length ? Math.round((completed / tasks.length) * 100) : 0

  const thought = collapse(reasoning, 1600)
  const thoughtBits = splitThoughts(thought, 3)
  const mapNodes = []
  if (prompt) {
    mapNodes.push({ id: 'goal', kind: 'goal', label: '目标', text: collapse(prompt, 64), status: 'completed', active: false })
  }
  for (let i = 0; i < Math.min(2, thoughtBits.length); i += 1) {
    mapNodes.push({ id: `think-${i}`, kind: 'think', label: '思路', text: thoughtBits[i], status: 'completed', active: false })
  }
  const seenTools = new Set()
  for (const tool of tools.filter((item) => !isTodoTool(item.name)).slice(-4)) {
    const info = describeTool(tool.name, tool.args)
    const key = `${info.label}|${info.target}`
    if (seenTools.has(key)) continue
    seenTools.add(key)
    mapNodes.push({
      id: `tool-${tool.id}`,
      kind: 'tool',
      label: info.label,
      text: info.target || info.label,
      status: tool.status,
      active: Boolean(focusTool && focusTool.id === tool.id),
    })
    if (seenTools.size >= 2) break
  }
  if (focusTool && focusTool.live) {
    const info = describeTool(focusTool.name, focusTool.args)
    mapNodes.push({ id: 'now', kind: 'now', label: info.label, text: info.target || info.label, status: 'running', active: true })
  }
  if (answer) {
    mapNodes.push({ id: 'answer', kind: 'answer', label: '输出', text: collapse(answer, 54), status: running ? 'running' : 'completed', active: false })
  }
  if (!mapNodes.length) {
    mapNodes.push({ id: 'idle', kind: 'now', label: '待命', text: '等待 AI 开始工作', status: 'idle', active: false })
  }

  const phaseInfo = PHASES[phase] || PHASES.idle
  return {
    ready: true,
    phase,
    phaseLabel: phaseInfo.label,
    tone: phaseInfo.tone,
    running,
    detail,
    prompt,
    promptShort: collapse(prompt, 90),
    turn: turn || 1,
    step: currentStep || 1,
    thought,
    thoughtBits,
    thoughtHistory,
    thoughtLive: Boolean(liveReasoning),
    timeline,
    codeCount,
    answer: collapse(answer, 700),
    tools,
    focusTool,
    focus: focus ? { label: focus.label, target: focus.target, detail: focus.detail, name: focus.name } : null,
    tasks,
    activeTask,
    taskSource,
    todoStale,
    progress,
    completed,
    total: tasks.length,
    todos: todos || [],
    mapNodes,
    elapsed,
    tokens: totalOutput,
    contextTokens: windowUsage?.total || 0,
    contextInput: windowUsage?.input || 0,
    contextOutput: windowUsage?.output || 0,
    contextCache: (windowUsage?.cacheRead || 0) + (windowUsage?.cacheWrite || 0),
    lastEventTime,
    model: modelName,
    provider: modelProvider,
    latency: modelLatency,
    latencyAt: modelLatencyAt,
    error: lastIsFailure ? lastTool?.error || lastTool?.result || '工具执行失败' : '',
  }
}

function emptyMind(overrides = {}) {
  return {
    ready: false,
    phase: 'idle',
    phaseLabel: PHASES.idle.label,
    tone: 'muted',
    running: false,
    detail: '等待 AI 开始工作',
    prompt: '',
    promptShort: '',
    turn: 1,
    step: 1,
    thought: '',
    thoughtBits: [],
    thoughtHistory: [],
    thoughtLive: false,
    timeline: [],
    codeCount: 0,
    answer: '',
    tools: [],
    focusTool: null,
    focus: null,
    tasks: [],
    activeTask: null,
    taskSource: 'trace',
    todoStale: false,
    progress: 0,
    completed: 0,
    total: 0,
    todos: [],
    mapNodes: [{ id: 'idle', kind: 'now', label: '待命', text: '等待 AI 开始工作', status: 'idle', active: false }],
    elapsed: 0,
    tokens: 0,
    contextTokens: 0,
    contextInput: 0,
    contextOutput: 0,
    contextCache: 0,
    lastEventTime: 0,
    model: '',
    provider: '',
    latency: 0,
    latencyAt: 0,
    error: '',
    ...overrides,
  }
}

function searchTextOfArguments(raw) {
  const parts = []
  const walk = (value) => {
    if (typeof value === 'string') {
      if (value) parts.push(value)
      return
    }
    if (Array.isArray(value)) {
      for (const item of value) walk(item)
      return
    }
    if (isObject(value)) {
      for (const item of Object.values(value)) walk(item)
    }
  }
  walk(parseArgs(raw))
  if (parts.length) return parts.join('\n')
  if (typeof raw === 'string') return raw
  if (raw === undefined || raw === null) return ''
  try {
    return JSON.stringify(raw)
  } catch {
    return String(raw)
  }
}

/**
 * Build the searchable text documents of one loaded conversation window.
 * Every durable user prompt, assistant reply/reasoning, tool call and tool
 * result becomes a document carrying its turn/step/time and a DOM node key
 * recipe the client can resolve against the main chat.
 */
function buildSearchDocs(entries) {
  const docs = []
  const toolNames = new Map()
  let activeTurn = 0

  for (const entry of Array.isArray(entries) ? entries : []) {
    if (entry?.type === 'transient') continue
    const event = unwrapEntry(entry)
    if (!event || !event.type) continue
    if (event.type === 'assistant/live-chunk') continue
    const data = event.data || {}
    const seq = Number(event.seq)
    const time = Number(event.time) || 0
    const dataTurn = Number(data.turn)
    const turn = Number.isFinite(dataTurn) && dataTurn > 0 ? dataTurn : activeTurn
    const step = Number(data.step) || 0
    const push = (kind, label, text, extra = {}) => {
      if (!text || !String(text).trim()) return
      docs.push({
        id: `${kind}:${seq ?? 0}:${docs.length}`,
        kind,
        label,
        text: String(text),
        seq: Number.isFinite(seq) ? seq : 0,
        turn,
        step,
        time,
        ...extra,
      })
    }

    if (event.type === 'turn/start') {
      if (Number.isFinite(dataTurn) && dataTurn > 0) activeTurn = dataTurn
      continue
    }

    if (event.type === 'user/message') {
      const sourceKind = data.source?.kind
      if (sourceKind && sourceKind !== 'user') continue
      const text = contentText(data.content ?? data.message?.content ?? data.message)
      const messageId = data.id ?? data.message?.id
      push('user', '用户', text, { messageId: messageId === undefined || messageId === null ? '' : String(messageId) })
      continue
    }

    if (event.type === 'assistant/message') {
      const message = data.message || {}
      const parts = assistantParts(message)
      push('reasoning', '思路', parts.reasoning)
      push('answer', '回复', parts.text, { messageId: message.id ? String(message.id) : '' })
      continue
    }

    if (event.type === 'tool/call') {
      const callId = data.callId || data.id || ''
      const name = data.name || data.toolName || 'tool'
      if (callId) toolNames.set(String(callId), name)
      const argsText = searchTextOfArguments(data.arguments)
      push('tool', `工具 · ${name}`, argsText || name, {
        callId: callId ? String(callId) : '',
        tool: name,
      })
      continue
    }

    if (event.type === 'tool/result') {
      const message = data.message || {}
      const callId = message.toolCallId || message.source?.callId || data.callId
      const name = callId ? toolNames.get(String(callId)) || '工具' : '工具'
      const text = contentText(message.content)
      push('tool-result', `工具结果 · ${name}`, text, {
        callId: callId ? String(callId) : '',
        tool: name,
      })
    }
  }

  return docs
}

function searchSnippet(text, index, length, radius = 44) {
  const start = Math.max(0, index - radius)
  const end = Math.min(text.length, index + length + radius * 2)
  const normalize = (value) => value.replace(/\s+/g, ' ')
  const before = normalize(text.slice(start, index)).replace(/^\s+/, '')
  const match = normalize(text.slice(index, index + length)).trim() || text.slice(index, index + length)
  const after = normalize(text.slice(index + length, end)).replace(/\s+$/, '')
  return {
    before: `${start > 0 ? '…' : ''}${before}`,
    match,
    after: `${after}${end < text.length ? '…' : ''}`,
  }
}

/**
 * Find searchable conversation documents containing `query` (case-insensitive).
 * Returns each matching document with its first match and a highlighted snippet.
 */
function searchDocs(docs, query, options = {}) {
  const q = String(query ?? '').trim()
  const limit = Number.isInteger(options.limit) && options.limit > 0 ? options.limit : 200
  if (!q || !Array.isArray(docs)) return { query: q, total: 0, matches: [], truncated: false }
  const needle = q.toLowerCase()
  const matches = []
  let total = 0
  for (const doc of docs) {
    if (!isObject(doc)) continue
    const text = String(doc.text ?? '')
    const index = text.toLowerCase().indexOf(needle)
    if (index < 0) continue
    total += 1
    if (matches.length >= limit) continue
    matches.push({
      ...doc,
      matchIndex: index,
      matchLength: q.length,
      snippet: searchSnippet(text, index, q.length),
    })
  }
  return { query: q, total, matches, truncated: total > matches.length }
}



const AI_MIND_VERSION = "0.1.18";
const AI_MIND_CSS = ".aim-root {\n  --bg: #080b14;\n  --panel: rgba(255, 255, 255, 0.035);\n  --line: rgba(255, 255, 255, 0.08);\n  --text: #eaf0ff;\n  --muted: #8b96b3;\n  --dim: #5c6684;\n  --acc: #8b7dff;\n  --acc2: #5ee0ff;\n  --good: #4ade9c;\n  --warn: #ffb86b;\n  --bad: #ff6b8a;\n  position: relative;\n  display: flex;\n  flex-direction: column;\n  gap: 12px;\n  height: 100%;\n  min-height: 100%;\n  box-sizing: border-box;\n  padding: 16px 14px 18px;\n  overflow-x: hidden;\n  overflow-y: auto;\n  color: var(--text);\n  font-family: Inter, \"Outfit\", ui-sans-serif, system-ui, -apple-system, \"PingFang SC\", \"Microsoft YaHei\", sans-serif;\n  font-size: 13px;\n  line-height: 1.5;\n  background:\n    radial-gradient(120% 55% at 100% -10%, rgba(139, 125, 255, 0.2), transparent 60%),\n    radial-gradient(90% 45% at -10% 105%, rgba(94, 224, 255, 0.1), transparent 60%),\n    linear-gradient(180deg, #0a0e1a 0%, #080b14 60%, #070a12 100%);\n  isolation: isolate;\n  scrollbar-color: rgba(255, 255, 255, 0.16) transparent;\n  scrollbar-width: thin;\n}\n\n.aim-root *,\n.aim-root *::before,\n.aim-root *::after {\n  box-sizing: border-box;\n}\n\n/* Keep sections at their natural height; the root, not the flex items, scrolls. */\n.aim-root > * {\n  flex: 0 0 auto;\n}\n\n.aim-root::before {\n  content: \"\";\n  position: absolute;\n  inset: 0;\n  z-index: -1;\n  pointer-events: none;\n  background-image:\n    linear-gradient(rgba(255, 255, 255, 0.028) 1px, transparent 1px),\n    linear-gradient(90deg, rgba(255, 255, 255, 0.028) 1px, transparent 1px);\n  background-size: 26px 26px;\n  mask-image: linear-gradient(180deg, rgba(0, 0, 0, 0.75), transparent 70%);\n}\n\n.aim-root::-webkit-scrollbar {\n  width: 6px;\n}\n\n.aim-root::-webkit-scrollbar-thumb {\n  background: rgba(255, 255, 255, 0.14);\n  border-radius: 99px;\n}\n\n.aim-root[data-tone=\"violet\"] {\n  --acc: #9a8bff;\n  --acc2: #71d7ff;\n}\n\n.aim-root[data-tone=\"cyan\"] {\n  --acc: #5ee0ff;\n  --acc2: #7c8dff;\n}\n\n.aim-root[data-tone=\"amber\"] {\n  --acc: #ffb86b;\n  --acc2: #ff8e6b;\n}\n\n.aim-root[data-tone=\"green\"] {\n  --acc: #4ade9c;\n  --acc2: #6ee7ff;\n}\n\n.aim-root[data-tone=\"red\"] {\n  --acc: #ff6b8a;\n  --acc2: #ffa26b;\n}\n\n.aim-root[data-tone=\"muted\"] {\n  --acc: #8b93ad;\n  --acc2: #6ea8c9;\n}\n\n.aim-icon {\n  display: block;\n  flex: 0 0 auto;\n}\n\n.aim-head {\n  display: flex;\n  flex: 0 0 auto;\n  align-items: center;\n  justify-content: space-between;\n  gap: 8px;\n}\n\n.aim-brand {\n  display: flex;\n  align-items: center;\n  gap: 9px;\n  min-width: 0;\n}\n\n.aim-mark {\n  display: grid;\n  place-items: center;\n  width: 28px;\n  height: 28px;\n  border-radius: 9px;\n  color: #0a0d18;\n  background: linear-gradient(135deg, var(--acc), var(--acc2));\n  box-shadow: 0 4px 18px color-mix(in srgb, var(--acc) 35%, transparent);\n}\n\n.aim-brand-text {\n  display: flex;\n  flex-direction: column;\n  min-width: 0;\n  line-height: 1.05;\n}\n\n.aim-brand-text b {\n  font-size: 14px;\n  font-weight: 650;\n  letter-spacing: 0.2px;\n}\n\n.aim-brand-text span {\n  margin-top: 3px;\n  font-size: 8.5px;\n  font-weight: 600;\n  letter-spacing: 0.22em;\n  color: var(--dim);\n}\n\n.aim-pill {\n  display: inline-flex;\n  align-items: center;\n  gap: 5px;\n  padding: 4px 8px;\n  border: 1px solid var(--line);\n  border-radius: 99px;\n  background: rgba(255, 255, 255, 0.03);\n  color: var(--muted);\n  font-size: 9px;\n  font-weight: 700;\n  letter-spacing: 0.14em;\n  font-variant-numeric: tabular-nums;\n}\n\n.aim-pill i {\n  width: 5px;\n  height: 5px;\n  border-radius: 50%;\n  background: var(--dim);\n}\n\n.aim-pill.is-on {\n  color: var(--good);\n  border-color: color-mix(in srgb, var(--good) 30%, transparent);\n  background: color-mix(in srgb, var(--good) 8%, transparent);\n}\n\n.aim-pill.is-on i {\n  background: var(--good);\n  box-shadow: 0 0 0 3px color-mix(in srgb, var(--good) 16%, transparent);\n  animation: aim-pulse 1.8s infinite;\n}\n\n.aim-error {\n  display: flex;\n  align-items: flex-start;\n  gap: 8px;\n  padding: 9px 10px;\n  border: 1px solid rgba(255, 107, 138, 0.22);\n  border-radius: 12px;\n  background: rgba(255, 107, 138, 0.08);\n  color: #ffb3c2;\n  font-size: 11.5px;\n}\n\n.aim-hero {\n  position: relative;\n  display: flex;\n  flex-direction: column;\n  gap: 12px;\n  padding: 15px 14px 13px;\n  overflow: hidden;\n  border: 1px solid var(--line);\n  border-radius: 18px;\n  background: linear-gradient(160deg, rgba(255, 255, 255, 0.055), rgba(255, 255, 255, 0.018));\n  box-shadow: 0 10px 30px rgba(0, 0, 0, 0.28), inset 0 1px 0 rgba(255, 255, 255, 0.05);\n}\n\n.aim-hero::after {\n  content: \"\";\n  position: absolute;\n  inset: -40% -20% auto;\n  height: 70%;\n  pointer-events: none;\n  background: radial-gradient(closest-side, color-mix(in srgb, var(--acc) 22%, transparent), transparent);\n  filter: blur(6px);\n}\n\n.aim-hero-main {\n  position: relative;\n  z-index: 1;\n  display: flex;\n  align-items: center;\n  gap: 12px;\n}\n\n.aim-hero-copy {\n  flex: 1;\n  min-width: 0;\n}\n\n.aim-phase {\n  display: flex;\n  flex-wrap: wrap;\n  align-items: center;\n  gap: 7px;\n  font-size: 15px;\n  font-weight: 650;\n  letter-spacing: 0.1px;\n}\n\n.aim-phase-dot {\n  width: 6px;\n  height: 6px;\n  border-radius: 50%;\n  background: var(--acc);\n  box-shadow: 0 0 10px var(--acc);\n}\n\n.aim-root.is-live .aim-phase-dot {\n  animation: aim-pulse 1.6s infinite;\n}\n\n.aim-phase-tool {\n  min-width: 0;\n  max-width: 100%;\n  color: var(--acc);\n  font-size: 10px;\n  font-weight: 600;\n  line-height: 1.35;\n  overflow-wrap: anywhere;\n  white-space: normal;\n}\n\n.aim-detail {\n  display: -webkit-box;\n  overflow: hidden;\n  color: var(--muted);\n  font-size: 11.5px;\n  line-height: 1.4;\n  -webkit-box-orient: vertical;\n  -webkit-line-clamp: 2;\n}\n\n.aim-orb {\n  position: relative;\n  display: grid;\n  flex: 0 0 auto;\n  place-items: center;\n  border-radius: 50%;\n}\n\n.aim-orb-lg {\n  width: 46px;\n  height: 46px;\n}\n\n.aim-orb-md {\n  width: 34px;\n  height: 34px;\n}\n\n.aim-orb-halo {\n  position: absolute;\n  inset: -7px;\n  border-radius: 50%;\n  background: radial-gradient(circle, color-mix(in srgb, var(--acc) 42%, transparent), transparent 68%);\n  filter: blur(2px);\n  animation: aim-breathe 3.4s ease-in-out infinite;\n}\n\n.aim-orb-core {\n  position: absolute;\n  inset: 5px;\n  border-radius: 50%;\n  background: conic-gradient(from 0deg, var(--acc), var(--acc2), var(--acc));\n  box-shadow: 0 0 18px color-mix(in srgb, var(--acc) 45%, transparent);\n  animation: aim-spin 8s linear infinite;\n}\n\n.aim-orb-core::after {\n  content: \"\";\n  position: absolute;\n  inset: 7px;\n  border-radius: 50%;\n  background: #0a0e18;\n}\n\n.aim-orb-md .aim-orb-core {\n  inset: 4px;\n}\n\n.aim-orb-md .aim-orb-core::after {\n  inset: 5px;\n}\n\n.aim-orb-glyph {\n  position: relative;\n  z-index: 1;\n  color: #eaf0ff;\n  filter: drop-shadow(0 0 6px var(--acc));\n}\n\n.aim-metrics {\n  position: relative;\n  z-index: 1;\n  display: flex;\n  flex-wrap: wrap;\n  align-items: baseline;\n  gap: 2px 12px;\n}\n\n.aim-metric {\n  display: inline-flex;\n  align-items: baseline;\n  gap: 4px;\n  min-width: 0;\n}\n\n.aim-metric span {\n  color: var(--dim);\n  font-size: 9px;\n  font-weight: 600;\n  letter-spacing: 0.08em;\n}\n\n.aim-metric-total b {\n  color: var(--acc2);\n}\n\n.aim-metric b {\n  overflow: hidden;\n  font-size: 11px;\n  font-weight: 650;\n  font-variant-numeric: tabular-nums;\n  text-overflow: ellipsis;\n  white-space: nowrap;\n}\n\n/* Model readout closes the metrics row: same label/value rhythm, so the name\n   no longer inherits the 13px root size and the state reads as a label. */\n.aim-model {\n  display: inline-flex;\n  align-items: baseline;\n  gap: 4px;\n  min-width: 0;\n  max-width: 100%;\n}\n\n.aim-model i {\n  flex: 0 0 auto;\n  align-self: center;\n  width: 5px;\n  height: 5px;\n  border-radius: 50%;\n  background: var(--dim);\n}\n\n.aim-model[data-state=\"busy\"] i {\n  background: var(--acc2);\n  box-shadow: 0 0 0 3px color-mix(in srgb, var(--acc2) 14%, transparent);\n}\n\n.aim-model[data-state=\"jam\"] i {\n  background: var(--bad);\n}\n\n.aim-model-name {\n  overflow: hidden;\n  min-width: 0;\n  color: var(--text);\n  font-size: 11px;\n  font-weight: 650;\n  text-overflow: ellipsis;\n  white-space: nowrap;\n}\n\n.aim-model-state {\n  color: var(--dim);\n  font-size: 9px;\n  font-weight: 600;\n  letter-spacing: 0.08em;\n}\n\n.aim-model[data-state=\"busy\"] .aim-model-state {\n  color: var(--acc2);\n}\n\n.aim-model[data-state=\"jam\"] .aim-model-state {\n  color: var(--bad);\n}\n\n.aim-progress {\n  position: relative;\n  z-index: 1;\n  display: flex;\n  flex-direction: column;\n  gap: 6px;\n}\n\n.aim-progress-head {\n  display: flex;\n  align-items: baseline;\n  justify-content: space-between;\n  color: var(--muted);\n  font-size: 10px;\n}\n\n.aim-progress-head b {\n  color: var(--text);\n  font-size: 10px;\n  font-weight: 600;\n  font-variant-numeric: tabular-nums;\n}\n\n.aim-bar {\n  position: relative;\n  height: 5px;\n  overflow: hidden;\n  border-radius: 99px;\n  background: rgba(255, 255, 255, 0.06);\n}\n\n.aim-bar > i {\n  display: block;\n  height: 100%;\n  border-radius: inherit;\n  background: linear-gradient(90deg, var(--acc), var(--acc2));\n  box-shadow: 0 0 12px color-mix(in srgb, var(--acc) 60%, transparent);\n  transition: width 0.55s cubic-bezier(0.22, 0.8, 0.24, 1);\n}\n\n.aim-progress.is-active .aim-bar::after {\n  content: \"\";\n  position: absolute;\n  inset: 0;\n  background: linear-gradient(90deg, transparent, rgba(255, 255, 255, 0.32), transparent);\n  animation: aim-sweep 1.7s linear infinite;\n}\n\n.aim-card {\n  display: flex;\n  flex-direction: column;\n  gap: 9px;\n  padding: 13px 13px 14px;\n  border: 1px solid var(--line);\n  border-radius: 16px;\n  background: linear-gradient(165deg, rgba(255, 255, 255, 0.042), rgba(255, 255, 255, 0.014));\n  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.04);\n}\n\n.aim-sec-head {\n  display: flex;\n  align-items: center;\n  gap: 7px;\n  min-width: 0;\n}\n\n.aim-sec-icon {\n  display: grid;\n  flex: 0 0 auto;\n  place-items: center;\n  width: 22px;\n  height: 22px;\n  border: 1px solid color-mix(in srgb, var(--acc) 18%, transparent);\n  border-radius: 7px;\n  background: color-mix(in srgb, var(--acc) 9%, transparent);\n  color: var(--acc);\n}\n\n.aim-sec-title {\n  font-size: 12px;\n  font-weight: 650;\n  letter-spacing: 0.02em;\n  white-space: nowrap;\n}\n\n.aim-sec-hint {\n  flex: 1;\n  margin-left: 2px;\n  overflow: hidden;\n  color: var(--dim);\n  font-size: 9.5px;\n  text-align: right;\n  text-overflow: ellipsis;\n  white-space: nowrap;\n}\n\n.aim-sec-live {\n  display: inline-flex;\n  flex: 0 0 auto;\n  align-items: center;\n  gap: 4px;\n  margin-left: auto;\n  color: var(--acc);\n  font-size: 8px;\n  font-weight: 700;\n  letter-spacing: 0.14em;\n}\n\n.aim-sec-live i {\n  width: 4px;\n  height: 4px;\n  border-radius: 50%;\n  background: var(--acc);\n  animation: aim-pulse 1.4s infinite;\n}\n\n.aim-sec-live + .aim-sec-hint {\n  flex: 0 0 auto;\n  margin-left: 0;\n}\n\n.aim-prompt {\n  position: relative;\n  margin: 0;\n  padding-left: 10px;\n  border-left: 2px solid color-mix(in srgb, var(--acc) 55%, transparent);\n  color: #dbe4ff;\n  font-size: 12.5px;\n  line-height: 1.55;\n  overflow-wrap: anywhere;\n  white-space: pre-wrap;\n}\n\n.aim-prompt.is-empty {\n  border-left-color: var(--line);\n  color: var(--dim);\n}\n\n.aim-thought {\n  position: relative;\n  max-height: 180px;\n  padding: 10px 11px;\n  overflow: auto;\n  border: 1px solid rgba(255, 255, 255, 0.055);\n  border-radius: 11px;\n  background: rgba(0, 0, 0, 0.22);\n  scrollbar-color: rgba(255, 255, 255, 0.15) transparent;\n  scrollbar-width: thin;\n}\n\n.aim-thought::-webkit-scrollbar {\n  width: 4px;\n}\n\n.aim-thought p {\n  margin: 0;\n  color: #c9d4f2;\n  font-size: 12px;\n  line-height: 1.65;\n  overflow-wrap: anywhere;\n  white-space: pre-wrap;\n}\n\n.aim-thought.is-empty p {\n  color: var(--dim);\n  font-size: 11.5px;\n}\n\n.aim-caret {\n  display: inline-block;\n  width: 6px;\n  height: 12px;\n  margin-left: 2px;\n  border-radius: 1px;\n  background: var(--acc);\n  vertical-align: -1px;\n  animation: aim-blink 1s steps(1) infinite;\n}\n\n.aim-chips {\n  display: flex;\n  flex-wrap: wrap;\n  gap: 5px;\n}\n\n.aim-chip {\n  max-width: 100%;\n  overflow: hidden;\n  padding: 2px 7px;\n  border: 1px solid var(--line);\n  border-radius: 99px;\n  background: rgba(255, 255, 255, 0.025);\n  color: var(--muted);\n  font-size: 9.5px;\n  text-overflow: ellipsis;\n  white-space: nowrap;\n}\n\n.aim-process-toggle {\n  display: inline-flex;\n  flex: 0 0 auto;\n  align-items: center;\n  gap: 4px;\n  margin-left: auto;\n  padding: 3px 8px;\n  border: 1px solid color-mix(in srgb, var(--acc) 22%, transparent);\n  border-radius: 999px;\n  background: color-mix(in srgb, var(--acc) 8%, transparent);\n  color: var(--muted);\n  font: inherit;\n  font-size: 9px;\n  font-weight: 600;\n  letter-spacing: 0.02em;\n  cursor: pointer;\n  transition: color 160ms ease, border-color 160ms ease, background 160ms ease;\n}\n\n.aim-sec-live + .aim-process-toggle {\n  margin-left: 0;\n}\n\n.aim-process-toggle:hover,\n.aim-process-toggle.is-on {\n  border-color: color-mix(in srgb, var(--acc) 45%, transparent);\n  background: color-mix(in srgb, var(--acc) 14%, transparent);\n  color: var(--acc);\n}\n\n.aim-process-toggle:focus-visible {\n  outline: 2px solid color-mix(in srgb, var(--acc) 55%, transparent);\n  outline-offset: 1px;\n}\n\n.aim-process {\n  display: flex;\n  flex: 1 1 auto;\n  flex-direction: column;\n  gap: 10px;\n  min-height: 0;\n  padding: 8px 8px 8px 14px;\n  overflow: auto;\n  border: 1px solid rgba(255, 255, 255, 0.055);\n  border-radius: 11px;\n  background: rgba(0, 0, 0, 0.18);\n  scrollbar-color: rgba(255, 255, 255, 0.15) transparent;\n  scrollbar-width: thin;\n}\n\n.aim-process::-webkit-scrollbar {\n  width: 4px;\n}\n\n.aim-process-item {\n  position: relative;\n  flex: 0 0 auto;\n  padding-left: 10px;\n  border-left: 1px solid rgba(255, 255, 255, 0.1);\n}\n\n.aim-process-item::before {\n  content: \"\";\n  position: absolute;\n  top: 6px;\n  left: -3.5px;\n  width: 6px;\n  height: 6px;\n  border-radius: 50%;\n  background: color-mix(in srgb, var(--acc) 70%, #ffffff);\n  box-shadow: 0 0 0 2px color-mix(in srgb, var(--acc) 10%, transparent);\n}\n\n.aim-process-item.is-live::before {\n  animation: aim-pulse 1.4s infinite;\n  box-shadow: 0 0 8px var(--acc);\n}\n\n.aim-process-meta {\n  display: flex;\n  align-items: center;\n  gap: 6px;\n  color: var(--dim);\n  font-size: 9px;\n  letter-spacing: 0.03em;\n}\n\n.aim-process-step {\n  color: var(--muted);\n  font-weight: 650;\n}\n\n.aim-process-meta em {\n  color: var(--acc);\n  font-size: 8px;\n  font-style: normal;\n  font-weight: 700;\n  letter-spacing: 0.1em;\n}\n\n.aim-process-meta time {\n  margin-left: auto;\n  font-variant-numeric: tabular-nums;\n}\n\n.aim-process-item p {\n  margin: 3px 0 0;\n  color: #c9d4f2;\n  font-size: 11.5px;\n  line-height: 1.72;\n  overflow-wrap: anywhere;\n  white-space: pre-wrap;\n}\n\n/* Timeline: thoughts and code creation share one chronological feed. */\n.aim-flow {\n  display: flex;\n  flex-direction: column;\n  gap: 0;\n  padding: 9px 10px 10px;\n}\n\n.aim-flow-time {\n  display: flex;\n  flex: 0 0 auto;\n  align-items: center;\n  gap: 7px;\n  margin: 11px 0 9px;\n  color: var(--dim);\n  font-size: 8.5px;\n  font-variant-numeric: tabular-nums;\n  letter-spacing: 0.1em;\n}\n\n.aim-flow-time:first-child {\n  margin-top: 0;\n}\n\n.aim-flow-time i {\n  flex: 1 1 auto;\n  height: 1px;\n  background: linear-gradient(90deg, transparent, rgba(255, 255, 255, 0.13), transparent);\n}\n\n.aim-flow-time span {\n  flex: 0 0 auto;\n  padding: 0 2px;\n}\n\n.aim-flow-item {\n  position: relative;\n  display: flex;\n  flex: 0 0 auto;\n  flex-direction: column;\n  gap: 4px;\n  padding: 0 0 10px 10px;\n  border-left: 1px solid rgba(255, 255, 255, 0.09);\n}\n\n.aim-flow-item:last-child {\n  padding-bottom: 0;\n  border-left-color: transparent;\n}\n\n.aim-flow-item::before {\n  content: \"\";\n  position: absolute;\n  top: 5px;\n  left: -3.5px;\n  width: 6px;\n  height: 6px;\n  border-radius: 50%;\n  background: color-mix(in srgb, var(--acc) 72%, #ffffff);\n  box-shadow: 0 0 0 2px color-mix(in srgb, var(--acc) 10%, transparent);\n}\n\n.aim-flow-item.is-thought {\n  border-left-color: color-mix(in srgb, var(--acc) 22%, transparent);\n}\n\n.aim-flow-item.is-code {\n  border-left-color: color-mix(in srgb, var(--good) 24%, transparent);\n}\n\n.aim-flow-item.is-code::before {\n  background: color-mix(in srgb, var(--good) 78%, #ffffff);\n  box-shadow: 0 0 0 2px color-mix(in srgb, var(--good) 11%, transparent);\n}\n\n.aim-flow-item.is-live::before {\n  animation: aim-pulse 1.4s infinite;\n}\n\n.aim-flow-item.is-code.is-live::before {\n  box-shadow: 0 0 8px var(--good);\n}\n\n.aim-flow-meta {\n  display: flex;\n  align-items: center;\n  gap: 6px;\n  min-width: 0;\n  color: var(--dim);\n  font-size: 9px;\n}\n\n.aim-flow-tag {\n  display: inline-flex;\n  flex: 0 0 auto;\n  align-items: center;\n  gap: 3px;\n  padding: 1.5px 6px;\n  border: 1px solid transparent;\n  border-radius: 999px;\n  font-size: 8.5px;\n  font-weight: 750;\n  letter-spacing: 0.045em;\n  line-height: 1.35;\n}\n\n.aim-flow-tag.is-thought {\n  border-color: color-mix(in srgb, var(--acc) 24%, transparent);\n  background: color-mix(in srgb, var(--acc) 9%, transparent);\n  color: var(--acc);\n}\n\n.aim-flow-tag.is-code {\n  border-color: color-mix(in srgb, var(--good) 26%, transparent);\n  background: color-mix(in srgb, var(--good) 9%, transparent);\n  color: var(--good);\n}\n\n.aim-flow-tag.is-small {\n  padding: 0.5px 5px;\n  font-size: 8px;\n}\n\n.aim-flow-file {\n  min-width: 0;\n  overflow: hidden;\n  color: var(--muted);\n  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;\n  font-size: 9px;\n  font-weight: 600;\n  text-overflow: ellipsis;\n  white-space: nowrap;\n}\n\n.aim-flow-step {\n  color: var(--dim);\n  font-size: 9px;\n}\n\n.aim-flow-meta em {\n  margin-left: auto;\n  color: var(--acc);\n  font-size: 8px;\n  font-style: normal;\n  font-weight: 700;\n  letter-spacing: 0.1em;\n}\n\n.aim-flow-item.is-code .aim-flow-meta em {\n  color: var(--good);\n}\n\n.aim-flow-item > p {\n  margin: 1px 0 0;\n}\n\n.aim-code {\n  overflow: hidden;\n  border: 1px solid rgba(255, 255, 255, 0.075);\n  border-radius: 9px;\n  background: rgba(0, 0, 0, 0.32);\n}\n\n.aim-code.is-live {\n  border-color: color-mix(in srgb, var(--good) 34%, transparent);\n  box-shadow: 0 0 0 1px color-mix(in srgb, var(--good) 10%, transparent);\n}\n\n.aim-code-head {\n  display: flex;\n  align-items: center;\n  gap: 6px;\n  padding: 5px 8px;\n  border-bottom: 1px solid rgba(255, 255, 255, 0.06);\n  background: linear-gradient(180deg, rgba(255, 255, 255, 0.055), rgba(255, 255, 255, 0.015));\n}\n\n.aim-code-dots {\n  display: inline-flex;\n  flex: 0 0 auto;\n  gap: 3px;\n}\n\n.aim-code-dots i {\n  width: 5px;\n  height: 5px;\n  border-radius: 50%;\n  background: var(--dim);\n  opacity: 0.65;\n}\n\n.aim-code-dots i:nth-child(1) {\n  background: #f87171;\n}\n\n.aim-code-dots i:nth-child(2) {\n  background: #fbbf24;\n}\n\n.aim-code-dots i:nth-child(3) {\n  background: #4ade80;\n}\n\n.aim-code-file {\n  min-width: 0;\n  overflow: hidden;\n  color: #dbe4ff;\n  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;\n  font-size: 9.5px;\n  font-weight: 600;\n  text-overflow: ellipsis;\n  white-space: nowrap;\n}\n\n.aim-code-lines,\n.aim-code-diff {\n  flex: 0 0 auto;\n  margin-left: auto;\n  color: var(--good);\n  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;\n  font-size: 8.5px;\n  font-variant-numeric: tabular-nums;\n}\n\n.aim-code-diff {\n  color: var(--muted);\n}\n\n.aim-code-lang {\n  flex: 0 0 auto;\n  padding: 0 4px;\n  border: 1px solid rgba(255, 255, 255, 0.1);\n  border-radius: 3px;\n  color: var(--dim);\n  font-size: 7.5px;\n  letter-spacing: 0.08em;\n  line-height: 1.5;\n  text-transform: uppercase;\n}\n\n.aim-code-path {\n  display: block;\n  padding: 4px 8px 0;\n  overflow: hidden;\n  color: var(--dim);\n  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;\n  font-size: 8.5px;\n  text-overflow: ellipsis;\n  white-space: nowrap;\n}\n\n.aim-code-body {\n  max-height: 200px;\n  margin: 0;\n  padding: 7px 9px 8px;\n  overflow: auto;\n  color: #c9d4f2;\n  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;\n  font-size: 9.5px;\n  line-height: 1.55;\n  tab-size: 2;\n  scrollbar-color: rgba(255, 255, 255, 0.15) transparent;\n  scrollbar-width: thin;\n}\n\n.aim-code-body code {\n  font-family: inherit;\n  overflow-wrap: anywhere;\n  white-space: pre-wrap;\n}\n\n.aim-code-more {\n  padding: 4px 8px 5px;\n  border-top: 1px solid rgba(255, 255, 255, 0.06);\n  color: var(--dim);\n  font-size: 8.5px;\n}\n\n.aim-map-card {\n  padding-bottom: 10px;\n}\n\n.aim-map {\n  position: relative;\n  width: 100%;\n  min-height: 186px;\n  margin-top: 1px;\n  aspect-ratio: 340 / 220;\n}\n\n.aim-map-svg {\n  position: absolute;\n  inset: 0;\n  width: 100%;\n  height: 100%;\n  overflow: visible;\n  color: var(--acc);\n}\n\n.aim-map-aura {\n  opacity: 0.7;\n  transform-origin: center;\n  animation: aim-breathe 4s ease-in-out infinite;\n}\n\n.aim-map-link {\n  stroke: rgba(255, 255, 255, 0.14);\n  stroke-width: 1;\n  stroke-dasharray: 3 4;\n  transition: stroke 0.3s;\n}\n\n.aim-map-link.is-active {\n  stroke: color-mix(in srgb, var(--acc) 65%, transparent);\n  stroke-width: 1.4;\n  stroke-dasharray: none;\n  filter: drop-shadow(0 0 4px var(--acc));\n}\n\n.aim-map-core {\n  position: absolute;\n  z-index: 2;\n  display: flex;\n  flex-direction: column;\n  align-items: center;\n  justify-content: center;\n  width: 58px;\n  height: 58px;\n  border: 1px solid color-mix(in srgb, var(--acc) 45%, transparent);\n  border-radius: 50%;\n  background: radial-gradient(circle at 35% 30%, rgba(255, 255, 255, 0.15), rgba(10, 14, 24, 0.9) 65%);\n  box-shadow: 0 0 24px color-mix(in srgb, var(--acc) 28%, transparent), inset 0 0 12px color-mix(in srgb, var(--acc) 14%, transparent);\n  transform: translate(-50%, -50%);\n}\n\n.aim-core-pulse {\n  position: absolute;\n  inset: -6px;\n  border: 1px solid color-mix(in srgb, var(--acc) 32%, transparent);\n  border-radius: 50%;\n  animation: aim-ring 3s ease-out infinite;\n}\n\n.aim-core-word {\n  color: #f2f5ff;\n  font-size: 12px;\n  font-weight: 750;\n  letter-spacing: 0.06em;\n  line-height: 1;\n}\n\n.aim-core-state {\n  margin-top: 3px;\n  color: var(--muted);\n  font-size: 7.5px;\n  letter-spacing: 0.03em;\n  white-space: nowrap;\n}\n\n.aim-map-node {\n  position: absolute;\n  z-index: 3;\n  display: flex;\n  flex-direction: column;\n  width: 92px;\n  min-height: 32px;\n  padding: 4px 6px;\n  border: 1px solid rgba(255, 255, 255, 0.09);\n  border-radius: 9px;\n  background: rgba(12, 17, 30, 0.9);\n  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.3);\n  backdrop-filter: blur(4px);\n  transform: translate(-50%, -50%);\n  transition: border-color 0.25s, box-shadow 0.25s, transform 0.25s;\n}\n\n.aim-map-node:hover {\n  z-index: 5;\n  border-color: color-mix(in srgb, var(--acc) 45%, transparent);\n  transform: translate(-50%, -50%) scale(1.04);\n}\n\n.aim-map-node-dot {\n  position: absolute;\n  top: -3px;\n  left: -3px;\n  width: 6px;\n  height: 6px;\n  border-radius: 50%;\n  background: var(--dim);\n  box-shadow: 0 0 0 2px rgba(12, 17, 30, 0.95);\n}\n\n.aim-kind-goal .aim-map-node-dot {\n  background: #9a8bff;\n  box-shadow: 0 0 8px #9a8bff;\n}\n\n.aim-kind-think .aim-map-node-dot {\n  background: #5ee0ff;\n  box-shadow: 0 0 8px #5ee0ff;\n}\n\n.aim-kind-tool .aim-map-node-dot,\n.aim-kind-now .aim-map-node-dot {\n  background: #ffb86b;\n  box-shadow: 0 0 8px #ffb86b;\n}\n\n.aim-kind-answer .aim-map-node-dot {\n  background: #4ade9c;\n  box-shadow: 0 0 8px #4ade9c;\n}\n\n.aim-map-node-label {\n  color: var(--dim);\n  font-size: 8px;\n  font-weight: 700;\n  letter-spacing: 0.08em;\n  line-height: 1.15;\n  text-transform: uppercase;\n}\n\n.aim-map-node-text {\n  display: -webkit-box;\n  overflow: hidden;\n  color: #cfd8f5;\n  font-size: 9.5px;\n  line-height: 1.25;\n  overflow-wrap: anywhere;\n  -webkit-box-orient: vertical;\n  -webkit-line-clamp: 2;\n}\n\n.aim-map-node.is-active {\n  border-color: color-mix(in srgb, var(--acc) 60%, transparent);\n  box-shadow: 0 0 0 1px color-mix(in srgb, var(--acc) 25%, transparent), 0 0 16px color-mix(in srgb, var(--acc) 20%, transparent);\n}\n\n.aim-map-node.is-error {\n  border-color: rgba(255, 107, 138, 0.5);\n}\n\n.aim-map-foot {\n  display: flex;\n  flex-wrap: wrap;\n  gap: 10px;\n  padding-top: 2px;\n}\n\n.aim-legend {\n  display: inline-flex;\n  align-items: center;\n  gap: 4px;\n  color: var(--dim);\n  font-size: 8.5px;\n  letter-spacing: 0.04em;\n}\n\n.aim-legend-dot {\n  width: 5px;\n  height: 5px;\n  border-radius: 50%;\n  background: var(--dim);\n}\n\n.aim-legend-dot.is-goal {\n  background: #9a8bff;\n}\n\n.aim-legend-dot.is-think {\n  background: #5ee0ff;\n}\n\n.aim-legend-dot.is-tool {\n  background: #ffb86b;\n}\n\n.aim-legend-dot.is-answer {\n  background: #4ade9c;\n}\n\n.aim-tasks {\n  display: flex;\n  flex-direction: column;\n  gap: 0;\n}\n\n.aim-task {\n  position: relative;\n  display: flex;\n  gap: 9px;\n  padding: 8px 0;\n}\n\n.aim-task + .aim-task {\n  padding-top: 2px;\n}\n\n.aim-task-rail {\n  position: relative;\n  display: flex;\n  flex: 0 0 14px;\n  justify-content: center;\n  width: 14px;\n}\n\n.aim-task-rail::before {\n  content: \"\";\n  position: absolute;\n  top: 0;\n  bottom: -10px;\n  left: 50%;\n  width: 1px;\n  background: linear-gradient(180deg, rgba(255, 255, 255, 0.13), rgba(255, 255, 255, 0.04));\n}\n\n.aim-task:last-child .aim-task-rail::before {\n  display: none;\n}\n\n.aim-rail-dot {\n  position: relative;\n  z-index: 1;\n  width: 7px;\n  height: 7px;\n  margin-top: 6px;\n  border: 1.5px solid rgba(255, 255, 255, 0.25);\n  border-radius: 50%;\n  background: #151b2c;\n}\n\n.aim-task.is-completed .aim-rail-dot {\n  border-color: var(--good);\n  background: var(--good);\n  box-shadow: 0 0 8px color-mix(in srgb, var(--good) 55%, transparent);\n}\n\n.aim-task.is-in_progress .aim-rail-dot {\n  border-color: var(--acc);\n  background: var(--acc);\n  box-shadow: 0 0 0 3px color-mix(in srgb, var(--acc) 18%, transparent), 0 0 10px var(--acc);\n  animation: aim-pulse 1.8s infinite;\n}\n\n.aim-task.is-error .aim-rail-dot {\n  border-color: var(--bad);\n  background: var(--bad);\n}\n\n.aim-task-body {\n  display: flex;\n  flex: 1;\n  flex-direction: column;\n  gap: 2px;\n  min-width: 0;\n  padding-top: 1px;\n}\n\n.aim-task-top {\n  display: flex;\n  align-items: center;\n  gap: 6px;\n  min-height: 14px;\n}\n\n.aim-task-kicker {\n  color: var(--dim);\n  font-size: 8.5px;\n  font-weight: 700;\n  letter-spacing: 0.14em;\n  text-transform: uppercase;\n}\n\n.aim-task-index {\n  color: var(--dim);\n  font-size: 8.5px;\n  font-weight: 700;\n  letter-spacing: 0.06em;\n  font-variant-numeric: tabular-nums;\n}\n\n.aim-task-state {\n  margin-left: auto;\n  padding: 1px 5px;\n  border: 1px solid var(--line);\n  border-radius: 99px;\n  background: rgba(255, 255, 255, 0.02);\n  color: var(--muted);\n  font-size: 8.5px;\n  white-space: nowrap;\n}\n\n.aim-task-state.is-completed {\n  border-color: color-mix(in srgb, var(--good) 24%, transparent);\n  background: color-mix(in srgb, var(--good) 7%, transparent);\n  color: var(--good);\n}\n\n.aim-task-state.is-in_progress {\n  border-color: color-mix(in srgb, var(--acc) 30%, transparent);\n  background: color-mix(in srgb, var(--acc) 9%, transparent);\n  color: var(--acc);\n}\n\n.aim-task-state.is-error {\n  border-color: color-mix(in srgb, var(--bad) 30%, transparent);\n  color: var(--bad);\n}\n\n.aim-task-title {\n  display: -webkit-box;\n  overflow: hidden;\n  color: #dbe4ff;\n  font-size: 11.5px;\n  line-height: 1.4;\n  overflow-wrap: anywhere;\n  -webkit-box-orient: vertical;\n  -webkit-line-clamp: 2;\n}\n\n.aim-task.is-completed .aim-task-title {\n  color: var(--muted);\n  text-decoration: line-through;\n  text-decoration-color: rgba(255, 255, 255, 0.16);\n}\n\n.aim-task-root .aim-task-title {\n  color: #f0f4ff;\n  font-size: 12px;\n  font-weight: 600;\n}\n\n.aim-task-ghost .aim-task-title {\n  color: var(--dim);\n  font-size: 11px;\n  font-style: italic;\n}\n\n.aim-task.is-active .aim-task-title {\n  color: #ffffff;\n}\n\n.aim-task-live .aim-task-index {\n  color: var(--acc);\n  letter-spacing: 0.1em;\n}\n\n.aim-task-more {\n  padding-left: 23px;\n  color: var(--dim);\n  font-size: 9px;\n}\n\n.aim-foot {\n  display: grid;\n  flex: 0 0 auto;\n  grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);\n  align-items: center;\n  gap: 8px;\n  margin-top: auto;\n  padding-top: 6px;\n  border-top: 1px solid rgba(255, 255, 255, 0.045);\n  color: var(--dim);\n  font-size: 9px;\n  letter-spacing: 0.03em;\n}\n\n.aim-foot-status {\n  overflow: hidden;\n  text-overflow: ellipsis;\n  white-space: nowrap;\n}\n\n.aim-credit {\n  justify-self: center;\n  color: color-mix(in srgb, var(--dim) 82%, var(--text));\n  font-size: 8.5px;\n  letter-spacing: 0.04em;\n  white-space: nowrap;\n  cursor: help;\n}\n\n.aim-version {\n  color: color-mix(in srgb, var(--acc) 58%, var(--muted));\n  font-weight: 600;\n  font-variant-numeric: tabular-nums;\n}\n\n.aim-foot-time {\n  justify-self: end;\n  font-variant-numeric: tabular-nums;\n}\n\n.aim-skeleton {\n  gap: 10px;\n}\n\n.aim-skel {\n  border: 1px solid rgba(255, 255, 255, 0.05);\n  border-radius: 12px;\n  background: linear-gradient(100deg, rgba(255, 255, 255, 0.04) 20%, rgba(255, 255, 255, 0.085) 40%, rgba(255, 255, 255, 0.04) 60%);\n  background-size: 220% 100%;\n  animation: aim-shimmer 1.5s linear infinite;\n}\n\n.aim-skel-head {\n  width: 55%;\n  height: 32px;\n  border-radius: 9px;\n}\n\n.aim-skel-hero {\n  height: 150px;\n  border-radius: 18px;\n}\n\n.aim-skel-line {\n  height: 12px;\n}\n\n.aim-skel-line.short {\n  width: 62%;\n}\n\n.aim-skel-map {\n  height: 196px;\n  border-radius: 16px;\n}\n\n.aim-sec {\n  animation: aim-rise 0.5s cubic-bezier(0.2, 0.75, 0.25, 1) both;\n}\n\n@keyframes aim-pulse {\n  0%,\n  100% {\n    opacity: 1;\n  }\n  50% {\n    opacity: 0.35;\n  }\n}\n\n@keyframes aim-breathe {\n  0%,\n  100% {\n    opacity: 0.65;\n    transform: scale(1);\n  }\n  50% {\n    opacity: 1;\n    transform: scale(1.08);\n  }\n}\n\n@keyframes aim-spin {\n  to {\n    transform: rotate(360deg);\n  }\n}\n\n@keyframes aim-sweep {\n  from {\n    transform: translateX(-100%);\n  }\n  to {\n    transform: translateX(100%);\n  }\n}\n\n@keyframes aim-ring {\n  0% {\n    opacity: 0.8;\n    transform: scale(0.92);\n  }\n  70% {\n    opacity: 0;\n    transform: scale(1.22);\n  }\n  100% {\n    opacity: 0;\n  }\n}\n\n@keyframes aim-blink {\n  0%,\n  49% {\n    opacity: 1;\n  }\n  50%,\n  100% {\n    opacity: 0;\n  }\n}\n\n@keyframes aim-rise {\n  from {\n    opacity: 0;\n    transform: translateY(8px);\n  }\n  to {\n    opacity: 1;\n    transform: none;\n  }\n}\n\n@keyframes aim-shimmer {\n  from {\n    background-position: 180% 0;\n  }\n  to {\n    background-position: -40% 0;\n  }\n}\n\n@media (max-width: 420px) {\n  .aim-root {\n    padding: 13px 11px 16px;\n  }\n\n  .aim-map {\n    min-height: 170px;\n  }\n\n  .aim-map-node {\n    width: 84px;\n  }\n}\n\n@media (prefers-reduced-motion: reduce) {\n  .aim-root *,\n  .aim-root *::before,\n  .aim-root *::after {\n    animation: none !important;\n    transition: none !important;\n  }\n}\n\n\n/* ── One-screen product layout ───────────────────────────────────────────\n   The right column is a fixed dashboard: header + status hero + 2×2 bento\n   board + footer. Cards own their overflow, so the panel itself never scrolls. */\n.aim-root {\n  container-type: inline-size;\n  container-name: aim;\n  gap: 10px;\n  padding: 12px 12px 10px;\n  overflow: hidden;\n}\n\n.aim-hero {\n  flex: 0 0 auto;\n  gap: 7px;\n  padding: 10px 11px 9px;\n}\n\n.aim-hero-main {\n  gap: 10px;\n}\n\n.aim-orb-lg {\n  width: 42px;\n  height: 42px;\n}\n\n\n.aim-progress {\n  gap: 4px;\n}\n\n.aim-board {\n  display: grid;\n  flex: 1 1 auto;\n  grid-template-columns: minmax(0, 1.04fr) minmax(0, 0.96fr);\n  gap: 10px;\n  min-height: 0;\n}\n\n.aim-col {\n  display: flex;\n  flex-direction: column;\n  gap: 10px;\n  min-height: 0;\n}\n\n.aim-goal-card {\n  flex: 0 0 auto;\n  gap: 6px;\n  padding: 10px 12px;\n}\n\n.aim-goal-card .aim-prompt {\n  display: -webkit-box;\n  overflow: hidden;\n  font-size: 11.5px;\n  line-height: 1.5;\n  -webkit-box-orient: vertical;\n  -webkit-line-clamp: 2;\n}\n\n.aim-thought-card {\n  flex: 1 1 auto;\n  min-height: 0;\n  gap: 7px;\n  padding: 11px 12px 10px;\n}\n\n.aim-thought-card .aim-thought {\n  flex: 1 1 auto;\n  max-height: none;\n  min-height: 0;\n}\n\n.aim-thought-card .aim-chips {\n  flex: 0 0 auto;\n}\n\n.aim-col-viz .aim-map-card {\n  flex: 0 0 auto;\n  gap: 7px;\n  padding: 10px 12px 9px;\n}\n\n.aim-map {\n  height: 214px;\n  min-height: 0;\n  aspect-ratio: auto;\n}\n\n.aim-tasks-card {\n  flex: 1 1 auto;\n  min-height: 0;\n  gap: 7px;\n  padding: 10px 12px 9px;\n}\n\n.aim-tasks-card .aim-tasks {\n  flex: 1 1 auto;\n  min-height: 0;\n  overflow: auto;\n  overscroll-behavior: contain;\n  padding-right: 2px;\n  scrollbar-color: rgba(255, 255, 255, 0.15) transparent;\n  scrollbar-width: thin;\n}\n\n.aim-foot {\n  flex: 0 0 auto;\n  padding: 0 2px;\n  font-size: 9px;\n}\n\n/* Container queries measure the content box; add the 24px root padding back\n   so the switch points line up with 640px / 480px of panel width. */\n@container aim (max-width: 616px) {\n  .aim-root {\n    gap: 8px;\n  }\n\n  .aim-hero {\n    gap: 7px;\n    padding: 10px;\n  }\n\n  .aim-orb-lg {\n    width: 38px;\n    height: 38px;\n  }\n\n  .aim-board {\n    grid-template-columns: minmax(0, 1.08fr) minmax(0, 0.92fr);\n    gap: 8px;\n  }\n\n  .aim-col {\n    gap: 8px;\n  }\n\n  .aim-card {\n    gap: 7px;\n    padding: 10px 10px 11px;\n  }\n\n  .aim-goal-card {\n    padding: 9px 10px;\n  }\n\n  .aim-thought-card {\n    padding: 9px 10px;\n  }\n\n  .aim-col-viz .aim-map-card {\n    padding: 9px 10px 8px;\n  }\n\n  .aim-tasks-card {\n    padding: 9px 10px 8px;\n  }\n\n  .aim-sec-head {\n    gap: 5px;\n  }\n\n  .aim-sec-title {\n    font-size: 11.5px;\n  }\n\n  .aim-sec-hint {\n    display: none;\n  }\n\n  .aim-sec-live {\n    gap: 0;\n    font-size: 0;\n    letter-spacing: 0;\n  }\n\n  .aim-process-toggle {\n    padding: 3px 6px;\n  }\n\n  .aim-map {\n    height: 150px;\n    min-height: 0;\n  }\n\n  .aim-map-node {\n    width: 60px;\n    min-height: 26px;\n    padding: 3px 4px;\n  }\n\n  .aim-map-node-text {\n    display: none;\n  }\n\n  .aim-map-node-label {\n    font-size: 7.5px;\n  }\n\n  .aim-map-core {\n    width: 50px;\n    height: 50px;\n  }\n\n  .aim-core-word {\n    font-size: 11px;\n  }\n\n  .aim-core-state {\n    font-size: 7px;\n  }\n\n  .aim-thought-card .aim-chips {\n    display: none;\n  }\n\n  .aim-code-body {\n    font-size: 9px;\n  }\n}\n\n/* The dock seat insets the panel by 1px and the host can round a 480px\n   preference to a 481px panel; leave 4px of slack so the 480px single-column\n   preset never flips to 品型 because of that rounding. The two-column 品型\n   preset is 640px. */\n@container aim (max-width: 460px) {\n  .aim-board {\n    grid-template-columns: minmax(0, 1fr);\n    grid-template-rows: auto minmax(0, 1.2fr) auto minmax(0, 1fr);\n    min-height: 520px;\n  }\n\n  .aim-col {\n    display: contents;\n  }\n\n  .aim-goal-card {\n    order: 1;\n  }\n\n  .aim-thought-card {\n    order: 2;\n  }\n\n  .aim-map-card {\n    order: 3;\n  }\n\n  .aim-tasks-card {\n    order: 4;\n  }\n\n  .aim-map {\n    height: 130px;\n  }\n\n  .aim-map-node {\n    width: 82px;\n  }\n\n  .aim-foot-status {\n    visibility: hidden;\n  }\n}\n\n@media (max-height: 760px) {\n  .aim-chips {\n    display: none;\n  }\n\n  .aim-foot-status,\n  .aim-foot-time {\n    visibility: hidden;\n  }\n\n  .aim-map {\n    height: 176px;\n  }\n\n  .aim-hero {\n    padding: 9px 11px;\n  }\n\n  .aim-detail {\n    -webkit-line-clamp: 1;\n  }\n}\n\n\n.aim-head-actions {\n  display: flex;\n  flex: 0 0 auto;\n  align-items: center;\n  gap: 6px;\n}\n\n.aim-wallet {\n  display: inline-flex;\n  align-items: center;\n  gap: 4px;\n}\n\n.aim-topup {\n  display: inline-flex;\n  align-items: center;\n  height: 26px;\n  padding: 0 7px;\n  border: 1px solid var(--line);\n  border-radius: 8px;\n  background: var(--panel);\n  color: var(--muted);\n  font-size: 9px;\n  font-weight: 600;\n  text-decoration: none;\n  white-space: nowrap;\n  transition: color 0.16s ease, border-color 0.16s ease, background 0.16s ease;\n}\n\n.aim-topup:hover {\n  border-color: color-mix(in srgb, var(--acc) 38%, transparent);\n  background: color-mix(in srgb, var(--acc) 9%, transparent);\n  color: var(--text);\n}\n\n.aim-topup:focus-visible {\n  outline: 2px solid color-mix(in srgb, var(--acc) 55%, transparent);\n  outline-offset: 1px;\n}\n\n.aim-wallet-sep {\n  color: var(--dim);\n  font-size: 9px;\n  user-select: none;\n}\n\n.aim-balance {\n  display: inline-flex;\n  align-items: center;\n  gap: 4px;\n  height: 26px;\n  padding: 0 7px;\n  border: 1px solid var(--line);\n  border-radius: 8px;\n  background: var(--panel);\n  color: var(--muted);\n  text-decoration: none;\n  white-space: nowrap;\n  font-size: 9px;\n  font-weight: 600;\n  transition: color 0.16s ease, border-color 0.16s ease, background 0.16s ease;\n}\n\n.aim-balance .aim-icon {\n  color: var(--acc);\n}\n\n.aim-balance b {\n  color: var(--text);\n  font-size: 10.5px;\n  font-weight: 650;\n  font-variant-numeric: tabular-nums;\n}\n\n.aim-balance:hover {\n  border-color: color-mix(in srgb, var(--acc) 38%, transparent);\n  background: color-mix(in srgb, var(--acc) 9%, transparent);\n  color: var(--text);\n}\n\n.aim-balance:focus-visible {\n  outline: 2px solid color-mix(in srgb, var(--acc) 55%, transparent);\n  outline-offset: 1px;\n}\n\n.aim-balance.is-loading b {\n  color: var(--dim);\n}\n\n.aim-balance.is-low b {\n  color: var(--warn);\n}\n\n.aim-theme {\n  display: grid;\n  place-items: center;\n  width: 26px;\n  height: 26px;\n  padding: 0;\n  border: 1px solid var(--line);\n  border-radius: 8px;\n  background: var(--panel);\n  color: var(--muted);\n  cursor: pointer;\n  transition: color 0.16s ease, border-color 0.16s ease, background 0.16s ease;\n}\n\n.aim-theme:hover {\n  border-color: color-mix(in srgb, var(--acc) 38%, transparent);\n  background: color-mix(in srgb, var(--acc) 9%, transparent);\n  color: var(--text);\n}\n\n.aim-theme:focus-visible {\n  outline: 2px solid color-mix(in srgb, var(--acc) 55%, transparent);\n  outline-offset: 1px;\n}\n\n/* ---- light theme ---- */\n.aim-root[data-aim-theme=\"light\"] {\n  color-scheme: light;\n  --bg: #f4f7fc;\n  --panel: rgba(15, 23, 42, 0.035);\n  --line: rgba(15, 23, 42, 0.09);\n  --text: #1b2436;\n  --muted: #5b6680;\n  --dim: #8792a8;\n  --acc: #6d5ce7;\n  --acc2: #0891b2;\n  --good: #0f9f6e;\n  --warn: #b45309;\n  --bad: #e11d48;\n  background:\n    radial-gradient(115% 52% at 100% -8%, rgba(109, 92, 231, 0.1), transparent 62%),\n    radial-gradient(85% 42% at -8% 104%, rgba(8, 145, 178, 0.08), transparent 60%),\n    linear-gradient(180deg, #f9fbfe 0%, #f3f6fb 58%, #edf2fa 100%);\n  scrollbar-color: rgba(15, 23, 42, 0.18) transparent;\n}\n\n.aim-root[data-aim-theme=\"light\"][data-tone=\"violet\"] {\n  --acc: #6d5ce7;\n  --acc2: #0891b2;\n}\n\n.aim-root[data-aim-theme=\"light\"][data-tone=\"cyan\"] {\n  --acc: #0e7490;\n  --acc2: #6d5ce7;\n}\n\n.aim-root[data-aim-theme=\"light\"][data-tone=\"amber\"] {\n  --acc: #b45309;\n  --acc2: #ea580c;\n}\n\n.aim-root[data-aim-theme=\"light\"][data-tone=\"green\"] {\n  --acc: #0f9f6e;\n  --acc2: #0e7490;\n}\n\n.aim-root[data-aim-theme=\"light\"][data-tone=\"red\"] {\n  --acc: #e11d48;\n  --acc2: #ea580c;\n}\n\n.aim-root[data-aim-theme=\"light\"][data-tone=\"muted\"] {\n  --acc: #64748b;\n  --acc2: #0e7490;\n}\n\n.aim-root[data-aim-theme=\"light\"]::before {\n  background:\n    linear-gradient(rgba(15, 23, 42, 0.035) 1px, transparent 1px),\n    linear-gradient(90deg, rgba(15, 23, 42, 0.035) 1px, transparent 1px);\n}\n\n.aim-root[data-aim-theme=\"light\"]::-webkit-scrollbar-thumb {\n  background: rgba(15, 23, 42, 0.18);\n}\n\n.aim-root[data-aim-theme=\"light\"] .aim-mark {\n  color: #ffffff;\n  box-shadow: 0 4px 14px color-mix(in srgb, var(--acc) 24%, transparent);\n}\n\n.aim-root[data-aim-theme=\"light\"] .aim-brand-text span {\n  color: var(--dim);\n}\n\n.aim-root[data-aim-theme=\"light\"] .aim-pill {\n  background: rgba(15, 23, 42, 0.035);\n}\n\n.aim-root[data-aim-theme=\"light\"] .aim-error {\n  border-color: rgba(225, 29, 72, 0.18);\n  background: rgba(225, 29, 72, 0.06);\n  color: #b42340;\n}\n\n.aim-root[data-aim-theme=\"light\"] .aim-hero {\n  background: linear-gradient(160deg, rgba(255, 255, 255, 0.94), rgba(255, 255, 255, 0.66));\n  box-shadow: 0 10px 26px rgba(23, 37, 66, 0.08), inset 0 1px 0 #ffffff;\n}\n\n.aim-root[data-aim-theme=\"light\"] .aim-orb-core::after {\n  background: #f5f8ff;\n}\n\n.aim-root[data-aim-theme=\"light\"] .aim-orb-glyph {\n  color: #ffffff;\n}\n\n.aim-root[data-aim-theme=\"light\"] .aim-bar {\n  background: rgba(15, 23, 42, 0.08);\n}\n\n.aim-root[data-aim-theme=\"light\"] .aim-progress.is-active .aim-bar::after {\n  background: linear-gradient(90deg, transparent, rgba(255, 255, 255, 0.55), transparent);\n}\n\n.aim-root[data-aim-theme=\"light\"] .aim-card {\n  background: linear-gradient(165deg, rgba(255, 255, 255, 0.94), rgba(255, 255, 255, 0.72));\n  box-shadow: 0 6px 18px rgba(23, 37, 66, 0.055), inset 0 1px 0 #ffffff;\n}\n\n.aim-root[data-aim-theme=\"light\"] .aim-prompt {\n  color: #33405a;\n}\n\n.aim-root[data-aim-theme=\"light\"] .aim-thought {\n  border-color: rgba(15, 23, 42, 0.08);\n  background: rgba(15, 23, 42, 0.035);\n  scrollbar-color: rgba(15, 23, 42, 0.16) transparent;\n}\n\n.aim-root[data-aim-theme=\"light\"] .aim-thought::-webkit-scrollbar-thumb {\n  background: rgba(15, 23, 42, 0.16);\n}\n\n.aim-root[data-aim-theme=\"light\"] .aim-thought p {\n  color: #35425c;\n}\n\n.aim-root[data-aim-theme=\"light\"] .aim-process-toggle {\n  background: color-mix(in srgb, var(--acc) 6%, #ffffff);\n}\n\n.aim-root[data-aim-theme=\"light\"] .aim-process {\n  background: rgba(255, 255, 255, 0.68);\n  border-color: rgba(15, 23, 42, 0.08);\n}\n\n.aim-root[data-aim-theme=\"light\"] .aim-process-item {\n  border-left-color: rgba(15, 23, 42, 0.12);\n}\n\n.aim-root[data-aim-theme=\"light\"] .aim-process-item p {\n  color: #35425c;\n}\n\n.aim-root[data-aim-theme=\"light\"] .aim-flow-time i {\n  background: linear-gradient(90deg, transparent, rgba(15, 23, 42, 0.14), transparent);\n}\n\n.aim-root[data-aim-theme=\"light\"] .aim-flow-item {\n  border-left-color: rgba(15, 23, 42, 0.1);\n}\n\n.aim-root[data-aim-theme=\"light\"] .aim-flow-tag.is-thought {\n  background: color-mix(in srgb, var(--acc) 8%, #ffffff);\n}\n\n.aim-root[data-aim-theme=\"light\"] .aim-flow-tag.is-code {\n  background: color-mix(in srgb, var(--good) 8%, #ffffff);\n}\n\n.aim-root[data-aim-theme=\"light\"] .aim-code {\n  border-color: rgba(15, 23, 42, 0.1);\n  background: #f8fafc;\n  box-shadow: 0 1px 2px rgba(23, 37, 66, 0.04);\n}\n\n.aim-root[data-aim-theme=\"light\"] .aim-code.is-live {\n  border-color: color-mix(in srgb, var(--good) 34%, transparent);\n  box-shadow: 0 0 0 1px color-mix(in srgb, var(--good) 8%, transparent);\n}\n\n.aim-root[data-aim-theme=\"light\"] .aim-code-head {\n  border-bottom-color: rgba(15, 23, 42, 0.08);\n  background: linear-gradient(180deg, #f1f5fb, #eef2f8);\n}\n\n.aim-root[data-aim-theme=\"light\"] .aim-code-file {\n  color: #1b2436;\n}\n\n.aim-root[data-aim-theme=\"light\"] .aim-code-body {\n  color: #24314a;\n  scrollbar-color: rgba(15, 23, 42, 0.16) transparent;\n}\n\n.aim-root[data-aim-theme=\"light\"] .aim-code-path {\n  color: #6b7790;\n}\n\n.aim-root[data-aim-theme=\"light\"] .aim-code-lang {\n  border-color: rgba(15, 23, 42, 0.12);\n}\n\n.aim-root[data-aim-theme=\"light\"] .aim-code-more {\n  border-top-color: rgba(15, 23, 42, 0.08);\n}\n\n.aim-root[data-aim-theme=\"light\"] .aim-chip {\n  background: rgba(15, 23, 42, 0.03);\n}\n\n.aim-root[data-aim-theme=\"light\"] .aim-map-link {\n  stroke: rgba(15, 23, 42, 0.16);\n}\n\n.aim-root[data-aim-theme=\"light\"] .aim-map-core {\n  background: radial-gradient(circle at 35% 30%, #ffffff, #eef2fb 68%);\n  box-shadow: 0 0 20px color-mix(in srgb, var(--acc) 20%, transparent), inset 0 0 12px color-mix(in srgb, var(--acc) 8%, transparent);\n}\n\n.aim-root[data-aim-theme=\"light\"] .aim-core-word {\n  color: #172033;\n}\n\n.aim-root[data-aim-theme=\"light\"] .aim-map-node {\n  border-color: rgba(15, 23, 42, 0.12);\n  background: rgba(255, 255, 255, 0.95);\n  box-shadow: 0 4px 12px rgba(23, 37, 66, 0.09);\n}\n\n.aim-root[data-aim-theme=\"light\"] .aim-map-node-dot {\n  box-shadow: 0 0 0 2px rgba(255, 255, 255, 0.95);\n}\n\n.aim-root[data-aim-theme=\"light\"] .aim-map-node-text {\n  color: #33405a;\n}\n\n.aim-root[data-aim-theme=\"light\"] .aim-map-node.is-active {\n  border-color: color-mix(in srgb, var(--acc) 55%, transparent);\n  box-shadow: 0 0 0 1px color-mix(in srgb, var(--acc) 22%, transparent), 0 4px 16px color-mix(in srgb, var(--acc) 16%, transparent);\n}\n\n.aim-root[data-aim-theme=\"light\"] .aim-task-rail::before {\n  background: linear-gradient(180deg, rgba(15, 23, 42, 0.16), rgba(15, 23, 42, 0.04));\n}\n\n.aim-root[data-aim-theme=\"light\"] .aim-rail-dot {\n  border-color: rgba(15, 23, 42, 0.28);\n  background: #ffffff;\n}\n\n.aim-root[data-aim-theme=\"light\"] .aim-task-state {\n  background: rgba(15, 23, 42, 0.03);\n}\n\n.aim-root[data-aim-theme=\"light\"] .aim-task-title {\n  color: #2b3750;\n}\n\n.aim-root[data-aim-theme=\"light\"] .aim-task.is-active .aim-task-title,\n.aim-root[data-aim-theme=\"light\"] .aim-task-root .aim-task-title {\n  color: #0b1220;\n}\n\n.aim-root[data-aim-theme=\"light\"] .aim-task.is-completed .aim-task-title {\n  color: var(--muted);\n}\n\n.aim-root[data-aim-theme=\"light\"] .aim-foot {\n  border-top-color: rgba(15, 23, 42, 0.07);\n}\n\n.aim-root[data-aim-theme=\"light\"] .aim-skel {\n  border-color: rgba(15, 23, 42, 0.07);\n  background: linear-gradient(100deg, rgba(15, 23, 42, 0.035) 20%, rgba(15, 23, 42, 0.075) 40%, rgba(15, 23, 42, 0.035) 60%);\n}\n.aim-root[data-aim-theme=\"light\"] .aim-balance,\n.aim-root[data-aim-theme=\"light\"] .aim-topup {\n  background: rgba(255, 255, 255, 0.86);\n  box-shadow: 0 2px 7px rgba(23, 37, 66, 0.05);\n}\n\n/* codex-ui duplicates DSH's native turn navigator; prefer the native rail. */\nhtml[data-dcu-official-turn-navigator-supported=\"true\"] .dcu-turn-navigator {\n  display: none !important;\n}\n\n/* If the codex-ui rail is the active one, keep its native <ol>/<button>\n   fallback from leaking list markers and browser button chrome. */\n.dcu-turn-navigator .dcu-turn-list {\n  list-style: none !important;\n  margin: 0 !important;\n  padding: 4px 0 !important;\n  width: 16px !important;\n}\n\n.dcu-turn-navigator .dcu-turn-link {\n  width: 16px !important;\n  height: 8px !important;\n  padding: 0 !important;\n  border: 0 !important;\n  background: transparent !important;\n}\n\n/* ---------------------------------------------------------------------------\n   Header resilience: the brand and the tool cluster are independent rows when\n   space runs out, and the brand text truncates instead of wrapping under the\n   opaque wallet buttons.\n   --------------------------------------------------------------------------- */\n.aim-head {\n  flex-wrap: wrap;\n  row-gap: 6px;\n}\n\n.aim-brand {\n  flex: 1 1 auto;\n  overflow: hidden;\n}\n\n.aim-mark {\n  flex: 0 0 auto;\n}\n\n.aim-brand-text {\n  overflow: hidden;\n}\n\n.aim-brand-text b,\n.aim-brand-text span {\n  overflow: hidden;\n  text-overflow: ellipsis;\n  white-space: nowrap;\n}\n\n.aim-head-actions {\n  margin-left: auto;\n  min-width: 0;\n}\n\n.aim-wallet {\n  min-width: 0;\n}\n\n.aim-balance {\n  min-width: 0;\n}\n\n.aim-balance b {\n  overflow: hidden;\n  text-overflow: ellipsis;\n}\n\n@container aim (max-width: 380px) {\n  .aim-balance-label {\n    display: none;\n  }\n}\n\n@container aim (max-width: 400px) {\n  .aim-head-actions {\n    gap: 4px;\n  }\n\n  .aim-wallet {\n    gap: 2px;\n  }\n\n  .aim-wallet-sep {\n    display: none;\n  }\n\n  .aim-topup,\n  .aim-balance {\n    height: 24px;\n    padding: 0 5px;\n  }\n\n  .aim-theme {\n    width: 24px;\n    height: 24px;\n  }\n\n  .aim-pill {\n    padding: 3px 6px;\n  }\n}\n\n/* Model load state lives in the hero header row: dot, route name, current load. */\n.aim-hero-meta {\n  display: flex;\n  flex: 0 0 auto;\n  flex-direction: column;\n  align-items: flex-end;\n  gap: 2px;\n  max-width: 46%;\n  margin-left: auto;\n  text-align: right;\n}\n\n.aim-hero-model {\n  max-width: 100%;\n  overflow: hidden;\n  color: var(--muted);\n  font-size: 9.5px;\n  font-weight: 650;\n  line-height: 1.3;\n  text-overflow: ellipsis;\n  white-space: nowrap;\n}\n\n.aim-hero-model i {\n  display: inline-block;\n  width: 5px;\n  height: 5px;\n  margin-right: 5px;\n  border-radius: 50%;\n  background: var(--dim);\n  vertical-align: 1px;\n}\n\n.aim-hero-meta[data-state=\"idle\"] .aim-hero-model i {\n  background: var(--good);\n}\n\n.aim-hero-meta[data-state=\"busy\"] .aim-hero-model i {\n  background: var(--acc);\n  box-shadow: 0 0 0 3px color-mix(in srgb, var(--acc) 16%, transparent);\n  animation: aim-pulse 1.8s infinite;\n}\n\n.aim-hero-meta[data-state=\"jam\"] .aim-hero-model i {\n  background: var(--bad);\n}\n\n.aim-hero-state {\n  display: inline-flex;\n  align-items: baseline;\n  gap: 4px;\n  color: var(--dim);\n  font-size: 8.5px;\n  line-height: 1.3;\n  white-space: nowrap;\n}\n\n.aim-hero-state b {\n  font-size: 10.5px;\n  font-weight: 650;\n}\n\n.aim-hero-meta[data-state=\"idle\"] .aim-hero-state b {\n  color: var(--good);\n}\n\n.aim-hero-meta[data-state=\"busy\"] .aim-hero-state b {\n  color: var(--acc);\n}\n\n.aim-hero-meta[data-state=\"jam\"] .aim-hero-state b {\n  color: var(--bad);\n}\n\n@container aim (max-width: 470px) {\n  .aim-hero-state-label {\n    display: none;\n  }\n}\n\n/* Two-row hold for the hero detail line. */\n.aim-detail-wrap {\n  min-width: 0;\n  margin-top: 4px;\n}\n\n/* ---- settings page ---- */\n.aim-settings {\n  gap: 12px;\n}\n\n.aim-set-head {\n  display: flex;\n  align-items: center;\n  gap: 9px;\n}\n\n.aim-set-back {\n  display: grid;\n  place-items: center;\n  width: 28px;\n  height: 28px;\n  padding: 0;\n  border: 1px solid var(--line);\n  border-radius: 9px;\n  background: var(--panel);\n  color: var(--muted);\n  cursor: pointer;\n  transition: color 0.16s ease, border-color 0.16s ease, background 0.16s ease;\n}\n\n.aim-set-back:hover {\n  border-color: color-mix(in srgb, var(--acc) 38%, transparent);\n  background: color-mix(in srgb, var(--acc) 9%, transparent);\n  color: var(--text);\n}\n\n.aim-set-title {\n  display: flex;\n  flex: 1;\n  flex-direction: column;\n  min-width: 0;\n  line-height: 1.05;\n}\n\n.aim-set-title b {\n  font-size: 15px;\n  font-weight: 650;\n  letter-spacing: 0.1px;\n}\n\n.aim-set-title span {\n  margin-top: 3px;\n  color: var(--dim);\n  font-size: 8.5px;\n  font-weight: 600;\n  letter-spacing: 0.22em;\n}\n\n.aim-set-reset {\n  height: 26px;\n  padding: 0 9px;\n  border: 1px solid var(--line);\n  border-radius: 8px;\n  background: var(--panel);\n  color: var(--muted);\n  font-size: 10px;\n  font-weight: 600;\n  cursor: pointer;\n  white-space: nowrap;\n  transition: color 0.16s ease, border-color 0.16s ease, background 0.16s ease;\n}\n\n.aim-set-reset:hover {\n  border-color: color-mix(in srgb, var(--acc) 38%, transparent);\n  background: color-mix(in srgb, var(--acc) 9%, transparent);\n  color: var(--text);\n}\n\n.aim-set-card {\n  gap: 10px;\n}\n\n.aim-set-row {\n  display: flex;\n  align-items: flex-start;\n  justify-content: space-between;\n  gap: 10px;\n}\n\n.aim-set-copy {\n  display: flex;\n  flex-direction: column;\n  gap: 3px;\n  min-width: 0;\n}\n\n.aim-set-copy b {\n  font-size: 12.5px;\n  font-weight: 650;\n}\n\n.aim-set-copy span {\n  color: var(--muted);\n  font-size: 10.5px;\n  line-height: 1.45;\n}\n\n.aim-switch {\n  position: relative;\n  flex: 0 0 auto;\n  width: 34px;\n  height: 20px;\n  margin-top: 2px;\n  padding: 0;\n  border: 1px solid var(--line);\n  border-radius: 99px;\n  background: var(--panel);\n  cursor: pointer;\n  transition: background 0.18s ease, border-color 0.18s ease;\n}\n\n.aim-switch i {\n  position: absolute;\n  top: 2px;\n  left: 2px;\n  width: 14px;\n  height: 14px;\n  border-radius: 50%;\n  background: var(--muted);\n  transition: transform 0.18s ease, background 0.18s ease;\n}\n\n.aim-switch.is-on {\n  border-color: color-mix(in srgb, var(--good) 42%, transparent);\n  background: color-mix(in srgb, var(--good) 15%, transparent);\n}\n\n.aim-switch.is-on i {\n  background: var(--good);\n  transform: translateX(14px);\n}\n\n.aim-set-note {\n  margin: 0;\n  padding: 8px 9px;\n  border: 1px dashed var(--line);\n  border-radius: 9px;\n  color: var(--muted);\n  font-size: 10px;\n  line-height: 1.55;\n}\n\n.aim-set-field {\n  display: flex;\n  flex-direction: column;\n  gap: 8px;\n}\n\n.aim-set-label {\n  display: flex;\n  align-items: center;\n  justify-content: space-between;\n  gap: 8px;\n  color: var(--muted);\n  font-size: 11px;\n}\n\n.aim-set-label b {\n  color: var(--text);\n  font-size: 11.5px;\n  font-variant-numeric: tabular-nums;\n}\n\n.aim-range {\n  width: 100%;\n  height: 18px;\n  margin: 0;\n  border: 0;\n  background: transparent;\n  accent-color: var(--acc);\n  cursor: pointer;\n}\n\n.aim-set-presets {\n  display: flex;\n  flex-wrap: wrap;\n  gap: 6px;\n}\n\n.aim-preset {\n  height: 24px;\n  padding: 0 9px;\n  border: 1px solid var(--line);\n  border-radius: 7px;\n  background: var(--panel);\n  color: var(--muted);\n  font-size: 10px;\n  font-weight: 600;\n  font-variant-numeric: tabular-nums;\n  cursor: pointer;\n  transition: color 0.16s ease, border-color 0.16s ease, background 0.16s ease;\n}\n\n.aim-preset:hover {\n  color: var(--text);\n  border-color: color-mix(in srgb, var(--acc) 32%, transparent);\n}\n\n.aim-preset.is-on {\n  color: var(--text);\n  border-color: color-mix(in srgb, var(--acc) 48%, transparent);\n  background: color-mix(in srgb, var(--acc) 13%, transparent);\n}\n\n/* Two primary layout presets: 480px stacks the board, 640px opens 品型. */\n.aim-layout-switch {\n  display: grid;\n  grid-template-columns: 1fr 1fr;\n  gap: 8px;\n}\n\n.aim-layout-option {\n  display: flex;\n  align-items: center;\n  justify-content: space-between;\n  gap: 8px;\n  height: 40px;\n  padding: 0 11px;\n  border: 1px solid var(--line);\n  border-radius: 11px;\n  background: var(--panel);\n  color: var(--muted);\n  font-size: 11px;\n  font-weight: 650;\n  cursor: pointer;\n  transition: color 0.16s ease, border-color 0.16s ease, background 0.16s ease;\n}\n\n.aim-layout-option span {\n  color: var(--dim);\n  font-size: 9.5px;\n  font-weight: 600;\n  font-variant-numeric: tabular-nums;\n}\n\n.aim-layout-option:hover {\n  color: var(--text);\n  border-color: color-mix(in srgb, var(--acc) 32%, transparent);\n}\n\n.aim-layout-option.is-on {\n  color: var(--text);\n  border-color: color-mix(in srgb, var(--acc) 48%, transparent);\n  background: color-mix(in srgb, var(--acc) 13%, transparent);\n}\n\n.aim-layout-option.is-on span {\n  color: var(--muted);\n}\n\n.aim-set-hint {\n  margin: 0;\n  color: var(--dim);\n  font-size: 10px;\n  line-height: 1.5;\n}\n\n.aim-set-foot {\n  margin-top: auto;\n  padding-top: 6px;\n  color: var(--dim);\n  font-size: 9px;\n  text-align: center;\n  letter-spacing: 0.03em;\n}\n\n.aim-metric-latency.is-off b {\n  color: var(--dim);\n}\n\n/* ── Conversation search ──────────────────────────────────────────────── */\n.aim-theme.is-on {\n  color: var(--text);\n  border-color: color-mix(in srgb, var(--acc) 45%, transparent);\n  background: color-mix(in srgb, var(--acc) 13%, transparent);\n}\n\n.aim-search {\n  position: relative;\n  z-index: 30;\n  flex: 0 0 auto;\n}\n\n.aim-search-bar {\n  display: flex;\n  align-items: center;\n  gap: 5px;\n  height: 32px;\n  padding: 0 5px 0 9px;\n  border: 1px solid var(--line);\n  border-radius: 9px;\n  background: var(--panel);\n  color: var(--muted);\n  transition: border-color 0.16s ease, background 0.16s ease;\n}\n\n.aim-search-bar:focus-within {\n  border-color: color-mix(in srgb, var(--acc) 42%, transparent);\n  background: color-mix(in srgb, var(--acc) 6%, transparent);\n}\n\n.aim-search-bar > .aim-icon {\n  color: var(--acc);\n}\n\n.aim-search-input {\n  flex: 1 1 auto;\n  min-width: 0;\n  height: 100%;\n  padding: 0 2px;\n  border: 0;\n  outline: 0;\n  background: transparent;\n  color: var(--text);\n  font: inherit;\n  font-size: 11.5px;\n}\n\n.aim-search-input::placeholder {\n  color: var(--dim);\n}\n\n.aim-search-count {\n  flex: 0 0 auto;\n  color: var(--muted);\n  font-size: 9.5px;\n  font-variant-numeric: tabular-nums;\n  white-space: nowrap;\n}\n\n.aim-search-btn {\n  display: grid;\n  flex: 0 0 auto;\n  place-items: center;\n  width: 22px;\n  height: 22px;\n  padding: 0;\n  border: 0;\n  border-radius: 6px;\n  background: transparent;\n  color: var(--muted);\n  font-size: 14px;\n  line-height: 1;\n  cursor: pointer;\n  transition: color 0.16s ease, background 0.16s ease;\n}\n\n.aim-search-btn:hover:not(:disabled) {\n  color: var(--text);\n  background: color-mix(in srgb, var(--acc) 14%, transparent);\n}\n\n.aim-search-btn:disabled {\n  opacity: 0.35;\n  cursor: default;\n}\n\n.aim-search-btn:focus-visible {\n  outline: 2px solid color-mix(in srgb, var(--acc) 55%, transparent);\n  outline-offset: 1px;\n}\n\n.aim-search-results {\n  position: absolute;\n  top: calc(100% + 5px);\n  right: 0;\n  left: 0;\n  z-index: 40;\n  display: flex;\n  flex-direction: column;\n  gap: 2px;\n  max-height: min(260px, 46vh);\n  padding: 4px;\n  overflow: auto;\n  border: 1px solid var(--line);\n  border-radius: 10px;\n  background: color-mix(in srgb, var(--bg) 94%, transparent);\n  box-shadow: 0 12px 32px rgba(0, 0, 0, 0.28);\n  backdrop-filter: blur(14px);\n  scrollbar-color: rgba(255, 255, 255, 0.15) transparent;\n  scrollbar-width: thin;\n}\n\n.aim-search-item {\n  display: flex;\n  flex: 0 0 auto;\n  flex-direction: column;\n  align-items: flex-start;\n  gap: 3px;\n  width: 100%;\n  padding: 6px 8px;\n  border: 0;\n  border-radius: 7px;\n  background: transparent;\n  color: var(--text);\n  font: inherit;\n  text-align: left;\n  cursor: pointer;\n  transition: background 0.14s ease;\n}\n\n.aim-search-item:hover,\n.aim-search-item.is-active {\n  background: color-mix(in srgb, var(--acc) 12%, transparent);\n}\n\n.aim-search-item:focus-visible {\n  outline: 2px solid color-mix(in srgb, var(--acc) 55%, transparent);\n  outline-offset: -1px;\n}\n\n.aim-search-item-meta {\n  display: flex;\n  flex-wrap: wrap;\n  align-items: center;\n  gap: 5px;\n  color: var(--dim);\n  font-size: 9px;\n  line-height: 1.4;\n}\n\n.aim-search-kind {\n  padding: 1px 5px;\n  border: 1px solid var(--line);\n  border-radius: 99px;\n  color: var(--muted);\n  font-size: 9px;\n  line-height: 1.4;\n}\n\n.aim-search-kind[data-kind=\"user\"] {\n  border-color: color-mix(in srgb, var(--acc2) 35%, transparent);\n  color: var(--acc2);\n}\n\n.aim-search-kind[data-kind=\"answer\"] {\n  border-color: color-mix(in srgb, var(--good) 35%, transparent);\n  color: var(--good);\n}\n\n.aim-search-kind[data-kind=\"reasoning\"] {\n  border-color: color-mix(in srgb, var(--acc) 35%, transparent);\n  color: var(--acc);\n}\n\n.aim-search-kind[data-kind=\"tool\"],\n.aim-search-kind[data-kind=\"tool-result\"] {\n  border-color: color-mix(in srgb, var(--warn) 35%, transparent);\n  color: var(--warn);\n}\n\n.aim-search-item-text {\n  color: var(--muted);\n  font-size: 11px;\n  line-height: 1.5;\n  overflow-wrap: anywhere;\n}\n\n.aim-search-item-text mark {\n  padding: 0 1px;\n  border-radius: 3px;\n  background: color-mix(in srgb, var(--acc) 24%, transparent);\n  color: var(--text);\n}\n\n.aim-search-empty,\n.aim-search-note,\n.aim-search-more {\n  padding: 6px 8px;\n  color: var(--muted);\n  font-size: 10.5px;\n  line-height: 1.5;\n}\n\n.aim-search-more {\n  color: var(--dim);\n  font-size: 9.5px;\n}\n\n.aim-search-more-btn {\n  flex: 0 0 auto;\n  margin-top: 2px;\n  padding: 5px 8px;\n  border: 1px solid var(--line);\n  border-radius: 7px;\n  background: color-mix(in srgb, var(--acc) 7%, transparent);\n  color: var(--muted);\n  font: inherit;\n  font-size: 10px;\n  text-align: center;\n  cursor: pointer;\n  transition: color 0.16s ease, border-color 0.16s ease, background 0.16s ease;\n}\n\n.aim-search-more-btn:hover:not(:disabled) {\n  color: var(--text);\n  border-color: color-mix(in srgb, var(--acc) 38%, transparent);\n  background: color-mix(in srgb, var(--acc) 12%, transparent);\n}\n\n.aim-search-more-btn:disabled {\n  opacity: 0.55;\n  cursor: default;\n}\n\n.aim-search-more-btn:focus-visible {\n  outline: 2px solid color-mix(in srgb, var(--acc) 55%, transparent);\n  outline-offset: 1px;\n}\n\n.aim-root[data-aim-theme=\"light\"] .aim-search-results {\n  scrollbar-color: rgba(15, 23, 42, 0.16) transparent;\n}\n\n/* Text ranges found in the host conversation use the CSS Custom Highlight\n   API, so the host DOM is never rewritten. */\n::highlight(dsh-ai-mind-search) {\n  background-color: #ffd54a;\n  color: #141414;\n}\n\n[data-aim-search-flash] {\n  border-radius: 8px;\n  outline: 2px solid var(--dsw-alias-brand-primary, #6d5ce7);\n  outline-offset: 2px;\n  animation: aim-search-flash 1.8s ease-out both;\n}\n\n@keyframes aim-search-flash {\n  0%,\n  55% {\n    outline-color: var(--dsw-alias-brand-primary, #6d5ce7);\n  }\n\n  100% {\n    outline-color: transparent;\n  }\n}\n\n/* ── Favorites ─────────────────────────────────────────────────────────── */\n.aim-favorites {\n  position: relative;\n  z-index: 25;\n  flex: 0 0 auto;\n}\n\n.aim-favorites-bar {\n  display: flex;\n  align-items: center;\n  gap: 6px;\n  height: 32px;\n  padding: 0 5px 0 9px;\n  border: 1px solid var(--line);\n  border-radius: 9px;\n  background: var(--panel);\n  color: var(--muted);\n}\n\n.aim-favorites-bar > .aim-icon {\n  color: var(--warn);\n}\n\n.aim-favorites-title {\n  flex: 1 1 auto;\n  min-width: 0;\n  color: var(--text);\n  font-size: 11.5px;\n  font-weight: 600;\n  overflow: hidden;\n  text-overflow: ellipsis;\n  white-space: nowrap;\n}\n\n.aim-favorites-count {\n  flex: 0 0 auto;\n  color: var(--dim);\n  font-size: 9.5px;\n  font-variant-numeric: tabular-nums;\n}\n\n.aim-favorites-panel {\n  position: absolute;\n  top: calc(100% + 5px);\n  right: 0;\n  left: 0;\n  z-index: 40;\n  display: flex;\n  flex-direction: column;\n  gap: 4px;\n  max-height: min(420px, 60vh);\n  padding: 4px;\n  overflow: auto;\n  border: 1px solid var(--line);\n  border-radius: 10px;\n  background: color-mix(in srgb, var(--bg) 94%, transparent);\n  box-shadow: 0 12px 32px rgba(0, 0, 0, 0.28);\n  backdrop-filter: blur(14px);\n  scrollbar-color: rgba(255, 255, 255, 0.15) transparent;\n  scrollbar-width: thin;\n}\n\n.aim-root[data-aim-theme=\"light\"] .aim-favorites-panel {\n  scrollbar-color: rgba(15, 23, 42, 0.16) transparent;\n}\n\n.aim-root[data-aim-theme=\"light\"] .aim-favorite-text {\n  scrollbar-color: rgba(15, 23, 42, 0.16) transparent;\n}\n\n.aim-favorite {\n  display: flex;\n  flex: 0 0 auto;\n  flex-direction: column;\n  gap: 5px;\n  padding: 7px 8px;\n  border: 1px solid var(--line);\n  border-radius: 8px;\n  background: var(--panel);\n}\n\n.aim-favorite-meta {\n  display: flex;\n  flex-wrap: wrap;\n  align-items: center;\n  gap: 5px;\n  color: var(--dim);\n  font-size: 9px;\n  line-height: 1.4;\n}\n\n.aim-favorite-session {\n  min-width: 0;\n  max-width: 100%;\n  overflow: hidden;\n  text-overflow: ellipsis;\n  white-space: nowrap;\n}\n\n.aim-favorite-text {\n  max-height: 160px;\n  overflow: auto;\n  padding-right: 2px;\n  color: var(--text);\n  font-size: 11px;\n  line-height: 1.55;\n  overflow-wrap: anywhere;\n  white-space: pre-wrap;\n  scrollbar-color: rgba(255, 255, 255, 0.15) transparent;\n  scrollbar-width: thin;\n}\n\n.aim-favorite-actions {\n  display: flex;\n  flex: 0 0 auto;\n  justify-content: flex-end;\n  gap: 6px;\n}\n\n.aim-favorite-btn {\n  height: 22px;\n  padding: 0 8px;\n  border: 1px solid var(--line);\n  border-radius: 6px;\n  background: transparent;\n  color: var(--muted);\n  font: inherit;\n  font-size: 9.5px;\n  cursor: pointer;\n  transition: color 0.16s ease, border-color 0.16s ease, background 0.16s ease;\n}\n\n.aim-favorite-btn:hover {\n  color: var(--text);\n  border-color: color-mix(in srgb, var(--acc) 38%, transparent);\n  background: color-mix(in srgb, var(--acc) 9%, transparent);\n}\n\n.aim-favorite-btn:focus-visible {\n  outline: 2px solid color-mix(in srgb, var(--acc) 55%, transparent);\n  outline-offset: 1px;\n}\n\n.aim-favorite-btn.is-danger:hover {\n  color: var(--bad);\n  border-color: color-mix(in srgb, var(--bad) 40%, transparent);\n  background: color-mix(in srgb, var(--bad) 9%, transparent);\n}\n\n.aim-favorites-empty,\n.aim-favorites-error,\n.aim-favorite-undo {\n  padding: 10px 8px;\n  color: var(--muted);\n  font-size: 10.5px;\n  line-height: 1.6;\n}\n\n.aim-favorite-undo {\n  display: flex;\n  align-items: center;\n  justify-content: space-between;\n  gap: 8px;\n  padding: 5px 8px;\n  border: 1px solid var(--line);\n  border-radius: 8px;\n  background: var(--panel);\n  color: var(--muted);\n  font-size: 10px;\n}\n\n.aim-favorites-error {\n  color: var(--bad);\n}\n";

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


module.exports = { name: "dsh-ai-mind", inject: ["betterSidebar", "sidebarRight", "sessions", "layout", "uiConversation", "contextMenus"], apply };
return module.exports;
}});
