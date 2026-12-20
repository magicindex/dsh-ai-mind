'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')
const { deriveMind, emptyMind, buildSearchDocs, searchDocs } = require('../src/model.cjs')

let seq = 0
const ev = (type, data = {}, time = 1000) => ({ type, seq: (seq += 1), time, data })
const user = (text, time = 1000) => ev('user/message', {
  content: [{ type: 'text', text }],
  source: { kind: 'user' },
}, time)

test('empty entries stay idle, never invent a phase', () => {
  const mind = deriveMind([], { now: 5000, running: false })
  assert.equal(mind.phase, 'idle')
  assert.equal(mind.prompt, '')
  assert.equal(mind.progress, 0)
  assert.equal(mind.mapNodes.length, 1)
  assert.equal(mind.mapNodes[0].kind, 'now')
})

test('live reasoning drives thinking and the live thought stream', () => {
  const entries = [
    user('帮我整理右侧栏插件'),
    { type: 'transient', event: ev('assistant/live-chunk', {
      attemptId: 'a1', turn: 1, step: 2,
      chunk: { type: 'block-start', index: 0, blockType: 'reasoning' },
    }, 2000) },
    { type: 'transient', event: ev('assistant/live-chunk', {
      attemptId: 'a1', turn: 1, step: 2,
      chunk: { type: 'reasoning-delta', index: 0, text: '先确认数据来源，再决定图表布局。' },
    }, 2200) },
  ]
  const mind = deriveMind(entries, { now: 6000, running: true })
  assert.equal(mind.phase, 'thinking')
  assert.equal(mind.thoughtLive, true)
  assert.match(mind.thought, /数据来源/)
  assert.equal(mind.step, 2)
})

test('a running tool call becomes the focused action and a trace task', () => {
  const entries = [
    user('看看目录'),
    ev('tool/call', {
      turn: 1, step: 3, callId: 'c1', name: 'bash',
      arguments: JSON.stringify({ command: 'ls -la', description: '列出目录' }),
    }, 3000),
  ]
  const mind = deriveMind(entries, { now: 9000, running: true })
  assert.equal(mind.phase, 'acting')
  assert.equal(mind.focusTool.name, 'bash')
  assert.match(mind.focus.detail, /列出目录/)
  assert.equal(mind.tasks.length, 1)
  assert.equal(mind.tasks[0].status, 'in_progress')
  assert.equal(mind.mapNodes.some(node => node.active), true)
})

test('surfaces the running tool as an explicit current task', () => {
  const entries = [
    user('跑一个长任务'),
    ev('tool/call', {
      turn: 1, step: 3, callId: 'c1', name: 'bash',
      arguments: JSON.stringify({ command: 'sleep 30', description: '等待构建完成' }),
    }, 3000),
  ]
  const mind = deriveMind(entries, { now: 9000, running: true })
  assert.equal(mind.phase, 'acting')
  assert.equal(mind.activeTask.status, 'in_progress')
  assert.equal(mind.activeTask.sourceId, 'c1')
  assert.match(mind.activeTask.title, /等待构建完成/)
  assert.equal(mind.tasks.some((task) => task.id === 'c1'), true)
})

test('keeps the running action visible even when a todo plan is active', () => {
  const entries = [
    user('按计划执行'),
    ev('tool/call', {
      turn: 1, step: 2, callId: 'p1', name: 'todo_write',
      arguments: JSON.stringify({ todos: [
        { content: '整理数据', status: 'completed' },
        { content: '生成报告', status: 'pending' },
      ] }),
    }, 2000),
    ev('tool/call', {
      turn: 1, step: 3, callId: 'c7', name: 'bash',
      arguments: JSON.stringify({ command: 'make report', description: '生成报告文件' }),
    }, 3000),
  ]
  const mind = deriveMind(entries, { now: 5000, running: true })
  assert.equal(mind.taskSource, 'todo')
  assert.equal(mind.activeTask.sourceId, 'c7')
  assert.match(mind.activeTask.title, /生成报告文件/)
  assert.equal(mind.tasks.some((task) => task.id === 'c7'), false)
})

test('a failed tool call reports error after the turn settles', () => {
  const entries = [
    user('读配置'),
    ev('tool/call', { turn: 1, step: 2, callId: 'c2', name: 'read', arguments: '{"file_path":"/nope"}' }, 3000),
    ev('tool/result', {
      turn: 1, step: 2,
      message: {
        role: 'tool', toolCallId: 'c2', isError: true,
        content: [{ type: 'text', text: 'ENOENT: no such file' }],
      },
    }, 3500),
  ]
  const mind = deriveMind(entries, { now: 9000, running: false })
  assert.equal(mind.phase, 'error')
  assert.match(mind.error, /ENOENT/)
  assert.equal(mind.tools[0].status, 'error')
})

test('todo_write supplies task progress and is not counted as a work item', () => {
  const entries = [
    user('做三件事'),
    ev('tool/call', {
      turn: 1, step: 2, callId: 't1', name: 'todo_write',
      arguments: JSON.stringify({ todos: [
        { content: '确认数据来源', status: 'completed' },
        { content: '实现右侧栏', status: 'in_progress' },
        { content: '安装验证', status: 'pending' },
      ] }),
    }, 3000),
    ev('step/start', { turn: 1, step: 4 }, 4000),
  ]
  const mind = deriveMind(entries, { now: 9000, running: true })
  assert.equal(mind.taskSource, 'todo')
  assert.equal(mind.completed, 1)
  assert.equal(mind.total, 3)
  assert.equal(mind.progress, 33)
  assert.equal(mind.tools.length, 0)
  assert.equal(mind.tasks[1].status, 'in_progress')
})

test('a plan untouched for a long stretch falls back to the tool trace', () => {
  const entries = [
    user('长任务'),
    ev('tool/call', {
      turn: 1, step: 1, callId: 't1', name: 'todo_write',
      arguments: JSON.stringify({ todos: [{ content: '旧计划', status: 'in_progress' }] }),
    }, 2000),
    ev('step/start', { turn: 1, step: 60 }, 3000),
    ev('tool/call', {
      turn: 1, step: 60, callId: 'c9', name: 'grep',
      arguments: '{"pattern":"deriveMind"}',
    }, 4000),
  ]
  const mind = deriveMind(entries, { now: 9000, running: true })
  assert.equal(mind.todoStale, true)
  assert.equal(mind.taskSource, 'trace')
  assert.equal(mind.tasks.length, 1)
  assert.equal(mind.tasks[0].title, '搜索内容 · deriveMind')
})

test('assistant tool-call plus tool/call is de-duplicated by call id', () => {
  const entries = [
    user('跑一下'),
    ev('assistant/message', {
      turn: 1, step: 2,
      message: {
        role: 'assistant',
        content: [{ type: 'tool-call', id: 'c3', name: 'bash', arguments: '{"command":"pwd"}' }],
      },
      usage: { outputTokens: 12 },
    }, 2500),
    ev('tool/call', { turn: 1, step: 2, callId: 'c3', name: 'bash', arguments: '{"command":"pwd"}' }, 2600),
    ev('tool/result', {
      turn: 1, step: 2,
      message: { role: 'tool', toolCallId: 'c3', isError: false, content: [{ type: 'text', text: '/workspace' }] },
    }, 3000),
  ]
  const mind = deriveMind(entries, { now: 6000, running: false })
  assert.equal(mind.tools.length, 1)
  assert.equal(mind.tools[0].status, 'done')
  assert.match(mind.tools[0].result, /workspace/)
  assert.equal(mind.tokens, 12)
})

test('exposes the latest context-window usage for the total-token metric', () => {
  const entries = [
    user('看看当前窗口用量'),
    ev('assistant/message', {
      turn: 2, step: 5,
      message: { role: 'assistant', content: [{ type: 'text', text: '好。' }] },
      usage: {
        inputTokens: 142,
        outputTokens: 197,
        cacheReadTokens: 162176,
        cacheWriteTokens: 0,
        totalTokens: 162515,
      },
    }, 5000),
  ]
  const mind = deriveMind(entries, { now: 6000, running: false })
  assert.equal(mind.tokens, 197)
  assert.equal(mind.contextInput, 142)
  assert.equal(mind.contextOutput, 197)
  assert.equal(mind.contextCache, 162176)
  assert.equal(mind.contextTokens, 162515)
})

test('tracks the active model and the latency of the latest model call', () => {
  const entries = [
    user('继续推进'),
    ev('turn/start', { turn: 1 }, 1000),
    ev('request/context', { provider: 'deepseek-official', model: 'deepseek-flash' }, 1200),
    ev('assistant/message', {
      turn: 1, step: 1,
      message: { role: 'assistant', content: [{ type: 'text', text: '好。' }] },
    }, 4200),
    ev('request/context', { provider: 'deepseek-official', model: 'deepseek-flash' }, 5000),
    ev('assistant/message', {
      turn: 1, step: 2,
      message: { role: 'assistant', content: [{ type: 'text', text: '继续。' }] },
    }, 5600),
  ]
  const mind = deriveMind(entries, { now: 6000, running: false })
  assert.equal(mind.model, 'deepseek-flash')
  assert.equal(mind.provider, 'deepseek-official')
  assert.equal(mind.latency, 600)
  assert.equal(mind.latencyAt, 5600)
})

test('a session without model events reports an empty link state', () => {
  const mind = deriveMind([user('你好')], { now: 3000, running: false })
  assert.equal(mind.model, '')
  assert.equal(mind.provider, '')
  assert.equal(mind.latency, 0)
})

test('turn, step and token totals come from the durable events', () => {
  const entries = [
    ev('turn/start', { turn: 3 }, 1000),
    user('继续', 1100),
    ev('step/start', { turn: 3, step: 4 }, 1200),
    ev('assistant/message', {
      turn: 3, step: 4,
      message: { role: 'assistant', content: [{ type: 'text', text: '完成了。' }] },
      usage: { outputTokens: 42 },
    }, 2000),
  ]
  const mind = deriveMind(entries, { now: 4000, running: false })
  assert.equal(mind.turn, 3)
  assert.equal(mind.step, 4)
  assert.equal(mind.tokens, 42)
  assert.equal(mind.phase, 'done')
  assert.equal(mind.answer, '完成了。')
})


test('collects each reasoning step into a process history', () => {
  const entries = [
    user('把推理过程展示出来'),
    ev('assistant/message', {
      turn: 1, step: 2,
      message: { role: 'assistant', content: [{ type: 'reasoning', text: '先确认数据来源。' }] },
    }, 2000),
    ev('assistant/message', {
      turn: 1, step: 3,
      message: { role: 'assistant', content: [{ type: 'reasoning', text: '再决定导图的布局。' }] },
    }, 3000),
    { type: 'transient', event: ev('assistant/live-chunk', {
      attemptId: 'a1', turn: 1, step: 4,
      chunk: { type: 'reasoning-delta', index: 0, text: '最后开始实现。' },
    }, 4000) },
  ]
  const mind = deriveMind(entries, { now: 5000, running: true })
  assert.equal(mind.thoughtHistory.length, 3)
  assert.deepEqual(mind.thoughtHistory.map(item => item.text), [
    '先确认数据来源。',
    '再决定导图的布局。',
    '最后开始实现。',
  ])
  assert.equal(mind.thoughtHistory[2].live, true)
  assert.equal(mind.thoughtHistory[2].step, 4)
  assert.match(mind.thought, /最后开始实现/)
})

test('does not duplicate a live tail that matches the durable reasoning', () => {
  const entries = [
    user('继续'),
    ev('assistant/message', {
      turn: 1, step: 2,
      message: { role: 'assistant', content: [{ type: 'reasoning', text: '同一段推理。' }] },
    }, 2000),
    { type: 'transient', event: ev('assistant/live-chunk', {
      attemptId: 'a1', turn: 1, step: 2,
      chunk: { type: 'reasoning-delta', index: 0, text: '同一段推理。' },
    }, 2100) },
  ]
  const mind = deriveMind(entries, { now: 3000, running: true })
  assert.equal(mind.thoughtHistory.length, 1)
  assert.equal(mind.thoughtHistory[0].live, true)
})

test('emptyMind stays a valid idle snapshot', () => {
  const mind = emptyMind({ detail: '自定义' })
  assert.equal(mind.phase, 'idle')
  assert.equal(mind.detail, '自定义')
  assert.deepEqual(mind.tasks, [])
  assert.deepEqual(mind.thoughtHistory, [])
})

test('interleaves thoughts and code creation in one timeline', () => {
  const entries = [
    user('实现这个功能'),
    ev('assistant/message', {
      turn: 1, step: 2,
      message: { role: 'assistant', content: [{ type: 'reasoning', text: '先写一个入口文件。' }] },
    }, 2000),
    ev('tool/call', {
      turn: 1, step: 2, callId: 'w1', name: 'write',
      arguments: JSON.stringify({
        file_path: '/workspace/src/app.js',
        content: 'const a = 1\nconst b = 2\n',
      }),
    }, 3000),
    ev('tool/result', {
      turn: 1, step: 2,
      message: { role: 'tool', toolCallId: 'w1', content: [{ type: 'text', text: 'ok' }] },
    }, 3200),
    ev('assistant/message', {
      turn: 1, step: 3,
      message: { role: 'assistant', content: [{ type: 'reasoning', text: '再补一个分支。' }] },
    }, 4000),
    ev('tool/call', {
      turn: 1, step: 3, callId: 'e1', name: 'edit',
      arguments: JSON.stringify({
        file_path: '/workspace/src/app.js',
        old_string: 'const b = 2',
        new_string: 'const b = 3',
      }),
    }, 5000),
  ]
  const mind = deriveMind(entries, { now: 6000, running: true })
  assert.deepEqual(mind.timeline.map(item => item.kind), ['thought', 'code', 'thought', 'code'])
  const write = mind.timeline[1]
  assert.equal(write.tool, 'write')
  assert.equal(write.action, '创建')
  assert.equal(write.file, 'app.js')
  assert.equal(write.language, 'javascript')
  assert.equal(write.lineCount, 2)
  assert.match(write.content, /const a = 1/)
  const edit = mind.timeline[3]
  assert.equal(edit.action, '修改')
  assert.equal(edit.content, 'const b = 3')
  assert.equal(edit.previousLineCount, 1)
  assert.equal(mind.codeCount, 2)
})

test('code timeline ignores non-code tools and keeps running status', () => {
  const entries = [
    user('看看目录'),
    ev('tool/call', {
      turn: 1, step: 2, callId: 'b1', name: 'bash',
      arguments: JSON.stringify({ command: 'ls', description: '列出目录' }),
    }, 2000),
  ]
  const mind = deriveMind(entries, { now: 3000, running: true })
  assert.equal(mind.codeCount, 0)
  assert.deepEqual(mind.timeline, [])
})

test('a running write is already visible as live code creation', () => {
  const entries = [
    user('写文件'),
    ev('tool/call', {
      turn: 1, step: 2, callId: 'w2', name: 'write',
      arguments: JSON.stringify({ file_path: 'README.md', content: '# 标题\n' }),
    }, 2000),
  ]
  const mind = deriveMind(entries, { now: 2500, running: true })
  assert.equal(mind.timeline.length, 1)
  const item = mind.timeline[0]
  assert.equal(item.kind, 'code')
  assert.equal(item.live, true)
  assert.equal(item.status, 'running')
  assert.equal(item.language, 'markdown')
})

test('an idle session keeps the model from durable request context', () => {
  const entries = [ev('request/context', { model: 'deepseek-v4-pro', provider: 'deepseek' }, 1000)]
  for (let i = 0; i < 65; i += 1) entries.push(ev('step/start', { step: i + 1 }, 1100 + i))
  const mind = deriveMind(entries, { now: 9000, running: false })
  assert.equal(mind.model, 'deepseek-v4-pro')
  assert.equal(mind.provider, 'deepseek')
})

test('the latest model selection wins even before it is used', () => {
  const entries = [
    ev('request/context', { model: 'deepseek-v4-pro', provider: 'deepseek' }, 1000),
    ev('model/selection', { model: 'deepseek-flash', provider: 'deepseek' }, 2000),
  ]
  const mind = deriveMind(entries, { now: 3000, running: false })
  assert.equal(mind.model, 'deepseek-flash')
})

test('the session selection projection names the current model', () => {
  const mind = deriveMind([], {
    now: 1000,
    running: false,
    selection: { next: { provider: 'deepseek-official', model: 'deepseek-flash' }, lastUsed: null },
  })
  assert.equal(mind.model, 'deepseek-flash')
  assert.equal(mind.provider, 'deepseek-official')
})

test('search documents cover dialogue prompts, replies and output results only', () => {
  const entries = [
    { type: 'event', event: ev('turn/start', { turn: 2 }, 1000) },
    { type: 'event', event: ev('user/message', {
      id: 'u1',
      content: [{ type: 'text', text: '帮我找一下苹果的位置' }],
      source: { kind: 'user' },
    }, 1100) },
    ev('user/message', {
      content: [{ type: 'text', text: '时间快照里的苹果不应被搜索' }],
      source: { kind: 'time-context' },
    }, 1200),
    { type: 'event', event: ev('assistant/message', {
      turn: 2, step: 3,
      message: {
        id: 'm1',
        role: 'assistant',
        content: [
          { type: 'reasoning', text: '先检索苹果出现的上下文' },
          { type: 'text', text: '苹果在这里。' },
        ],
      },
    }, 2000) },
    ev('tool/call', {
      turn: 2, step: 4, callId: 'c1', name: 'read',
      arguments: JSON.stringify({ file_path: '/tmp/Apple.txt' }),
    }, 2100),
    ev('tool/result', {
      turn: 2, step: 4,
      message: { role: 'tool', toolCallId: 'c1', content: [{ type: 'text', text: '文件内容：红苹果' }] },
    }, 2200),
    { type: 'transient', event: ev('assistant/live-chunk', {
      turn: 2, step: 5, chunk: { type: 'text-delta', index: 0, text: '苹果流式内容' },
    }, 2300) },
  ]
  const docs = buildSearchDocs(entries)
  const kinds = docs.map((doc) => doc.kind)
  assert.deepEqual(kinds, ['user', 'answer', 'tool-result'])
  assert.equal(docs[0].turn, 2)
  assert.equal(docs[0].messageId, 'u1')
  assert.equal(docs.find((doc) => doc.kind === 'answer').text, '苹果在这里。')
  assert.equal(docs.find((doc) => doc.kind === 'tool-result').label, '输出结果 · read')
  assert.match(docs.find((doc) => doc.kind === 'tool-result').text, /红苹果/)
  assert.equal(docs.some((doc) => doc.kind === 'reasoning'), false, 'thoughts are not indexed')
  assert.equal(docs.some((doc) => doc.kind === 'tool'), false, 'tool call arguments are not indexed')
  assert.equal(docs.some((doc) => /先检索苹果/.test(doc.text)), false)
  assert.equal(docs.some((doc) => /Apple\.txt/.test(doc.text)), false)
  assert.equal(docs.some((doc) => /时间快照/.test(doc.text)), false)
  assert.equal(docs.some((doc) => /流式内容/.test(doc.text)), false)
})

test('searchDocs matches case-insensitively with highlighted snippets', () => {
  const docs = buildSearchDocs([
    ev('turn/start', { turn: 1 }, 1000),
    ev('user/message', { id: 'u1', content: [{ type: 'text', text: 'Find the Apple in this review' }], source: { kind: 'user' } }, 1100),
    ev('assistant/message', {
      turn: 1, step: 1,
      message: { role: 'assistant', content: [{ type: 'text', text: 'The apple is on line two.' }] },
    }, 2000),
  ])
  const result = searchDocs(docs, 'APPLE')
  assert.equal(result.total, 2)
  assert.equal(result.matches.length, 2)
  assert.equal(result.truncated, false)
  assert.equal(result.matches[0].snippet.match.toLowerCase(), 'apple')
  assert.match(result.matches[0].snippet.after, /in this review/)
  assert.equal(result.matches[1].turn, 1)
  assert.equal(result.matches[1].step, 1)
})

test('searchDocs reports truncation and ignores blank queries', () => {
  const docs = buildSearchDocs([
    ev('turn/start', { turn: 1 }, 1000),
    ev('user/message', { id: 'u1', content: [{ type: 'text', text: 'alpha' }], source: { kind: 'user' } }, 1100),
    ev('assistant/message', {
      turn: 1, step: 1,
      message: { role: 'assistant', content: [{ type: 'text', text: 'alpha one' }] },
    }, 1200),
    ev('assistant/message', {
      turn: 1, step: 2,
      message: { role: 'assistant', content: [{ type: 'text', text: 'alpha two' }] },
    }, 1300),
  ])
  const limited = searchDocs(docs, 'alpha', { limit: 2 })
  assert.equal(limited.total, 3)
  assert.equal(limited.matches.length, 2)
  assert.equal(limited.truncated, true)
  assert.deepEqual(searchDocs(docs, '   '), { query: '', total: 0, matches: [], truncated: false })
})
