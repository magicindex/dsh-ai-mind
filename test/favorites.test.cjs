'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')
const { EventEmitter } = require('node:events')
const { mkdtempSync, rmSync } = require('node:fs')
const { tmpdir } = require('node:os')
const { join } = require('node:path')
const { pathToFileURL } = require('node:url')

const storeUrl = pathToFileURL(join(__dirname, '..', 'lib', 'favorites-db.js')).href
const hostUrl = pathToFileURL(join(__dirname, '..', 'lib', 'index.js')).href

test('favorites store persists selections across connections', async () => {
  const { createFavoritesStore } = await import(storeUrl)
  const directory = mkdtempSync(join(tmpdir(), 'aim-favorites-'))
  const path = join(directory, 'favorites.sqlite')
  try {
    const store = createFavoritesStore({ path })
    const first = store.create({
      text: '第一段收藏',
      sessionId: 'session-1',
      sessionTitle: '项目讨论',
      sourceKind: 'assistant-step',
      sourceLabel: '助手回复',
      turn: 3,
    })
    assert.equal(first.id, 1)
    assert.equal(first.text, '第一段收藏')
    assert.equal(first.sessionTitle, '项目讨论')
    assert.equal(first.turn, 3)
    store.create({ text: '第二段\n多行内容', sessionId: 'session-2', sessionTitle: '另一个会话' })
    const listed = store.list()
    assert.equal(listed.total, 2)
    assert.equal(listed.items.length, 2)
    assert.equal(listed.items[0].text, '第二段\n多行内容')
    assert.equal(listed.items[0].id, 2)
    store.close()

    const reopened = createFavoritesStore({ path })
    assert.equal(reopened.list().total, 2)
    assert.equal(reopened.remove(first.id), true)
    assert.equal(reopened.remove(first.id), false)
    assert.equal(reopened.list().total, 1)
    reopened.close()
  } finally {
    rmSync(directory, { recursive: true, force: true })
  }
})

test('favorites store rejects empty/oversized text and resolves DSH_HOME', async () => {
  const { createFavoritesStore, favoritesDbPath } = await import(storeUrl)
  const store = createFavoritesStore({ path: ':memory:' })
  assert.throws(() => store.create({ text: '   ' }), /empty/)
  assert.throws(() => store.create({ text: 'x'.repeat(50_001) }), /too long/)
  store.create({ text: 'ok', sessionTitle: 't'.repeat(600), sourceKind: 'user', sessionLabel: 'ignored' })
  const item = store.list().items[0]
  assert.equal(item.text, 'ok')
  assert.equal(item.sessionTitle.length, 500)
  store.close()

  const resolved = favoritesDbPath({ DSH_HOME: '/vol1/example-home' })
  assert.equal(resolved, join('/vol1/example-home', 'dsh-ai-mind', 'favorites.sqlite'))
})

function makeRequest(method, url, body) {
  const req = new EventEmitter()
  req.method = method
  req.url = url
  process.nextTick(() => {
    if (body !== undefined) req.emit('data', Buffer.from(JSON.stringify(body)))
    req.emit('end')
  })
  return req
}

function makeResponse() {
  const res = new EventEmitter()
  res.statusCode = 200
  res.headers = {}
  res.body = ''
  res.headersSent = false
  res.writableEnded = false
  res.setHeader = (name, value) => {
    res.headers[String(name).toLowerCase()] = value
  }
  res.end = (chunk) => {
    res.body += chunk ?? ''
    res.writableEnded = true
    res.emit('finish')
  }
  return res
}

test('host favorites route lists, saves and deletes through SQLite', async () => {
  const { apply } = await import(hostUrl)
  const directory = mkdtempSync(join(tmpdir(), 'aim-favorites-route-'))
  const previousHome = process.env.DSH_HOME
  process.env.DSH_HOME = directory
  const routes = []
  const disposers = []
  const ctx = {
    effect(fn) {
      const dispose = fn()
      if (typeof dispose === 'function') disposers.push(dispose)
    },
    inject(_services, callback) {
      callback({
        effect(fn) {
          const dispose = fn()
          if (typeof dispose === 'function') disposers.push(dispose)
        },
        webServer: {
          register(route) {
            routes.push(route)
            return () => {}
          },
        },
      })
    },
  }
  try {
    apply(ctx)
    const route = routes.find((entry) => entry.path === '/dsh-ai-mind/favorites')
    assert.ok(route, 'favorites route registered')
    assert.equal(route.kind, 'prefix')
    assert.equal(route.auth, 'required')

    const list = makeResponse()
    await route.handler(makeRequest('GET', '/dsh-ai-mind/favorites'), list)
    assert.equal(list.statusCode, 200)
    assert.deepEqual(JSON.parse(list.body), { ok: true, items: [], total: 0 })

    const created = makeResponse()
    await route.handler(
      makeRequest('POST', '/dsh-ai-mind/favorites', {
        text: '收藏内容',
        sessionId: 'session-a',
        sessionTitle: '测试会话',
        sourceKind: 'assistant-step',
        sourceLabel: '助手回复',
        turn: 2,
      }),
      created,
    )
    assert.equal(created.statusCode, 201)
    const createdPayload = JSON.parse(created.body)
    assert.equal(createdPayload.ok, true)
    assert.equal(createdPayload.item.text, '收藏内容')
    const id = createdPayload.item.id

    const listed = makeResponse()
    await route.handler(makeRequest('GET', '/dsh-ai-mind/favorites'), listed)
    const listedPayload = JSON.parse(listed.body)
    assert.equal(listedPayload.total, 1)
    assert.equal(listedPayload.items[0].id, id)

    const deleted = makeResponse()
    await route.handler(makeRequest('DELETE', `/dsh-ai-mind/favorites/${id}`), deleted)
    assert.equal(deleted.statusCode, 200)
    assert.equal(JSON.parse(deleted.body).deleted, id)

    const missing = makeResponse()
    await route.handler(makeRequest('DELETE', `/dsh-ai-mind/favorites/${id}`), missing)
    assert.equal(missing.statusCode, 404)

    const bad = makeResponse()
    await route.handler(makeRequest('POST', '/dsh-ai-mind/favorites', { text: '   ' }), bad)
    assert.equal(bad.statusCode, 400)
  } finally {
    for (const dispose of disposers.reverse()) {
      try {
        dispose()
      } catch {
        // ignore test cleanup errors
      }
    }
    if (previousHome === undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME = previousHome
    rmSync(directory, { recursive: true, force: true })
  }
})
