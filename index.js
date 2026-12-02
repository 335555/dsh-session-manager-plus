/**
 * Session Manager Plus — Host half.
 *
 * Two capabilities the shipped Web profile does not provide:
 *   1. permanent deletion of an archived Session (log directory + projection cache),
 *   2. an ephemeral "side question" answer that reads the current conversation as
 *      background but writes nothing back to it.
 *
 * Both are exposed as same-origin HTTP routes on the browser carrier, because a
 * plain-JS Client plugin cannot declare generated Remote endpoints.
 */
import { randomUUID } from 'node:crypto'
import { readFile, readdir, rm, stat, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { isAbsolute, join, resolve as resolvePath } from 'node:path'

export const name = 'dsh-session-manager-plus'

const ROUTE_PREFIX = '/dsh-session-manager'
const SESSION_ID = /^session-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu

const SIDE_ASK_SYSTEM = [
  '你是 DeepSeek Harness 会话里的「侧边追问」助手。',
  '用户在主对话中选中了一段文字，想在不打断、也不污染主对话上下文的前提下多问几句。',
  '规则：',
  '1. 只回答被问到的内容：解释、澄清、比较、推导、举例。',
  '2. 不调用、也不建议调用工具；不改动任何文件；不执行命令。',
  '3. 不要复述背景材料，不要寒暄，直接给答案。',
  '4. 用与提问相同的语言回答（默认中文）；可以用 Markdown，但要简洁。',
].join('\n')

/** Session ids are brand strings; reject anything that could escape the storage root. */
function validSessionId(value) {
  return typeof value === 'string' && SESSION_ID.test(value)
}

/** Harness home: the browser carrier always runs inside a `dsh` launcher process. */
function harnessHome() {
  const fromEnv = process.env.DSH_HOME
  if (typeof fromEnv === 'string' && fromEnv.length > 0) return fromEnv
  return join(homedir(), '.dsh')
}

/**
 * The one tool the temp-ask panel gets beyond its preset: `read`.
 *
 * It is registered into the scratch Agent's own scope, so reading a file never
 * needs the coding preset's filesystem suite (and never shows up in the main
 * conversation's tool list).
 */
function scratchReadTool(cwd) {
  const resolve = (target) => {
    const raw = typeof target === 'string' ? target.trim() : ''
    if (raw === '') throw new Error('path is required')
    return isAbsolute(raw) ? raw : resolvePath(cwd ?? process.cwd(), raw)
  }
  return {
    name: 'read',
    description:
      'Read a UTF-8 text file from the local disk and return it with line numbers. Use this to quote file contents in an answer.',
    parameters: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'Absolute path, or a path relative to the working directory.' },
        offset: { type: 'number', description: '1-based first line to start from (optional).' },
        limit: { type: 'number', description: 'Maximum number of lines (optional, default 400).' },
      },
      required: ['path'],
      additionalProperties: false,
    },
    output: {
      schema: {
        type: 'object',
        properties: { path: { type: 'string' }, content: { type: 'string' }, lines: { type: 'number' } },
        required: ['path', 'content', 'lines'],
        additionalProperties: false,
      },
      render: (args, value) => [{ type: 'text', text: String(value?.content ?? '') }],
    },
    timeoutMs: 15_000,
    execute: async (args) => {
      const path = resolve(args?.path)
      const text = await readFile(path, 'utf8')
      const all = text.split('\n')
      const offset = Number.isInteger(args?.offset) && args.offset > 0 ? args.offset : 1
      const limit = Number.isInteger(args?.limit) && args.limit > 0 ? Math.min(args.limit, 2000) : 400
      const slice = all.slice(offset - 1, offset - 1 + limit)
      const content = slice.map((line, index) => `${offset + index}\t${line}`).join('\n')
      return { path, content, lines: slice.length }
    },
  }
}

async function exists(path) {
  try {
    await stat(path)
    return true
  } catch {
    return false
  }
}

async function readJsonBody(req, limit = 4_000_000) {
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > limit) throw new Error('request body too large')
    chunks.push(chunk)
  }
  if (chunks.length === 0) return {}
  const text = Buffer.concat(chunks).toString('utf8')
  if (text.trim() === '') return {}
  return JSON.parse(text)
}

function json(res, status, body) {
  const payload = JSON.stringify(body)
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'content-length': Buffer.byteLength(payload),
  })
  res.end(payload)
}

/** Read the durable archive set; absence of the registry is a refusal, never a pass. */
async function archivedSessionIds(home) {
  const text = await readFile(join(home, 'storages', 'workspace.json'), 'utf8')
  const parsed = JSON.parse(text)
  const ids = parsed?.global?.archivedSessionIds
  return Array.isArray(ids) ? ids : []
}

/** Every `sessions/<project-slug>/<SessionId>` directory for one id. */
async function sessionLogDirs(home, sessionId) {
  const root = join(home, 'sessions')
  let entries
  try {
    entries = await readdir(root, { withFileTypes: true })
  } catch {
    return []
  }
  const dirs = []
  for (const entry of entries) {
    if (!entry.isDirectory()) continue
    const candidate = join(root, entry.name, sessionId)
    if (await exists(candidate)) dirs.push(candidate)
  }
  return dirs
}

/** Text blocks of one derived message, or an empty string for tool-only messages. */
/**
 * The message payload of a message event.
 *
 * The durable log stores it as `data` itself (`{content, role, id, source}`),
 * while some live surfaces wrap it as `data.message`; accept both.
 */
function eventMessage(event) {
  const data = event?.data
  if (data === null || typeof data !== 'object') return undefined
  const inner = data.message
  if (inner !== null && typeof inner === 'object' && Array.isArray(inner.content)) return inner
  return Array.isArray(data.content) ? data : undefined
}

function messageText(message) {
  const parts = []
  for (const block of message?.content ?? []) {
    if (block && block.type === 'text' && typeof block.text === 'string') parts.push(block.text)
  }
  return parts.join('\n').trim()
}

/** Read a Session's own events, live first, durable log second. */
async function sessionEvents(ctx, sessionId) {
  const live = ctx.get('sessions')?.get(sessionId)
  if (live) {
    try {
      return live.ownEvents()
    } catch {
      // fall through to the durable log
    }
  }
  return persistedEvents(ctx, sessionId)
}

/** The whole durable log of one Session (surface node seqs refer to it, not to a live window). */
async function persistedEvents(ctx, sessionId) {
  const persistence = ctx.get('sessionPersistence')
  if (!persistence) return []
  let handle
  try {
    handle = await persistence.open(sessionId, 'read')
    const result = await handle.read()
    return result?.events ?? []
  } catch {
    return []
  } finally {
    if (handle) await handle.close().catch(() => {})
  }
}

/** DSH's compaction checkpoint framing, which the panel replaces with its own. */
const CHECKPOINT_PREAMBLE = /^This is an automatically generated checkpoint condensing an earlier span of the conversation[^\n]*\n+/u

/** Unwraps the tags that mean nothing outside their own surface. */
function plainText(text) {
  return String(text ?? '')
    .replace(CHECKPOINT_PREAMBLE, '')
    .replace(/<\/?summary>/gu, '')
    .replace(/<chat_selection\b[^>]*>/gu, '')
    .replace(/<\/chat_selection>/gu, '')
    .trim()
}

/**
 * Background transcript: the conversation exactly as the main model sees it.
 *
 * `session.surface.nodes` is the model-visible sequence, so a conversation that
 * was compacted contributes its checkpoint summary plus the turns after it —
 * the same shape the main conversation runs on, instead of raw pre-compaction
 * logs that the model already dropped.
 */
function surfaceTranscript(session, events, options = {}) {
  const perMessage = options.perMessage ?? 4000
  const total = options.total ?? 100000
  // `after` turns the same reader into a delta: only the turns this panel has not
  // seen yet, which is how a long-lived panel follows the main conversation.
  const after = typeof options.after === 'number' ? options.after : Number.NEGATIVE_INFINITY
  const order = Array.isArray(session?.surface?.nodes) ? session.surface.nodes : null
  const bySeq = new Map()
  for (const event of events) bySeq.set(event.seq, event)
  // Only completed turns belong in the background: the turn being written right
  // now is the question itself, and replaying it twice confuses the answer.
  let closed = Number.POSITIVE_INFINITY
  let lastEnd = Number.NEGATIVE_INFINITY
  for (const event of events) {
    if (event?.type === 'turn/end' && typeof event.seq === 'number') lastEnd = Math.max(lastEnd, event.seq)
  }
  if (lastEnd > Number.NEGATIVE_INFINITY) closed = lastEnd
  const visible = (order === null ? events : order.map((seq) => bySeq.get(seq)).filter(Boolean)).filter(
    (event) => typeof event?.seq !== 'number' || (event.seq <= closed && event.seq > after),
  )
  const rows = []
  for (const event of visible) {
    if (event.type !== 'user/message' && event.type !== 'assistant/message') continue
    const message = eventMessage(event)
    const isCheckpoint = message?.source?.kind === 'compaction-checkpoint' || message?.source?.kind === 'compact-checkpoint'
    const text = plainText(messageText(message))
    if (text === '') continue
    const body = text.length > perMessage ? `${text.slice(0, perMessage)}…（已截断）` : text
    rows.push(isCheckpoint ? `【主对话压缩摘要】\n${body}` : `【${event.type === 'user/message' ? '用户' : '助手'}】${body}`)
  }
  let digest = rows.join('\n\n')
  // A delta that starts mid-turn (its question opened before the previous ask)
  // would read as an answer to nothing; drop that orphan.
  if (after > Number.NEGATIVE_INFINITY && digest.startsWith('【助手】')) {
    const cut = digest.indexOf('\n\n')
    digest = cut < 0 ? '' : digest.slice(cut + 2)
  }
  if (digest.length > total) digest = `…${digest.slice(digest.length - total)}`
  return digest
}

/** Whitespace-insensitive form used to locate a quote inside the conversation. */
function squeeze(text) {
  return String(text ?? '').replace(/\s+/gu, '')
}

/**
 * The turns around a quoted passage.
 *
 * A quote reaches the panel as a bare string. When it came from a part of the
 * conversation that was compacted away — or from before this panel's snapshot —
 * the model would see one sentence with no idea what it was talking about, so
 * the two messages on each side travel with it.
 */
function quoteContext(events, quote) {
  const needle = squeeze(quote).slice(0, 60)
  if (needle.length < 4) return ''
  const messages = []
  for (const event of events) {
    if (event?.type !== 'user/message' && event?.type !== 'assistant/message') continue
    const text = plainText(messageText(eventMessage(event)))
    if (text === '') continue
    messages.push({ role: event.type === 'user/message' ? '用户' : '助手', text })
  }
  const hit = messages.findIndex((row) => squeeze(row.text).includes(needle))
  if (hit < 0) return ''
  const start = Math.max(0, hit - 2)
  const picked = messages.slice(start, hit + 3)
  // The quoted passage outranks the general transcript, so it gets the same
  // generous budget: a long answer that contains the quote arrives whole instead
  // of being clipped after a thousand characters.
  const perRow = 20000
  const total = 100000
  const rows = picked.map((row, index) => {
    const marker = start + index === hit ? '（被引用）' : ''
    const body = row.text.length > perRow ? `${row.text.slice(0, perRow)}…（已截断）` : row.text
    return `【${row.role}${marker}】${body}`
  })
  let around = rows.join('\n\n')
  if (around.length > total) around = `${around.slice(0, total)}…（已截断）`
  return around
}

/** Activity kinds the Harness reports for a session that must stop before it is removed. */
async function sessionActivity(ctx, sessionId) {
  try {
    const result = await ctx.waterfall('workspace/session-activity', { sessionId }, () => Promise.resolve([]))
    return Array.isArray(result) ? result : []
  } catch {
    return []
  }
}

/**
 * Retire a still-loaded Agent before its log is removed.
 *
 * A loaded Agent's session is the live half of every session list, so its row
 * survives log deletion until the process restarts, and its writer could
 * recreate the directory. The Harness exposes no per-Agent disposal, so the
 * route refuses these Sessions instead of half-deleting them.
 */
function liveAgent(ctx, sessionId) {
  return ctx.get('agents')?.get?.(sessionId)
}

export function apply(ctx) {
  ctx.inject(['webServer'], (wctx) => {
    const webServer = wctx.webServer
    if (!webServer) return () => {}
    const disposers = []

    disposers.push(
      webServer.register({
        kind: 'exact',
        path: `${ROUTE_PREFIX}/info`,
        handler: (req, res) => {
          void (async () => {
            const home = harnessHome()
            const sessionsRoot = join(home, 'sessions')
            let archived = []
            let archivedError
            try {
              archived = await archivedSessionIds(home)
            } catch (error) {
              archivedError = String(error?.message ?? error)
            }
            const selection = ctx.get('agentDefaultModel')?.currentSelection?.()
            const live = ctx.get('sessions')?.list?.() ?? []
            json(res, 200, {
              ok: true,
              home,
              sessionsRoot,
              sessionsRootExists: await exists(sessionsRoot),
              archivedCount: archived.length,
              archivedError,
              hasLlm: Boolean(ctx.get('llm')),
              hasPersistence: Boolean(ctx.get('sessionPersistence')),
              hasAgents: Boolean(ctx.get('agents')),
              defaultModel: selection ? { provider: selection.provider, model: selection.model } : null,
              liveSessionIds: live.map((session) => session.id),
            })
          })().catch((error) => json(res, 500, { ok: false, error: String(error?.message ?? error) }))
        },
      }),
    )

    disposers.push(
      webServer.register({
        kind: 'exact',
        path: `${ROUTE_PREFIX}/delete`,
        handler: (req, res) => {
          void (async () => {
            if (req.method !== 'POST') return json(res, 405, { ok: false, error: 'POST only' })
            const body = await readJsonBody(req)
            const sessionId = body?.sessionId
            if (!validSessionId(sessionId)) return json(res, 400, { ok: false, error: 'sessionId 无效' })

            const home = harnessHome()
            const dirs = await sessionLogDirs(home, sessionId)

            let archived
            try {
              archived = await archivedSessionIds(home)
            } catch (error) {
              return json(res, 500, { ok: false, error: `读不到归档列表：${String(error?.message ?? error)}` })
            }

            // A live log may only be removed once the Session is archived; an
            // already-missing log is a reference cleanup and needs no archive mark.
            if (dirs.length > 0 && !archived.includes(sessionId)) {
              return json(res, 409, { ok: false, error: '只有已归档的会话允许彻底删除。' })
            }

            if (dirs.length > 0) {
              const activity = await sessionActivity(ctx, sessionId)
              if (activity.length > 0) {
                const kinds = activity.map((item) => item?.kind ?? 'turn').join('、')
                return json(res, 409, { ok: false, error: `这个会话还在活动（${kinds}），先停止它再删除。` })
              }
              if (liveAgent(ctx, sessionId)) {
                return json(res, 409, {
                  ok: false,
                  error: '这个会话还留在本次运行的进程里（这次打开过它）。重启 dsh 之后再删除，才能连进程里的记录一起清掉。',
                })
              }
            }

            let unarchived = false
            try {
              await ctx.get('workspaceRegistry')?.unarchiveSession?.(sessionId)
              unarchived = true
            } catch {
              unarchived = false
            }

            const removed = []
            for (const dir of dirs) {
              try {
                await rm(dir, { recursive: true, force: true })
                removed.push(dir)
              } catch (error) {
                return json(res, 500, {
                  ok: false,
                  error: `删除失败：${String(error?.message ?? error)}`,
                  removed,
                  unarchived,
                })
              }
            }

            const cacheFile = join(home, 'storages', 'session_projcache', 'sessions', `${sessionId}.json`)
            if (await exists(cacheFile)) {
              try {
                await rm(cacheFile, { force: true })
                removed.push(cacheFile)
              } catch {
                // the cache is derived state: a failure here is not a failed deletion
              }
            }

            // Drop the id from every workspace's manual order, or the sidebar keeps
            // a title-only row for a Session whose log no longer exists.
            const detached = []
            const registry = ctx.get('workspaceRegistry')
            if (registry?.list) {
              for (const workspace of registry.list()) {
                try {
                  await workspace.detachSession(sessionId)
                  detached.push(workspace.id)
                } catch {
                  // keep deleting: one workspace's bookkeeping must not block the rest
                }
              }
            }

            if (dirs.length === 0 && detached.length === 0) {
              return json(res, 404, { ok: false, error: '找不到这个会话的日志文件。' })
            }

            return json(res, 200, { ok: true, removed, unarchived, detached, sessionId })
          })().catch((error) => json(res, 500, { ok: false, error: String(error?.message ?? error) }))
        },
      }),
    )

    disposers.push(
      webServer.register({
        kind: 'exact',
        path: `${ROUTE_PREFIX}/file`,
        handler: (req, res) => {
          void (async () => {
            // Re-editing a prompt has to re-send its attachments, and the browser
            // can only submit file bytes (the Host promotes them to receipts), so
            // this route hands back the stored bytes of one durable file.
            const url = new URL(req.url ?? '/', 'http://dsh.local')
            const attachmentId = url.searchParams.get('attachmentId') ?? ''
            const name = url.searchParams.get('name') ?? ''
            const bytes = Number(url.searchParams.get('bytes') ?? '')
            if (!/^sha256:[0-9a-f]{64}$/u.test(attachmentId)) return json(res, 400, { ok: false, error: 'attachmentId 不合法。' })
            const attachments = ctx.get('attachments')
            if (!attachments || typeof attachments.readFileStream !== 'function') {
              return json(res, 500, { ok: false, error: '当前 profile 没有可用的附件存储。' })
            }
            const ref = { attachmentId, name: name === '' ? 'file' : name, bytes: Number.isFinite(bytes) ? bytes : 0 }
            res.statusCode = 200
            res.setHeader('content-type', 'application/octet-stream')
            res.setHeader('content-disposition', `attachment; filename*=UTF-8''${encodeURIComponent(ref.name)}`)
            try {
              for await (const chunk of attachments.readFileStream(ref)) res.write(chunk)
              res.end()
            } catch (error) {
              if (!res.headersSent) return json(res, 500, { ok: false, error: String(error?.message ?? error) })
              res.end()
            }
          })().catch((error) => json(res, 500, { ok: false, error: String(error?.message ?? error) }))
        },
      }),
    )

    // ---------------------------------------------------------- scratch session
    //
    // The temp-ask panel answers inside a real throwaway Session: it gets the same
    // tools, cwd and model as the conversation, and the Host hands this plugin the
    // AgentHandle, so `dispose()` plus removing its log is a true "delete on close".

    const scratches = new Map()
    const SCRATCH_TIMEOUT_MS = 180_000
    const SCRATCH_LEDGER = 'session-manager-scratch.json'

    // The Agent publishes every model chunk as `agent/assistant-stream`; the frame
    // carries an attempt id built as `<sessionId>:<attempt>`, which is how a chunk
    // finds the panel currently streaming that scratch Session.
    disposers.push(
      ctx.on('agent/assistant-stream', (payload) => {
        const frame = payload?.frame
        const attempt = typeof frame?.attemptId === 'string' ? frame.attemptId : ''
        if (attempt === '') return
        const cut = attempt.lastIndexOf(':')
        const sessionId = cut > 0 ? attempt.slice(0, cut) : attempt
        const entry = scratches.get(sessionId)
        if (entry && typeof entry.onFrame === 'function') entry.onFrame(frame)
      }),
    )

    const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

    /**
     * Scratch ids are written down as they are created, so a panel that never got
     * to close (crashed browser, killed dsh) cannot leave invisible logs behind:
     * the next startup deletes whatever is still listed.
     */
    async function readScratchLedger(home) {
      try {
        const text = await readFile(join(home, SCRATCH_LEDGER), 'utf8')
        const parsed = JSON.parse(text)
        return Array.isArray(parsed) ? parsed.filter((id) => typeof id === 'string' && validSessionId(id)) : []
      } catch {
        return []
      }
    }

    async function writeScratchLedger(home, ids) {
      try {
        await writeFile(join(home, SCRATCH_LEDGER), JSON.stringify(ids), 'utf8')
      } catch {
        // the ledger is a cleanup aid, never a requirement
      }
    }

    // Two panels opening at once must not lose one id to a read-modify-write race,
    // so every ledger change runs through one queue.
    let ledgerQueue = Promise.resolve()
    function withLedger(task) {
      const run = ledgerQueue.then(task, task)
      ledgerQueue = run.catch(() => {})
      return run
    }

    async function addScratchId(home, scratchId) {
      await withLedger(async () => {
        const ids = await readScratchLedger(home)
        if (!ids.includes(scratchId)) await writeScratchLedger(home, [...ids, scratchId])
      })
    }

    async function removeScratchId(home, scratchId) {
      await withLedger(async () => {
        const ids = await readScratchLedger(home)
        if (ids.includes(scratchId)) await writeScratchLedger(home, ids.filter((id) => id !== scratchId))
      })
    }

    /**
     * What the scratch Session has produced after `from`: the answer text and the
     * reasoning that led to it, kept apart so the panel can show the thinking.
     */
    function scratchAnswer(session, from) {
      let events = []
      try {
        events = session.ownEvents().slice(from)
      } catch {
        return { text: '', reasoning: '' }
      }
      const texts = []
      const thoughts = []
      for (const event of events) {
        if (event?.type !== 'assistant/message') continue
        const content = eventMessage(event)?.content
        if (!Array.isArray(content)) continue
        for (const block of content) {
          if (typeof block?.text !== 'string' || block.text === '') continue
          if (block.type === 'text') texts.push(block.text)
          else if (block.type === 'reasoning' || block.type === 'thinking') thoughts.push(block.text)
        }
      }
      return { text: texts.join('\n').trim(), reasoning: thoughts.join('\n').trim() }
    }

    async function dropScratchFiles(scratchId) {
      const home = harnessHome()
      let dirs = []
      try {
        dirs = await sessionLogDirs(home, scratchId)
      } catch {
        dirs = []
      }
      for (const dir of dirs) {
        try {
          await rm(dir, { recursive: true, force: true })
        } catch {
          // a refused removal leaves one log behind; the row is already unloaded
        }
      }
      const cacheFile = join(home, 'storages', 'session_projcache', 'sessions', `${scratchId}.json`)
      if (await exists(cacheFile)) {
        try {
          await rm(cacheFile, { force: true })
        } catch {
          // derived state only
        }
      }
    }

    disposers.push(
      webServer.register({
        kind: 'exact',
        path: `${ROUTE_PREFIX}/scratch-open`,
        handler: (req, res) => {
          void (async () => {
            if (req.method !== 'POST') return json(res, 405, { ok: false, error: 'POST only' })
            const agents = ctx.get('agents')
            if (!agents || typeof agents.create !== 'function') {
              return json(res, 503, { ok: false, error: '宿主没有提供 agents 服务。' })
            }            const body = await readJsonBody(req)
            const parentSessionId = typeof body?.parentSessionId === 'string' ? body.parentSessionId : ''
            const live = ctx.get('sessions')?.list?.() ?? []
            const parent = live.find((session) => session.id === parentSessionId)
            const parentAgent = parentSessionId && agents.get ? agents.get(parentSessionId) : undefined
            const cwd = parentAgent?.session?.header?.cwd ?? parent?.cwd
            const selection = ctx.get('agentDefaultModel')?.currentSelection?.()
            const scratchId = `session-${randomUUID()}`
            // No fork seed: a history full of the main conversation's tool calls makes
            // the panel agent replay them ("tool result has no matching call") instead
            // of answering. The memory travels as a plain text transcript in the first
            // message instead — same recall, no tool protocol involved.
            // `origin: 'subagent'` is what keeps this Session out of the sidebar: the
            // session list hides subagent-origin sessions outright, and without it the
            // panel shows up under 未分组 titled with the transcript's first line.
            const baseMeta = { ...(cwd === undefined ? {} : { cwd }), origin: 'subagent', delegationDepth: 1 }
            // Whatever the preset gives this Agent, the panel only needs one extra
            // tool of its own: `read`. Registering it into the scratch Agent's scope
            // keeps file access confined to the panel.
            const presetId = 'standard'
            const createOptions = {
              sessionId: scratchId,
              meta: { ...baseMeta, agentPreset: presetId },
              setup: (agentCtx) => {
                // Global tools (memory, todo, skills, MCP servers, …) are dead weight
                // for a one-line side question: hide every one of them, then give the
                // panel the single tool it needs.
                try {
                  const schemas = typeof agentCtx.tools?.schemas === 'function' ? agentCtx.tools.schemas() : []
                  const names = schemas.map((schema) => schema?.name).filter((toolName) => typeof toolName === 'string' && toolName !== '')
                  if (names.length > 0) agentCtx.tools.restrict({ deny: names })
                } catch {
                  // a refused restriction costs tokens, never the panel
                }
                try {
                  agentCtx.tools.register(scratchReadTool(cwd))
                } catch {
                  // a refused registration costs capability, never the panel
                }
              },
              // A directly created agent carries no model of its own; borrow the
              // profile default so the scratch turn behaves like the conversation.
              ...(selection?.provider && selection?.model
                ? {
                    agentOptions: {
                      provider: selection.provider,
                      model: selection.model,
                      ...(selection.reasoningEffort === undefined ? {} : { reasoningEffort: selection.reasoningEffort }),
                    },
                  }
                : {}),
            }
            try {
              const handle = await agents.create(createOptions)
              scratches.set(scratchId, { handle, turns: 0, onFrame: null, syncedThrough: 0, createdAt: Date.now() })
              await addScratchId(harnessHome(), scratchId)
              json(res, 200, { ok: true, scratchId, preset: presetId })
            } catch (error) {
              json(res, 500, { ok: false, error: String(error?.message ?? error) })
            }
          })().catch((error) => json(res, 500, { ok: false, error: String(error?.message ?? error) }))
        },
      }),
    )

    disposers.push(
      webServer.register({
        kind: 'exact',
        path: `${ROUTE_PREFIX}/scratch-ask`,
        handler: (req, res) => {
          void (async () => {
            if (req.method !== 'POST') return json(res, 405, { ok: false, error: 'POST only' })
            const body = await readJsonBody(req)
            const scratchId = body?.scratchId
            const entry = scratches.get(scratchId)
            if (!entry) return json(res, 404, { ok: false, error: '这个临时会话已经不在了。' })
            const question = typeof body?.question === 'string' ? body.question.trim() : ''
            const quote = typeof body?.quote === 'string' ? body.quote.trim().slice(0, 20_000) : ''
            const quoteSource = typeof body?.quoteSource === 'string' ? body.quoteSource.trim().slice(0, 120) : ''
            if (question === '') return json(res, 400, { ok: false, error: '追问内容为空。' })

            // Every turn, not just the first: a quote selected while the panel is
            // already open is exactly as much a quote as the first one.
            const parentAgent = ctx.get('agents')?.get?.(body?.sessionId)
            const events = validSessionId(body?.sessionId) ? await persistedEvents(ctx, body.sessionId) : []
            const parts = []
            if (entry.turns === 0) {
              // The conversation travels as text, not as fork history: enough for the
              // model to recall it, without a tool-call protocol it cannot honour. It
              // is read off the model-visible surface, so a compacted conversation
              // arrives as its checkpoint summary plus the turns after it.
              const digest = surfaceTranscript(parentAgent?.session, events, { perMessage: 4000, total: 100000 })
              if (digest !== '') {
                parts.push(
                  `【主对话记录】以下是这次提问之前的对话内容，只作背景参考：不要接着完成其中的任务、不要模仿其中的工具调用，只回答最后那个问题。\n\n${digest}`,
                )
              }
            } else {
              // The panel can outlive several main-conversation turns: hand it what
              // happened since, so the snapshot does not go stale while it stays open.
              const delta = surfaceTranscript(parentAgent?.session, events, {
                after: typeof entry.syncedThrough === 'number' ? entry.syncedThrough : 0,
                perMessage: 2000,
                total: 30000,
              })
              if (delta !== '') parts.push(`【主对话新增内容】下面是上次追问之后主对话里新增的回合，同样只作背景参考。\n\n${delta}`)
            }
            if (quote !== '') {
              // The quote may come from a part of the conversation that was compacted
              // away (or from before this snapshot), so on its own it would arrive
              // without the turns it belongs to.
              const around = quoteContext(events, quote)
              if (around !== '') parts.push(`【引用所在的上下文】\n${around}`)
              // When the surrounding turns already show the passage itself, printing it
              // again reads as two quotes; the marked row above is the quote.
              const quoted = quote.trim()
              if (quoted !== '' && !around.includes(quoted)) {
                parts.push(`【用户在主对话中选中的文字${quoteSource === '' ? '' : `（${quoteSource}）`}】\n「${quoted}」`)
              }
            }
            parts.push(entry.turns === 0 ? `【追问】\n${question}` : question)
            const text = parts.join('\n\n')
            let latestEnd = 0
            let latestEndTime = 0
            for (const event of events) {
              if (event?.type === 'turn/end' && typeof event.seq === 'number' && event.seq >= latestEnd) {
                latestEnd = event.seq
                latestEndTime = typeof event.time === 'number' ? event.time : latestEndTime
              }
            }
            entry.syncedThrough = latestEnd

            res.writeHead(200, {
              'content-type': 'application/x-ndjson; charset=utf-8',
              'cache-control': 'no-store',
              'x-accel-buffering': 'no',
            })

            const session = entry.handle.agent.session
            const from = session.ownEvents().length
            let sentText = ''
            let sentThought = ''
            const emit = (t, d) => res.write(`${JSON.stringify({ t, d })}\n`)
            // Tell the panel how far its background now reaches, so the header can
            // stop looking like a frozen snapshot the moment a quote pulls new turns in.
            if (latestEndTime > 0) emit('sync', latestEndTime)
            const drain = (state) => {
              if (state.reasoning.length > sentThought.length && state.reasoning.startsWith(sentThought)) {
                emit('r', state.reasoning.slice(sentThought.length))
                sentThought = state.reasoning
              }
              if (state.text.length > sentText.length && state.text.startsWith(sentText)) {
                emit('x', state.text.slice(sentText.length))
                sentText = state.text
              }
            }
            const seen = () => {
              try {
                return session.ownEvents().slice(from)
              } catch {
                return []
              }
            }
            const finished = () => seen().some((event) => event?.type === 'turn/end')
            try {
              // Live frames: the Agent publishes every model chunk as
              // `agent/assistant-stream`, which is what makes the panel type along
              // instead of jumping to the finished answer. A failed attempt is retried
              // from scratch, so a new attempt tells the panel to clear what the
              // previous one had already printed. Frames carry a per-attempt `index`;
              // a chunk that does not advance it was delivered twice (two subscribers
              // after a plugin reload) and must not be printed twice.
              let attempts = 0
              let lastIndex = -1
              entry.onFrame = (frame) => {
                if (frame?.type === 'start') {
                  attempts += 1
                  lastIndex = -1
                  sentText = ''
                  sentThought = ''
                  if (attempts > 1) emit('reset', '')
                  return
                }
                if (frame?.type !== 'chunk') return
                if (typeof frame.index === 'number') {
                  if (frame.index <= lastIndex) return
                  lastIndex = frame.index
                }
                const chunk = frame.chunk
                // Keep the running totals in step with what was printed: the closing
                // pass compares the committed message against them, and a stale total
                // makes it print the whole answer a second time.
                if (chunk?.type === 'text-delta' && typeof chunk.text === 'string' && chunk.text !== '') {
                  sentText += chunk.text
                  emit('x', chunk.text)
                } else if (chunk?.type === 'reasoning-delta' && typeof chunk.text === 'string' && chunk.text !== '') {
                  sentThought += chunk.text
                  emit('r', chunk.text)
                }
              }
              // Drive the owned agent directly: the handle is ours, so the turn runs
              // in this scratch Session and nothing lands in the user's conversation.
              const drive = Promise.resolve().then(() => {
                entry.handle.agent.followup({
                  id: randomUUID(),
                  role: 'user',
                  content: [{ type: 'text', text }],
                  source: { kind: 'user' },
                })
              })
              const deadline = Date.now() + SCRATCH_TIMEOUT_MS
              let failed = null
              drive.catch((error) => {
                failed = error
              })
              while (!finished() && failed === null && Date.now() < deadline) {
                await sleep(150)
              }
              if (failed !== null) {
                emit('e', `追问失败：${String(failed?.message ?? failed)}`)
              } else if (Date.now() >= deadline) {
                // Report why the attempts kept failing instead of a bare timeout.
                let reason = ''
                try {
                  for (const event of seen()) {
                    if (event?.type !== 'assistant/attempt') continue
                    const failure = event.data?.stream?.find?.((entry) => entry?.chunk?.type === 'finish')?.chunk?.reason?.failure
                    if (failure?.message) reason = String(failure.message)
                  }
                } catch {
                  // diagnostics only
                }
                emit('e', `追问超时${reason === '' ? '' : `：${reason}`}`)
              } else {
                // Whatever the live frames missed (a chunk published before this
                // request attached) comes from the committed message.
                drain(scratchAnswer(session, from))
                if (sentText === '') {
                  const kinds = seen().map((event) => event?.type).join(',')
                  const detail = JSON.stringify(seen().map((event) => ({ t: event?.type, d: event?.data }))).slice(0, 1200)
                  emit('e', `追问没有产生文本；会话事件：${kinds === '' ? '无' : kinds}\n${detail}`)
                }
              }
              entry.turns += 1
            } catch (error) {
              emit('e', `追问失败：${String(error?.message ?? error)}`)
            } finally {
              entry.onFrame = null
              res.end()
            }
          })().catch((error) => {
            if (!res.headersSent) json(res, 500, { ok: false, error: String(error?.message ?? error) })
            else res.end()
          })
        },
      }),
    )

    disposers.push(
      webServer.register({
        kind: 'exact',
        path: `${ROUTE_PREFIX}/scratch-cancel`,
        handler: (req, res) => {
          void (async () => {
            if (req.method !== 'POST') return json(res, 405, { ok: false, error: 'POST only' })
            const body = await readJsonBody(req)
            const scratchId = body?.scratchId
            const entry = scratches.get(scratchId)
            if (!entry) return json(res, 200, { ok: true, cancelled: false })
            try {
              // Same call the user's own stop button makes: cancel the running turn
              // and drop what was queued for it.
              const result = entry.handle.agent.cancel({ kind: 'user' })
              if (result && typeof result.then === 'function') await result.catch(() => {})
              json(res, 200, { ok: true, cancelled: true })
            } catch (error) {
              json(res, 500, { ok: false, error: String(error?.message ?? error) })
            }
          })().catch((error) => json(res, 500, { ok: false, error: String(error?.message ?? error) }))
        },
      }),
    )

    disposers.push(
      webServer.register({
        kind: 'exact',
        path: `${ROUTE_PREFIX}/scratch-close`,
        handler: (req, res) => {
          void (async () => {
            if (req.method !== 'POST') return json(res, 405, { ok: false, error: 'POST only' })
            const body = await readJsonBody(req)
            const scratchId = body?.scratchId
            const entry = scratches.get(scratchId)
            if (entry) {
              scratches.delete(scratchId)
              try {
                await entry.handle.dispose()
              } catch {
                // disposal failures must not block removing the log
              }
            }
            if (validSessionId(scratchId)) {
              await dropScratchFiles(scratchId)
              await removeScratchId(harnessHome(), scratchId)
            }
            json(res, 200, { ok: true })
          })().catch((error) => json(res, 500, { ok: false, error: String(error?.message ?? error) }))
        },
      }),
    )

    disposers.push(
      webServer.register({
        kind: 'exact',
        path: `${ROUTE_PREFIX}/side-ask`,
        handler: (req, res) => {
          void (async () => {
            if (req.method !== 'POST') return json(res, 405, { ok: false, error: 'POST only' })
            const llm = ctx.get('llm')
            if (!llm) return json(res, 500, { ok: false, error: '当前 profile 没有可用的 llm 服务。' })
            const body = await readJsonBody(req)
            const sessionId = body?.sessionId
            const question = typeof body?.question === 'string' ? body.question.trim() : ''
            const quote = typeof body?.quote === 'string' ? body.quote.trim().slice(0, 20_000) : ''
            const quoteSource = typeof body?.quoteSource === 'string' ? body.quoteSource.trim().slice(0, 120) : ''
            const thread = Array.isArray(body?.thread) ? body.thread : []
            if (question === '') return json(res, 400, { ok: false, error: '追问内容为空。' })
            if (question.length > 8_000) return json(res, 400, { ok: false, error: '追问内容太长。' })

            const selection = ctx.get('agentDefaultModel')?.currentSelection?.()
            if (!selection?.provider || !selection?.model) {
              return json(res, 500, { ok: false, error: '读不到默认模型配置。' })
            }

            const events = validSessionId(sessionId) ? await persistedEvents(ctx, sessionId) : []
            const digest = surfaceTranscript(ctx.get('agents')?.get?.(sessionId)?.session, events)

            const messages = []
            for (const turn of thread.slice(-12)) {
              const role = turn?.role === 'assistant' ? 'assistant' : 'user'
              const text = typeof turn?.text === 'string' ? turn.text.trim() : ''
              if (text === '') continue
              // Every assistant message must carry its provider metadata: the LLM
              // layer reads `source.replayState` while filtering replay state per
              // adapter, and an absent source throws there.
              messages.push({
                role,
                content: [{ type: 'text', text }],
                ...(role === 'assistant' ? { source: { kind: 'model', provider: selection.provider, model: selection.model } } : {}),
              })
            }

            const first = []
            if (digest !== '') first.push(`【主对话最近的背景】\n${digest}`)
            if (quote !== '') first.push(`【用户在主对话中选中的文字${quoteSource === '' ? '' : `（${quoteSource}）`}】\n「${quote}」`)
            first.push(`【追问】\n${question}`)
            messages.push({ role: 'user', content: [{ type: 'text', text: first.join('\n\n') }] })

            const controller = new AbortController()
            req.on('close', () => controller.abort())

            res.writeHead(200, {
              'content-type': 'text/plain; charset=utf-8',
              'cache-control': 'no-store',
              'x-accel-buffering': 'no',
            })

            try {
              const stream = llm.stream({
                provider: selection.provider,
                model: selection.model,
                ...(selection.reasoningEffort === undefined ? {} : { reasoningEffort: selection.reasoningEffort }),
                system: SIDE_ASK_SYSTEM,
                messages,
                signal: controller.signal,
              })
              for await (const chunk of stream) {
                if (chunk?.type === 'text-delta' && typeof chunk.text === 'string' && chunk.text !== '') {
                  res.write(chunk.text)
                } else if (chunk?.type === 'finish' && chunk.reason?.kind === 'error') {
                  res.write(`\n\n[模型返回错误：${chunk.reason.failure?.message ?? 'unknown'}]`)
                }
              }
            } catch (error) {
              if (!controller.signal.aborted) {
                res.write(`\n\n[追问失败：${String(error?.message ?? error)}]`)
              }
            } finally {
              res.end()
            }
          })().catch((error) => {
            if (!res.headersSent) json(res, 500, { ok: false, error: String(error?.message ?? error) })
            else res.end()
          })
        },
      }),
    )

    // Startup sweep: a panel that never closed leaves its scratch Session on disk.
    // The ledger names exactly those ids, so nothing else is touched.
    void (async () => {
      const home = harnessHome()
      const stale = await readScratchLedger(home)
      if (stale.length === 0) return
      for (const scratchId of stale) {
        await dropScratchFiles(scratchId)
      }
      await writeScratchLedger(home, [])
      ctx.logger?.info?.(`[session-manager] cleaned ${stale.length} leftover temp-ask session(s)`)
    })().catch(() => {})

    return () => {
      for (const dispose of disposers.splice(0)) dispose()
    }
  })
}
