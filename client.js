/**
 * Session Manager Plus — Client half.
 *
 * Adds four session-level conveniences to the Web GUI:
 *   1. an "edit" action on every user message that replays the edit as a new
 *      version of the conversation (overwrite or branch),
 *   2. a selection toolbar with 引用 / 追问 on conversation text,
 *   3. an ephemeral side-question panel in the right sidebar,
 *   4. a "彻底删除" row for archived Sessions in the sidebar row menu.
 *
 * Draft persistence is shipped by ui-conversation (per-Session localStorage) and
 * is not re-implemented here.
 */
window.__ModuleLoader__.load({
  id: 'dsh-session-manager-plus',
  factory(require) {
    const React = require('react')
    const h = React.createElement

    const NS = 'sessionManager'
    const TAB_ID = 'session-manager-plus.side-ask'
    const TAB_KIND = 'session-manager-side-ask'
    const API = '/dsh-session-manager'

    let t = (key) => key
    let ctx = null

    const zh = {
      'edit.action': '编辑',
      'edit.send': '发送',
      'edit.cancel': '取消',
      'edit.empty': '内容不能为空。',
      'edit.imageFailed': '有 {count} 个附件读不出来，这次先不提交，免得丢附件。',
      'version.title': '选择版本处理方式',
      'version.hint': '编辑后的提问会替换这条消息，并从它重新开始。原会话里这条消息之后的内容不会进入新版本。',
      'version.overwrite': '覆盖当前版本',
      'version.overwriteDesc': '新版本取代当前会话。',
      'version.archiveOld': '把原会话存入「已归档」（不勾选就彻底删掉）',
      'version.notDeleted': '原会话已进「已归档」。这次运行的进程还留着它，重启 dsh 后可以在那里彻底删除。',
      'version.branch': '另存为新分支',
      'version.branchDesc': '当前会话保持不动，新版本成为一条独立的分支会话。',
      'version.working': '正在创建新版本…',
      'version.failed': '没能创建新版本：{message}',
      'quote.action': '引用',
      'quote.whole': '把整条提问引用到输入框',
      'quote.marked': '已引用',
      'copy.action': '复制',
      'copy.done': '已复制',
      'copy.failed': '复制失败',
      'quote.inserted': '已引用到输入框',
      'quote.noComposer': '当前没有可写入的输入框。',
      'ask.action': '引用追问',
      'ask.open': '引用这段，临时追问',
      'ask.title': '临时追问',
      'ask.subtitle': '临时提问，不进主对话',
      'ask.placeholder': '追问点什么…（Enter 发送，Shift+Enter 换行）',
      'ask.placeholderShort': '发消息或创建任务，/ 调用指令',
      'ask.send': '发送',
      'ask.stop': '停止',
      'ask.clear': '清空',
      'ask.clearQuote': '去掉这段引用',
      'ask.thinking': '正在思考…',
      'ask.thinkingLabel': '思考',
      'ask.base': '基于「{title}」',
      'ask.branchAt': '{time} 起',
      'ask.branchAtHint': '从这个时间点的对话开始；之后主对话新增的回合，会在下一次提问时一起带上',
      'ask.syncedTo': '已跟进到 {time}',
      'ask.ephemeral': '关掉这个标签页，这些追问就消失了。',
      'ask.noSession': '先在左侧打开一个会话。',
      'ask.greeting': '侧边追问：基于主对话背景回答，关闭即丢弃，不写入任何会话记录。',
      'delete.menu': '彻底删除',
      'delete.title': '彻底删除这个会话？',
      'delete.body': '会话日志和投影缓存会从磁盘删除，无法恢复。',
      'delete.archiveFirst': '这个会话还没归档，会先归档再删；如果这次运行的进程还占着它，删除会被拒绝，会话恢复原状。',
      'delete.liveHint': '这个会话如果本次运行中还打开过（还留在进程里），需要重启 dsh 之后再删。',
      'delete.note': '{title}',
      'delete.confirm': '彻底删除',
      'delete.cancel': '取消',
      'delete.working': '正在删除…',
      'delete.failed': '删除失败：{message}',
      'common.close': '关闭',
    }

    const en = {
      'edit.action': 'Edit',
      'edit.send': 'Send',
      'edit.cancel': 'Cancel',
      'edit.empty': 'The message cannot be empty.',
      'edit.imageFailed': '{count} attachment(s) could not be read, so nothing was submitted — nothing was lost.',
      'version.title': 'Choose how to keep this version',
      'version.hint': 'The edited message replaces this one and the conversation continues from it. Messages after it are not carried over.',
      'version.overwrite': 'Overwrite this version',
      'version.overwriteDesc': 'The new version replaces this conversation.',
      'version.archiveOld': 'Move the original conversation to Archived (unchecked deletes it)',
      'version.notDeleted': 'The original conversation is in Archived. This run still holds it, so it can be deleted for good after dsh restarts.',
      'version.branch': 'Save as a new branch',
      'version.branchDesc': 'Keep this conversation untouched and continue the edited message as a separate branch.',
      'version.working': 'Creating the new version…',
      'version.failed': 'Could not create the new version: {message}',
      'quote.action': 'Quote',
      'quote.whole': 'Quote this message into the composer',
      'quote.marked': 'Quoted',
      'copy.action': 'Copy',
      'copy.done': 'Copied',
      'copy.failed': 'Copy failed',
      'quote.inserted': 'Quoted into the composer',
      'quote.noComposer': 'There is no composer to write into.',
      'ask.action': 'Quoted ask',
      'ask.open': 'Quote this and ask in a temp panel',
      'ask.title': 'Temp ask',
      'ask.subtitle': 'Temporary, never enters the conversation',
      'ask.placeholder': 'Ask a follow-up… (Enter to send, Shift+Enter for a newline)',
      'ask.placeholderShort': 'Send a message, / for commands',
      'ask.send': 'Send',
      'ask.stop': 'Stop',
      'ask.clear': 'Clear',
      'ask.clearQuote': 'Remove this quote',
      'ask.thinking': 'Thinking…',
      'ask.thinkingLabel': 'Thinking',
      'ask.base': 'Based on “{title}”',
      'ask.branchAt': 'from {time}',
      'ask.branchAtHint': 'The conversation from this moment on; turns added afterwards are handed over with the next question',
      'ask.syncedTo': 'caught up to {time}',
      'ask.ephemeral': 'Close this tab and the questions are gone.',
      'ask.noSession': 'Open a conversation on the left first.',
      'ask.greeting': 'Side chat answers with the conversation as background. Nothing is written back.',
      'delete.menu': 'Delete permanently',
      'delete.title': 'Delete this conversation permanently?',
      'delete.body': 'The session log and its projection cache are removed from disk. This cannot be undone.',
      'delete.archiveFirst': 'This conversation is not archived yet, so it is archived first and then deleted; if this run still holds it, the delete is refused and the conversation is put back.',
      'delete.liveHint': 'A Session still loaded in this run (opened since startup) can only be deleted after restarting dsh.',
      'delete.note': '{title}',
      'delete.confirm': 'Delete permanently',
      'delete.cancel': 'Cancel',
      'delete.working': 'Deleting…',
      'delete.failed': 'Delete failed: {message}',
      'common.close': 'Close',
    }

    // ---------------------------------------------------------------- helpers

    /** Tiny external store: one shared modal/selection state for root-scope UI. */
    function createStore(initial) {
      let state = initial
      const listeners = new Set()
      return {
        get: () => state,
        set(next) {
          state = typeof next === 'function' ? next(state) : next
          for (const listener of listeners) listener()
        },
        subscribe(listener) {
          listeners.add(listener)
          return () => listeners.delete(listener)
        },
      }
    }

    const ui = createStore({ dialog: null, notice: null })

    function openDialog(dialog) {
      ui.set((state) => ({ ...state, dialog }))
    }

    function closeDialog() {
      ui.set((state) => ({ ...state, dialog: null }))
    }

    function formatTemplate(template, params) {
      if (!params) return template
      return template.replace(/\{(\w+)\}/g, (match, name) => (name in params ? String(params[name]) : match))
    }

    function textOf(block) {
      return block && block.type === 'text' && typeof block.text === 'string' ? block.text : ''
    }

    /** Split Host content blocks the way the shipped user bubble does. */
    function contentParts(content) {
      const texts = []
      const attachments = []
      const rest = []
      for (const block of content || []) {
        const b = block
        if (b && b.type === 'text' && typeof b.text === 'string') texts.push(b.text)
        else if (b && b.type === 'image' && b.attachment !== undefined) attachments.push({ type: 'image', image: { attachment: b.attachment } })
        else if (b && b.type === 'file' && b.attachment !== undefined) attachments.push({ type: 'file', file: b.attachment })
        else rest.push(b)
      }
      return { text: texts.join(''), attachments, rest }
    }

    function clockText(time) {
      if (typeof time !== 'number' || !Number.isFinite(time)) return ''
      try {
        return new Date(time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      } catch {
        return ''
      }
    }

    /** Chip caption: one flattened line, short enough to stay a chip. */
    function quoteLabel(text) {
      const flat = text.replace(/\s+/gu, ' ').trim()
      return flat.length > 28 ? `${flat.slice(0, 28)}…` : flat
    }

    /**
     * Where a quote came from, read off the Chat row the selection sits in.
     * The row carries `data-chat-turn` and `data-chat-flow-kind`.
     * @returns `{ label, turn, role }` or undefined when the row is not a transcript row.
     */
    function sourceOfNode(node) {
      const el = node && node.nodeType === 3 ? node.parentElement : node
      if (!el || typeof el.closest !== 'function') return undefined
      const turnRow = el.closest('[data-chat-turn]')
      const kindRow = el.closest('[data-chat-flow-kind]')
      const turn = turnRow ? Number(turnRow.getAttribute('data-chat-turn')) : NaN
      const kind = kindRow ? kindRow.getAttribute('data-chat-flow-kind') : null
      const roles = {
        user: '提问',
        steering: '插话',
        'assistant-step': '回答',
        'tool-call': '工具输出',
        'turn-process': '过程输出',
        command: '命令',
        context: '注入的上下文',
      }
      const role = kind && Object.hasOwn(roles, kind) ? roles[kind] : null
      if (!Number.isFinite(turn) && role === null) return undefined
      const parts = []
      if (Number.isFinite(turn)) parts.push(`第 ${turn} 轮`)
      if (role !== null) parts.push(role)
      return {
        label: parts.join(' · '),
        ...(Number.isFinite(turn) ? { turn } : {}),
        ...(role === null ? {} : { role }),
      }
    }

    /** Marker wrapping every quoted selection, so a transcript can show it as a chip. */
    const QUOTE_TAG = 'chat_selection'

    /**
     * The text a quote contributes to the prompt: one structured block naming the
     * conversation, the turn, the role and the selected text — the same shape
     * Cursor sends — wrapped in newlines so two quotes never share a line.
     */
    function quotePayload(text, source, sessionId) {
      const body = text.trim()
      const attrs = []
      if (typeof sessionId === 'string' && sessionId !== '') attrs.push(`agent_id="${sessionId}"`)
      if (source && Number.isFinite(source.turn)) attrs.push(`turn="${source.turn}"`)
      if (source && typeof source.role === 'string' && source.role !== '') attrs.push(`role="${source.role}"`)
      const open = attrs.length === 0 ? `<${QUOTE_TAG}>` : `<${QUOTE_TAG} ${attrs.join(' ')}>`
      return `\n${open}\n${body}\n</${QUOTE_TAG}>\n`
    }

    /** Split a prompt body into plain text and the quoted selections it carries. */
    function splitQuotes(text) {
      if (typeof text !== 'string' || !text.includes(`<${QUOTE_TAG}`)) return null
      const pattern = new RegExp(`<${QUOTE_TAG}([^>]*)>\\n?([\\s\\S]*?)\\n?</${QUOTE_TAG}>`, 'gu')
      const segments = []
      let cursor = 0
      for (const match of text.matchAll(pattern)) {
        const start = match.index ?? 0
        if (start > cursor) segments.push({ kind: 'text', text: text.slice(cursor, start) })
        const attrs = match[1] ?? ''
        const turnMatch = /turn="([^"]*)"/u.exec(attrs)
        const roleMatch = /role="([^"]*)"/u.exec(attrs)
        segments.push({
          kind: 'quote',
          text: (match[2] ?? '').trim(),
          turn: turnMatch ? turnMatch[1] : null,
          role: roleMatch ? roleMatch[1] : null,
        })
        cursor = start + match[0].length
      }
      if (cursor === 0) return null
      if (cursor < text.length) segments.push({ kind: 'text', text: text.slice(cursor) })
      return segments
    }

    // ------------------------------------------------------------- quote marks

    /**
     * Passages live quotes point at. The transcript only tints them: the mark is
     * a colour, never a badge, a number or an overlay on top of the text.
     */
    const marks = createStore({ marks: [] })
    let markSeq = 0

    function markQuoted(range, source, owner, payload) {
      if (!range) return
      markSeq += 1
      // A panel may point at one passage at a time; the draft accumulates quotes.
      const kept = marks.get().marks.filter((item) => {
        if (owner === 'panel') return item.owner !== 'panel'
        // Quoting the same passage twice keeps a single badge for it.
        const sameRange =
          item.range.startContainer === range.startContainer &&
          item.range.startOffset === range.startOffset &&
          item.range.endContainer === range.endContainer &&
          item.range.endOffset === range.endOffset
        return !(item.owner === 'draft' && sameRange)
      })
      marks.set({ marks: [...kept, { id: markSeq, range, label: source?.label ?? '', owner, payload: payload ?? '' }] })
    }

    /** Drop marks selected by `predicate` (draft quotes retire with their chip). */
    function dropMarks(predicate) {
      const current = marks.get().marks
      const next = current.filter((item) => !predicate(item))
      if (next.length !== current.length) marks.set({ marks: next })
    }

    function clearMarks(owner) {
      dropMarks((item) => owner === undefined || item.owner === owner)
    }

    // ------------------------------------------------------------- composer IO

    /**
     * Quoted selections become real composer chips: the editor shows a short
     * label, and the send path expands the chip back into a blockquote through
     * this source's codec. The map is persisted because a chip survives a page
     * reload while this module's memory does not.
     */
    const QUOTE_SOURCE = 'session-quote'
    const QUOTE_STORE_KEY = 'dsh.session-manager.quotes.v1'
    const QUOTE_LIMIT = 80

    // Whether an overwrite moves the original conversation to Archived. Kept in
    // the browser so the answer the user gave once is not asked again every time.
    const ARCHIVE_PREF_KEY = 'dsh.session-manager.archive-old.v1'

    function readArchivePreference() {
      try {
        return localStorage.getItem(ARCHIVE_PREF_KEY) !== '0'
      } catch {
        return true
      }
    }

    function writeArchivePreference(value) {
      try {
        localStorage.setItem(ARCHIVE_PREF_KEY, value ? '1' : '0')
      } catch {
        // a preference is nice to have, never required
      }
    }

    function readQuoteMap() {
      try {
        const raw = localStorage.getItem(QUOTE_STORE_KEY)
        const parsed = raw === null ? {} : JSON.parse(raw)
        return parsed && typeof parsed === 'object' ? parsed : {}
      } catch {
        return {}
      }
    }

    function writeQuoteMap(map) {
      try {
        localStorage.setItem(QUOTE_STORE_KEY, JSON.stringify(map))
      } catch {
        // storage full or disabled: the chip still carries its clipboard text
      }
    }

    function putQuote(id, text) {
      const map = readQuoteMap()
      map[id] = text
      const ids = Object.keys(map)
      if (ids.length > QUOTE_LIMIT) {
        for (const stale of ids.slice(0, ids.length - QUOTE_LIMIT)) delete map[stale]
      }
      writeQuoteMap(map)
    }

    /** Codec: chip ref → the blockquote the model receives. */
    function quoteTextOf(ref) {
      const value = readQuoteMap()[ref]
      return typeof value === 'string' ? value : `[引用的文字已失效：${ref}]`
    }

    /**
     * The overlay lives at root scope and cannot see a Session's input actions,
     * so the per-Session dock entry publishes them here. Only the mounted
     * conversation writes, and the most recent mount is the on-screen Session.
     */
    const composers = { bySession: new Map(), active: null }

    function composerFor(sessionId) {
      if (sessionId && composers.bySession.has(sessionId)) return composers.bySession.get(sessionId)
      return composers.active ? composers.bySession.get(composers.active) : undefined
    }

    /**
     * Put a quote into the resident composer: a chip at the caret when the
     * machine accepts one, plain quoted text otherwise.
     * @returns the payload that was written, or false.
     */
    function appendQuoteToComposer(text, sessionId, source) {
      const api = composerFor(sessionId)
      if (!api) return false
      const quote = text.trim()
      if (quote === '') return false
      const activeId = sessionId ?? composers.active ?? undefined
      if (typeof api.insertQuote === 'function' && api.insertQuote(quote, source)) return quotePayload(quote, source, activeId)
      if (typeof api.insertQuoteText === 'function' && api.insertQuoteText(quote, source)) return quotePayload(quote, source, activeId)
      const body = quotePayload(quote, source, activeId)
      const current = api.getDraft() || ''
      api.setDraft(current.trim() === '' ? `${body}\n\n` : `${body}\n\n${current}`)
      return body
    }

    /**
     * The right-Sidebar page kind deduplicates per pane, so a second open of the
     * same tab does not necessarily re-record new navigation params. The selected
     * text therefore travels through this store: opening always publishes a new
     * request, and the panel consumes it whether it was already mounted or not.
     */
    const sideAsk = createStore({ request: null })

    /**
     * The right column is one surface shared by every Session, so a panel's thread
     * would be wiped by switching conversations. Each Session therefore keeps its
     * own thread, draft and scratch Session here, and the panel restores them when
     * that conversation comes back on screen.
     */
    const panelMemory = new Map()

    function panelStateFor(sessionId) {
      return panelMemory.get(sessionId) ?? { thread: [], draft: '', quote: '', quoteSource: '', scratchId: '', branchAt: 0, syncedAt: 0 }
    }

    function rememberPanel(sessionId, patch) {
      if (!sessionId) return
      panelMemory.set(sessionId, { ...panelStateFor(sessionId), ...patch })
    }

    function openSideAsk(options) {
      if (!ctx) return
      const sessionId = options?.sessionId || (composers.active ? composers.active : undefined)
      if (!sessionId) {
        openDialog({ kind: 'notice', text: t('ask.noSession') })
        return
      }
      const quote = typeof options?.quote === 'string' ? options.quote.slice(0, 8000) : ''
      sideAsk.set({ request: { sessionId, quote, sourceLabel: options?.source?.label ?? '', nonce: Date.now() } })
      try {
        // The right column is per Session, so opening into `sessionId`'s own surface
        // means each conversation keeps its own temp-ask tab and thread.
        if (typeof ctx.sidebarRight.openTabIn === 'function') ctx.sidebarRight.openTabIn(sessionId, TAB_KIND)
        else ctx.sidebarRight.openTab(TAB_KIND)
      } catch (error) {
        openDialog({ kind: 'notice', text: String(error?.message ?? error) })
        return
      }
      try {
        if (!ctx.sidebarRight.isExpanded()) ctx.sidebarRight.toggleExpanded()
      } catch {
        // presentation only
      }
    }

    // -------------------------------------------------------------- http calls

    async function postJson(path, body, signal) {
      const response = await fetch(`${API}${path}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
        signal,
      })
      const text = await response.text()
      let parsed
      try {
        parsed = JSON.parse(text)
      } catch {
        parsed = null
      }
      if (!response.ok || (parsed && parsed.ok === false)) {
        const message = parsed?.error || text.slice(0, 300) || `HTTP ${response.status}`
        const error = new Error(message)
        error.status = response.status
        throw error
      }
      return parsed
    }

    /** Read one streamed text response into `onDelta`. */
    async function readTextStream(response, onDelta) {
      if (!response.ok || !response.body) {
        const text = await response.text().catch(() => '')
        let message = text
        try {
          message = JSON.parse(text).error || text
        } catch {
          // keep raw text
        }
        throw new Error(message || `HTTP ${response.status}`)
      }
      const reader = response.body.getReader()
      const decoder = new TextDecoder()
      for (;;) {
        const chunk = await reader.read()
        if (chunk.done) break
        const text = decoder.decode(chunk.value, { stream: true })
        if (text !== '') onDelta(text)
      }
    }

    async function streamSideAsk({ sessionId, quote, quoteSource, question, thread, signal, onDelta }) {
      const response = await fetch(`${API}/side-ask`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ sessionId, quote, quoteSource, question, thread }),
        signal,
      })
      await readTextStream(response, onDelta)
    }

    /**
     * The panel's preferred transport: a throwaway Session this plugin owns.
     * `openScratch` hands back its id, the answer streams out of a real turn, and
     * `closeScratch` disposes the agent and removes its log — nothing survives.
     */
    async function openScratch(sessionId) {
      const response = await fetch(`${API}/scratch-open`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ parentSessionId: sessionId }),
      })
      const body = await response.json().catch(() => null)
      if (!response.ok || !body || body.ok !== true || typeof body.scratchId !== 'string') {
        throw new Error(body?.error ?? `HTTP ${response.status}`)
      }
      return body.scratchId
    }

    async function askScratch({ scratchId, sessionId, quote, quoteSource, question, signal, onDelta, onReasoning, onReset, onSync }) {
      const response = await fetch(`${API}/scratch-ask`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ scratchId, sessionId, quote, quoteSource, question }),
        signal,
      })
      if (!response.ok || !response.body) {
        const text = await response.text().catch(() => '')
        let message = text
        try {
          message = JSON.parse(text).error || text
        } catch {
          // keep raw text
        }
        throw new Error(message || `HTTP ${response.status}`)
      }
      // The Host streams one JSON object per line: { t: 'r' | 'x' | 'e', d }.
      const reader = response.body.getReader()
      const decoder = new TextDecoder()
      let buffer = ''
      let failure = null
      const handleLine = (line) => {
        const trimmed = line.trim()
        if (trimmed === '' || failure !== null) return
        try {
          const event = JSON.parse(trimmed)
          if (event?.t === 'r') onReasoning(String(event.d ?? ''))
          else if (event?.t === 'x') onDelta(String(event.d ?? ''))
          else if (event?.t === 'reset') onReset()
          else if (event?.t === 'sync') onSync(Number(event.d ?? 0))
          else if (event?.t === 'e') failure = new Error(String(event.d ?? '追问失败'))
        } catch (error) {
          if (error instanceof SyntaxError) onDelta(trimmed)
          else throw error
        }
      }
      for (;;) {
        const chunk = await reader.read()
        if (chunk.done) break
        buffer += decoder.decode(chunk.value, { stream: true })
        let index
        while ((index = buffer.indexOf('\n')) >= 0) {
          const line = buffer.slice(0, index)
          buffer = buffer.slice(index + 1)
          handleLine(line)
        }
      }
      handleLine(buffer)
      if (failure !== null) throw failure
    }

    async function closeScratch(scratchId) {
      if (!scratchId) return
      try {
        await fetch(`${API}/scratch-close`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ scratchId }),
          keepalive: true,
        })
      } catch {
        // the Host also drops the log on its own; this is best effort
      }
    }

    /** Cancel the scratch Session's running turn (the panel's stop button). */
    async function cancelScratch(scratchId) {
      if (!scratchId) return
      try {
        await fetch(`${API}/scratch-cancel`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ scratchId }),
        })
      } catch {
        // a failed cancel only costs tokens; the panel itself already stopped
      }
    }

    // --------------------------------------------------------------- markdown

    /**
     * Minimal Markdown for the temp-ask panel: headings, bold/italic/inline code,
     * links, bullet and numbered lists, fenced code, quotes and tables. The panel
     * is our own surface, so the transcript's renderer is not available here.
     */
    function renderInline(text, keyPrefix) {
      const nodes = []
      let last = 0
      let index = 0
      const pattern = /(`[^`]+`|\*\*[^*]+\*\*|__[^_]+__|\*[^*\n]+\*|\[[^\]]+\]\([^)\s]+\))/g
      for (const match of String(text ?? '').matchAll(pattern)) {
        const start = match.index ?? 0
        if (start > last) nodes.push(text.slice(last, start))
        const token = match[0]
        const key = `${keyPrefix}-i${index}`
        if (token.startsWith('`')) nodes.push(h('code', { key }, token.slice(1, -1)))
        else if (token.startsWith('**') || token.startsWith('__')) nodes.push(h('strong', { key }, token.slice(2, -2)))
        else if (token.startsWith('*')) nodes.push(h('em', { key }, token.slice(1, -1)))
        else {
          const link = /^\[([^\]]+)\]\(([^)\s]+)\)$/u.exec(token)
          nodes.push(
            link
              ? h('a', { key, href: link[2], target: '_blank', rel: 'noreferrer noopener' }, link[1])
              : token,
          )
        }
        last = start + token.length
        index += 1
      }
      if (last < text.length) nodes.push(text.slice(last))
      return nodes
    }

    function markdownTableRow(line) {
      return line
        .trim()
        .replace(/^\|/u, '')
        .replace(/\|$/u, '')
        .split('|')
        .map((cell) => cell.trim())
    }

    function renderMarkdown(source) {
      const lines = String(source ?? '').replace(/\r\n/gu, '\n').split('\n')
      const blocks = []
      let i = 0
      let counter = 0
      const nextKey = () => `md${(counter += 1)}`
      const isTableStart = (index) =>
        /^\s*\|/u.test(lines[index] ?? '') && /^\s*\|?[\s:|-]+\|/u.test(lines[index + 1] ?? '') && /-/u.test(lines[index + 1] ?? '')
      while (i < lines.length) {
        const line = lines[i]
        if (/^\s*```/u.test(line)) {
          const body = []
          i += 1
          while (i < lines.length && !/^\s*```/u.test(lines[i])) {
            body.push(lines[i])
            i += 1
          }
          i += 1
          blocks.push(h('pre', { key: nextKey(), className: 'sm-codeBlock' }, h('code', null, body.join('\n'))))
          continue
        }
        if (/^\s*$/u.test(line)) {
          i += 1
          continue
        }
        const heading = /^(#{1,6})\s+(.*)$/u.exec(line)
        if (heading) {
          blocks.push(h(`h${Math.min(heading[1].length, 6)}`, { key: nextKey() }, renderInline(heading[2], nextKey())))
          i += 1
          continue
        }
        if (/^\s*([-*_])\1{2,}\s*$/u.test(line)) {
          blocks.push(h('hr', { key: nextKey() }))
          i += 1
          continue
        }
        if (isTableStart(i)) {
          const header = markdownTableRow(line)
          i += 2
          const rows = []
          while (i < lines.length && /^\s*\|/u.test(lines[i])) {
            rows.push(markdownTableRow(lines[i]))
            i += 1
          }
          blocks.push(
            h(
              'table',
              { key: nextKey(), className: 'sm-mdTable' },
              h('thead', null, h('tr', null, header.map((cell, ci) => h('th', { key: ci }, renderInline(cell, `th${ci}`))))),
              h(
                'tbody',
                null,
                rows.map((row, ri) =>
                  h('tr', { key: ri }, row.map((cell, ci) => h('td', { key: ci }, renderInline(cell, `td${ri}-${ci}`)))),
                ),
              ),
            ),
          )
          continue
        }
        if (/^\s*>\s?/u.test(line)) {
          const body = []
          while (i < lines.length && /^\s*>\s?/u.test(lines[i])) {
            body.push(lines[i].replace(/^\s*>\s?/u, ''))
            i += 1
          }
          blocks.push(h('blockquote', { key: nextKey() }, renderInline(body.join('\n'), nextKey())))
          continue
        }
        if (/^\s*[-*+]\s+/u.test(line)) {
          const items = []
          while (i < lines.length && /^\s*[-*+]\s+/u.test(lines[i])) {
            items.push(lines[i].replace(/^\s*[-*+]\s+/u, ''))
            i += 1
          }
          blocks.push(h('ul', { key: nextKey() }, items.map((item, ii) => h('li', { key: ii }, renderInline(item, `ul${ii}`)))))
          continue
        }
        if (/^\s*\d+[.)]\s+/u.test(line)) {
          const items = []
          while (i < lines.length && /^\s*\d+[.)]\s+/u.test(lines[i])) {
            items.push(lines[i].replace(/^\s*\d+[.)]\s+/u, ''))
            i += 1
          }
          blocks.push(h('ol', { key: nextKey() }, items.map((item, ii) => h('li', { key: ii }, renderInline(item, `ol${ii}`)))))
          continue
        }
        const para = []
        while (
          i < lines.length &&
          !/^\s*$/u.test(lines[i]) &&
          !/^\s*(```|#{1,6}\s|>|[-*+]\s|\d+[.)]\s|\|)/u.test(lines[i])
        ) {
          para.push(lines[i])
          i += 1
        }
        if (para.length === 0) {
          para.push(lines[i])
          i += 1
        }
        blocks.push(h('p', { key: nextKey() }, renderInline(para.join('\n'), nextKey())))
      }
      return blocks
    }

    // ------------------------------------------------------------------- icons

    function icon(name, size) {
      const common = {
        width: size || 16,
        height: size || 16,
        viewBox: '0 0 16 16',
        fill: 'none',
        stroke: 'currentColor',
        strokeWidth: 1.4,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
        'aria-hidden': true,
      }
      const paths = {
        copy: ['M5.5 3.5h6a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1h-6a1 1 0 0 1-1-1v-6a1 1 0 0 1 1-1z', 'M3.5 10.5v1a1 1 0 0 0 1 1h6'],
        pencil: ['M11.2 2.3 13.7 4.8 5.6 12.9 2.6 13.4 3.1 10.4z', 'M9.9 3.6 12.4 6.1'],
        quote: ['M6.4 3.6C4.6 4.5 3.5 6.2 3.5 8.3c0 2 1.1 3.4 2.7 3.4 1.3 0 2.3-.9 2.3-2.2 0-1.2-.8-2.1-2-2.1-.3 0-.6.1-.8.2.2-1.1 1-2 2.1-2.5z', 'M12.9 3.6c-1.8.9-2.9 2.6-2.9 4.7 0 2 1.1 3.4 2.7 3.4 1.3 0 2.3-.9 2.3-2.2 0-1.2-.8-2.1-2-2.1-.3 0-.6.1-.8.2.2-1.1 1-2 2.1-2.5z'],
        trash: ['M2.8 4.4h10.4', 'M6.4 4.4V3.1h3.2v1.3', 'M4.4 4.4l.6 8.4h6l.6-8.4', 'M6.8 6.8v4M9.2 6.8v4'],
        side: ['M2.5 3.5h11v9h-11z', 'M9.8 3.5v9'],
        close: ['M4 4l8 8', 'M12 4l-8 8'],
        send: ['M2.6 8h9.2', 'M8.4 4.4 12 8l-3.6 3.6'],
        stop: ['M4.6 4.6h6.8v6.8H4.6z'],
      }
      return h('svg', common, (paths[name] || []).map((d, index) => h('path', { key: index, d })))
    }

    /**
     * The right-Sidebar guide capsule artwork. The guide passes `size` and an
     * optional `className`; the glyph is a chat bubble with a divider, which reads
     * as "ask without leaving the conversation".
     */
    function SideAskGuideIcon({ size = 24, className }) {
      return h(
        'svg',
        {
          width: size,
          height: size,
          viewBox: '0 0 24 24',
          fill: 'none',
          stroke: 'currentColor',
          strokeWidth: 1.4,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
          className,
          'aria-hidden': true,
        },
        h('path', { d: 'M3.6 4.6h16.8v11.2H10.6L6.2 19.6v-3.8H3.6z' }),
        h('path', { d: 'M7.6 9h8.8M7.6 12.4h5.6' }),
      )
    }

    // ------------------------------------------------------------- user message

    /** The message row whose inline editor is open (one at a time). */
    const editors = createStore({ key: null })

    /**
     * Rewrite one prompt as prompt content: the edited text plus every attachment
     * the message carried. The Host only accepts image bytes and file receipts on
     * the wire, so a stored image is read back through the authorized loader and a
     * stored file is streamed back through the plugin's own route and re-uploaded.
     */
    async function promptPartsOf(content, text, loadImage, sessionId) {
      const parts = []
      let unreadable = 0
      for (const block of Array.isArray(content) ? content : []) {
        if (!block || !block.attachment) continue
        if (block.type === 'image') {
          try {
            const attachment = block.attachment
            const url = await loadImage(attachment)
            if (!url) {
              unreadable += 1
              continue
            }
            const response = await fetch(url)
            if (!response.ok) {
              unreadable += 1
              continue
            }
            const blob = await response.blob()
            const data = await new Promise((resolve, reject) => {
              const reader = new FileReader()
              reader.onload = () => {
                const result = String(reader.result ?? '')
                const comma = result.indexOf(',')
                resolve(comma < 0 ? '' : result.slice(comma + 1))
              }
              reader.onerror = () => reject(reader.error)
              reader.readAsDataURL(blob)
            })
            if (data === '') {
              unreadable += 1
              continue
            }
            parts.push({
              type: 'image',
              mediaType: attachment.mediaType,
              data,
              ...(typeof attachment.name === 'string' && attachment.name !== '' ? { name: attachment.name } : {}),
            })
          } catch {
            unreadable += 1
          }
          continue
        }
        if (block.type === 'file') {
          try {
            const attachment = block.attachment
            const name = typeof attachment?.name === 'string' && attachment.name !== '' ? attachment.name : 'file'
            const query = new URLSearchParams({ attachmentId: String(attachment?.attachmentId ?? ''), name, bytes: String(attachment?.bytes ?? 0) })
            const response = await fetch(`${API}/file?${query.toString()}`)
            if (!response.ok) {
              unreadable += 1
              continue
            }
            const blob = await response.blob()
            const uploader = ctx?.get?.('fileUpload')
            if (!uploader || typeof uploader.upload !== 'function') {
              unreadable += 1
              continue
            }
            const result = await uploader.upload(sessionId, blob, name)
            if (!result || result.ok !== true) {
              unreadable += 1
              continue
            }
            parts.push({ type: 'file', receiptId: result.value.receiptId })
          } catch {
            unreadable += 1
          }
        }
      }
      if (text !== '') parts.push({ type: 'text', text })
      return { parts, unreadable }
    }

    /**
     * The prompt editor, in place of the message itself: the text is editable
     * right there and the images the message carried stay visible underneath, so
     * nobody has to remember what will be re-sent.
     */
    function InlinePromptEditor({ initial, preserved, renderFactorySlot, loadImage, facts, onCancel, onNext }) {
      // A message that carries quotes must not open showing raw `<chat_selection>`
      // markup: the quotes become readable placeholders in the text (so their
      // position survives editing) and chips above the box, and the exact payload
      // is put back on submit.
      const quotes = React.useMemo(() => {
        const pattern = new RegExp(`<${QUOTE_TAG}([^>]*)>\\n?([\\s\\S]*?)\\n?</${QUOTE_TAG}>`, 'gu')
        const found = []
        for (const match of String(initial ?? '').matchAll(pattern)) {
          const attrs = match[1] ?? ''
          const turn = /turn="([^"]*)"/u.exec(attrs)
          const role = /role="([^"]*)"/u.exec(attrs)
          found.push({
            raw: match[0],
            text: (match[2] ?? '').trim(),
            turn: turn ? turn[1] : null,
            role: role ? role[1] : null,
          })
        }
        return found
      }, [initial])

      const tokenFor = (index) => {
        const quote = quotes[index]
        const head = quote.text.replace(/\s+/gu, ' ').slice(0, 16)
        return `【引用 ${index + 1}：${head}${quote.text.length > 16 ? '…' : ''}】`
      }

      const editable = React.useMemo(() => {
        if (quotes.length === 0) return String(initial ?? '')
        let index = 0
        return String(initial ?? '').replace(new RegExp(`<${QUOTE_TAG}([^>]*)>\\n?([\\s\\S]*?)\\n?</${QUOTE_TAG}>`, 'gu'), () => tokenFor(index++))
      }, [initial, quotes])

      const [value, setValue] = React.useState(editable)
      const [error, setError] = React.useState(null)
      const areaRef = React.useRef(null)
      const hasVisual = (preserved.attachments?.length ?? 0) > 0 || (preserved.extraBlocks?.length ?? 0) > 0

      const grow = () => {
        const node = areaRef.current
        if (!node) return
        node.style.height = 'auto'
        node.style.height = `${Math.min(node.scrollHeight, 420)}px`
      }

      React.useLayoutEffect(() => {
        const node = areaRef.current
        if (!node) return
        node.focus()
        node.setSelectionRange(node.value.length, node.value.length)
        grow()
      }, [])

      React.useEffect(grow, [value])
      React.useEffect(() => setValue(editable), [editable])

      const restore = (draft) => {
        if (quotes.length === 0) return draft
        const used = new Set()
        let next = draft.replace(/【引用\s*(\d+)[:：][^】]*】/gu, (match, number) => {
          const index = Number(number) - 1
          const quote = quotes[index]
          if (!quote || used.has(index)) return match
          used.add(index)
          return quote.raw
        })
        // A quote whose placeholder was edited away still belongs to the message.
        for (let index = 0; index < quotes.length; index += 1) {
          if (!used.has(index)) next = `${quotes[index].raw}\n${next}`
        }
        return next
      }

      const submit = () => {
        const next = restore(value).trim()
        if (next === '') {
          setError(t('edit.empty'))
          return
        }
        onNext(next)
      }

      return h(
        'div',
        { className: 'sm-inlineEdit' },
        hasVisual
          ? h(
              'div',
              { className: 'sm-inlineVisual' },
              renderFactorySlot('conversation.chat.user.content', {
                content: { ...preserved, text: '' },
                loadImage,
                facts,
                interactive: false,
              }),
            )
          : null,
        quotes.length > 0
          ? h(
              'div',
              { className: 'sm-inlineQuotes' },
              quotes.map((quote, index) =>
                h(
                  'span',
                  {
                    key: index,
                    className: 'sm-sentQuote',
                    title: [quote.turn ? `第 ${quote.turn} 轮` : '', quote.role ?? '', quote.text].filter(Boolean).join(' · '),
                  },
                  icon('quote', 12),
                  h('span', { className: 'sm-sentQuoteText' }, quoteLabel(quote.text)),
                ),
              ),
            )
          : null,
        h('textarea', {
          ref: areaRef,
          className: 'sm-inlineInput',
          value,
          rows: 1,
          onChange: (event) => {
            setValue(event.target.value)
            setError(null)
          },
          onKeyDown: (event) => {
            if (event.key === 'Escape') {
              event.preventDefault()
              onCancel()
            }
            if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
              event.preventDefault()
              submit()
            }
          },
        }),
        error ? h('div', { className: 'sm-inlineError' }, error) : null,
        h(
          'div',
          { className: 'sm-inlineFoot' },
          h('button', { type: 'button', className: 'sm-ghostBtn sm-smallBtn', onClick: onCancel }, t('edit.cancel')),
          h('button', { type: 'button', className: 'sm-primaryBtn sm-smallBtn', onClick: submit }, t('edit.send')),
        ),
      )
    }

    function UserNodeView(props) {
      const { node, renderFactorySlot, loadImage, sessionId } = props
      const data = node.data || {}
      const rowRef = React.useRef(null)
      const rowKey = String(node.key ?? data.seq ?? node.anchorSeq ?? '')
      // One editor at a time: opening another message's editor restores this one.
      const editing = React.useSyncExternalStore(editors.subscribe, editors.get, editors.get).key === rowKey
      const parts = React.useMemo(() => contentParts(data.content), [data.content])
      const prepared = React.useMemo(
        () => ({
          text: parts.text,
          attachments: parts.attachments,
          extraBlocks: parts.rest,
          ...(data.referenceLabels === undefined ? {} : { referenceLabels: data.referenceLabels }),
        }),
        [parts, data.referenceLabels],
      )
      const facts = React.useMemo(
        () => ({
          ...(data.referenceLabels === undefined ? {} : { sessionLabels: data.referenceLabels }),
          ...(data.skillNames === undefined ? {} : { skillNames: data.skillNames }),
        }),
        [data.referenceLabels, data.skillNames],
      )
      // A prompt that carries quoted selections is composed here instead: the
      // bubble keeps its prose and each quote shows as the same chip the composer
      // used, so a sent message reads like it did while it was being written.
      // (Hooks stay above every early return: skipping one would crash the row.)
      const segments = React.useMemo(() => splitQuotes(parts.text), [parts.text])

      const commit = (text) => {
        editors.set({ key: null })
        openDialog({
          kind: 'version',
          sessionId,
          boundary: Math.max(0, (typeof data.seq === 'number' ? data.seq : node.anchorSeq) - 1),
          text,
          content: data.content,
          loadImage,
        })
      }

      if (editing) {
        return h(
          'div',
          { className: 'sm-userRow sm-userRowEditing', ref: rowRef },
          h(InlinePromptEditor, {
            initial: parts.text,
            preserved: prepared,
            renderFactorySlot,
            loadImage,
            facts,
            onCancel: () => editors.set({ key: null }),
            onNext: commit,
          }),
        )
      }

      const quote = () => {
        if (parts.text.trim() === '') return
        const turn = node.location?.turn?.turn
        const source = { label: typeof turn === 'number' ? `第 ${turn} 轮 · 提问` : '提问' }
        const payload = appendQuoteToComposer(parts.text, sessionId, source)
        if (!payload) {
          openDialog({ kind: 'notice', text: t('quote.noComposer') })
          return
        }
        try {
          const row = rowRef.current
          if (row) {
            const range = document.createRange()
            range.selectNodeContents(row)
            markQuoted(range, source, 'draft', payload)
          }
        } catch {
          // the marker is a nicety
        }
      }

      const copy = () => {
        const text = parts.text
        if (text === '') return
        const done = () => ui.set((state) => ({ ...state, notice: t('copy.done') }))
        const failed = () => ui.set((state) => ({ ...state, notice: t('copy.failed') }))
        try {
          if (navigator.clipboard?.writeText) navigator.clipboard.writeText(text).then(done, failed)
          else failed()
        } catch {
          failed()
        }
      }

      return h(
        'div',
        { className: 'sm-userRow', ref: rowRef },
        segments
          ? h(
              React.Fragment,
              null,
              prepared.attachments.length > 0 || prepared.extraBlocks.length > 0
                ? renderFactorySlot('conversation.chat.user.content', {
                    content: { ...prepared, text: '' },
                    loadImage,
                    facts,
                    interactive: true,
                  })
                : null,
              h(
                'div',
                { className: 'sm-ownBubble' },
                segments.map((segment, index) =>
                  segment.kind === 'quote'
                    ? h(
                        'span',
                        {
                          key: index,
                          className: 'sm-sentQuote',
                          title: [segment.turn ? `第 ${segment.turn} 轮` : '', segment.role ?? '', segment.text].filter(Boolean).join(' · '),
                        },
                        icon('quote', 12),
                        h('span', { className: 'sm-sentQuoteText' }, quoteLabel(segment.text)),
                      )
                    : h('span', { key: index, className: 'sm-ownText' }, segment.text.replace(/^\n+|\n+$/gu, '')),
                ),
              ),
            )
          : renderFactorySlot('conversation.chat.user.content', { content: prepared, loadImage, facts, interactive: true }),
        h(
          'div',
          { className: 'sm-foot' },
          h(
            'div',
            { className: 'sm-actions' },
            h(
              'button',
              { type: 'button', className: 'sm-actionBtn', title: t('copy.action'), onClick: copy },
              icon('copy', 13),
              h('span', null, t('copy.action')),
            ),
            h(
              'button',
              { type: 'button', className: 'sm-actionBtn', title: t('edit.action'), onClick: () => editors.set({ key: rowKey }) },
              icon('pencil', 13),
              h('span', null, t('edit.action')),
            ),
            h(
              'button',
              { type: 'button', className: 'sm-actionBtn', title: t('quote.whole'), onClick: quote },
              icon('quote', 13),
              h('span', null, t('quote.action')),
            ),
          ),
          // The clock is metadata, not an action: it stays put while the buttons
          // fade in, which is what the transcript does everywhere else.
          h('span', { className: 'sm-time' }, clockText(data.time)),
        ),
      )
    }

    // ------------------------------------------------------------- selected text

    /** Describe the current selection when it sits in conversation prose. */
    function selectionInfo() {
      const selection = typeof window.getSelection === 'function' ? window.getSelection() : null
      if (!selection || selection.isCollapsed || selection.rangeCount === 0) return null
      const text = selection.toString().trim()
      if (text === '') return null
      const range = selection.getRangeAt(0)
      let node = range.commonAncestorContainer
      if (node && node.nodeType === 3) node = node.parentElement
      if (!node || typeof node.closest !== 'function') return null
      if (node.closest('.sm-selbar, .sm-mask, [data-composer-card], [data-lexical-editor], input, textarea')) return null
      if (!node.closest('[data-conversation-content]')) return null
      const rect = range.getBoundingClientRect()
      if (!rect || (rect.width === 0 && rect.height === 0)) return null
      return { text: text.slice(0, 8000), rect, range, source: sourceOfNode(range.startContainer) }
    }

    function SelectionBar() {
      const [bar, setBar] = React.useState(null)

      React.useEffect(() => {
        let timer = 0
        const clear = () => {
          setBar((current) => (current === null ? current : null))
        }
        const refresh = () => {
          const info = selectionInfo()
          if (!info) {
            clear()
            return
          }
          const width = 168
          const left = Math.min(Math.max(8, info.rect.left + info.rect.width / 2 - width / 2), window.innerWidth - width - 8)
          const above = info.rect.top > 60
          const top = above ? info.rect.top - 44 : Math.min(info.rect.bottom + 8, window.innerHeight - 48)
          setBar({ text: info.text, left, top, range: info.range, source: info.source })
        }
        const schedule = () => {
          if (timer) clearTimeout(timer)
          timer = setTimeout(() => {
            timer = 0
            refresh()
          }, 16)
        }
        const onMouseUp = (event) => {
          if (event.target && event.target.closest && event.target.closest('.sm-selbar')) return
          setTimeout(schedule, 0)
        }
        const onKeyUp = (event) => {
          if (event.key === 'Escape') {
            clear()
            return
          }
          if (event.shiftKey || event.key === 'Shift') setTimeout(schedule, 0)
        }
        const onSelectionChange = () => {
          const selection = window.getSelection()
          if (!selection || selection.isCollapsed) clear()
        }
        const onScroll = () => clear()

        document.addEventListener('mouseup', onMouseUp, true)
        document.addEventListener('keyup', onKeyUp, true)
        document.addEventListener('selectionchange', onSelectionChange)
        window.addEventListener('scroll', onScroll, true)
        window.addEventListener('resize', onScroll)
        return () => {
          if (timer) clearTimeout(timer)
          document.removeEventListener('mouseup', onMouseUp, true)
          document.removeEventListener('keyup', onKeyUp, true)
          document.removeEventListener('selectionchange', onSelectionChange)
          window.removeEventListener('scroll', onScroll, true)
          window.removeEventListener('resize', onScroll)
        }
      }, [])

      if (!bar) return null

      const dismiss = () => {
        setBar(null)
        try {
          window.getSelection()?.removeAllRanges()
        } catch {
          // nothing to clear
        }
      }

      return h(
        'div',
        {
          className: 'sm-selbar',
          style: { left: `${Math.round(bar.left)}px`, top: `${Math.round(bar.top)}px` },
          role: 'toolbar',
          onMouseDown: (event) => event.preventDefault(),
        },
        h(
          'button',
          {
            type: 'button',
            className: 'sm-selbarBtn',
            title: t('quote.whole'),
            onClick: () => {
              const { text, range, source } = bar
              const payload = appendQuoteToComposer(text, undefined, source)
              dismiss()
              if (!payload) openDialog({ kind: 'notice', text: t('quote.noComposer') })
              else markQuoted(range, source, 'draft', payload)
            },
          },
          icon('quote', 14),
          h('span', null, t('quote.action')),
        ),
        h(
          'button',
          {
            type: 'button',
            className: 'sm-selbarBtn',
            title: t('ask.open'),
            onClick: () => {
              const { text, range, source } = bar
              dismiss()
              openSideAsk({ quote: text, source })
              markQuoted(range, source, 'panel')
            },
          },
          icon('side', 14),
          h('span', null, t('ask.action')),
        ),
      )
    }

    // ----------------------------------------------------------- side-ask panel

    function SideAskBody(props) {
      const state = React.useSyncExternalStore(sideAsk.subscribe, sideAsk.get, sideAsk.get)
      const request = state.request
      const [sessionId, setSessionId] = React.useState(props.sessionId)
      const [quote, setQuote] = React.useState(() => panelStateFor(props.sessionId).quote)
      const [quoteSource, setQuoteSource] = React.useState(() => panelStateFor(props.sessionId).quoteSource)
      const [thread, setThread] = React.useState(() => panelStateFor(props.sessionId).thread)
      const [draft, setDraft] = React.useState(() => panelStateFor(props.sessionId).draft)
      const [branchAt, setBranchAt] = React.useState(() => panelStateFor(props.sessionId).branchAt ?? 0)
      // Where the panel's background currently reaches: the same as branchAt until a
      // follow-up pulls newer turns in, then later than it.
      const [syncedAt, setSyncedAt] = React.useState(() => panelStateFor(props.sessionId).syncedAt ?? 0)
      const [busy, setBusy] = React.useState(false)
      const [error, setError] = React.useState(null)
      // Which conversation this panel belongs to: the title of the Session it was
      // opened from, read from the same catalog the sidebar renders.
      const baseTitle = React.useMemo(() => {
        try {
          const snapshot = ctx?.sessions?.list?.getSnapshot?.()
          const entry = snapshot?.byId?.[sessionId]
          return typeof entry?.title === 'string' ? entry.title : ''
        } catch {
          return ''
        }
      }, [sessionId])
      const abortRef = React.useRef(null)
      const scrollRef = React.useRef(null)
      const threadRef = React.useRef([])
      const seenRequest = React.useRef(0)
      /** The throwaway Session answering this panel (created on first send). */
      const scratchRef = React.useRef('')

      // Each conversation keeps its own panel: switching away parks the thread and
      // switching back brings it (and its scratch Session) back.
      const panelKey = props.sessionId
      React.useEffect(() => {
        if (busy) return
        const saved = panelStateFor(panelKey)
        setThread(saved.thread)
        setDraft(saved.draft)
        setQuote(saved.quote)
        setQuoteSource(saved.quoteSource)
        setBranchAt(saved.branchAt ?? 0)
        setSyncedAt(saved.syncedAt ?? 0)
        scratchRef.current = saved.scratchId
        setError(null)
      }, [panelKey])

      React.useEffect(() => {
        rememberPanel(panelKey, { syncedAt })
      }, [syncedAt, panelKey])

      React.useEffect(() => {
        rememberPanel(panelKey, { thread })
      }, [thread, panelKey])
      React.useEffect(() => {
        rememberPanel(panelKey, { draft })
      }, [draft, panelKey])
      React.useEffect(() => {
        rememberPanel(panelKey, { quote, quoteSource })
      }, [quote, quoteSource, panelKey])

      // Take the snapshot when the panel appears, not when the first question is
      // sent: the header can then show which moment this thread branched from,
      // and the first send does not have to wait for a session to be built.
      React.useEffect(() => {
        if (!panelKey) return undefined
        if (panelStateFor(panelKey).scratchId) return undefined
        let cancelled = false
        void (async () => {
          try {
            const id = await openScratch(panelKey)
            if (cancelled) {
              void closeScratch(id)
              return
            }
            const seededAt = Date.now()
            scratchRef.current = id
            setBranchAt(seededAt)
            rememberPanel(panelKey, { scratchId: id, branchAt: seededAt })
          } catch {
            // the first send retries and falls back to the lightweight channel
          }
        })()
        return () => {
          cancelled = true
        }
      }, [panelKey])

      const stop = React.useCallback(() => {
        if (abortRef.current) {
          abortRef.current.abort()
          abortRef.current = null
        }
        // Aborting the fetch only closes the browser side; the scratch Session keeps
        // working until its turn is cancelled on the Host.
        if (scratchRef.current !== '') void cancelScratch(scratchRef.current)
        setBusy(false)
      }, [])

      React.useEffect(() => {
        // Every open (a fresh selection, or the sidebar entry) publishes a request;
        // a new nonce starts a new thread in the same tab.
        if (!request || request.nonce === seenRequest.current) return
        // Every Session owns its own temp-ask tab, so a request aimed at another
        // conversation must be left for that conversation's panel.
        if (request.sessionId && props.sessionId && request.sessionId !== props.sessionId) return
        seenRequest.current = request.nonce
        if (abortRef.current) abortRef.current.abort()
        abortRef.current = null
        setBusy(false)
        setError(null)
        setThread([])
        setDraft('')
        setQuote(request.quote || '')
        setQuoteSource(request.sourceLabel || '')
        if (request.sessionId) setSessionId(request.sessionId)
        // Consume the request: a panel reopened later must start blank.
        sideAsk.set({ request: null })
      }, [request])

      React.useEffect(() => () => {
        if (abortRef.current) abortRef.current.abort()
        clearMarks('panel')
        // Closing the panel ends the throwaway Session: dispose it and drop its log.
        if (scratchRef.current !== '') {
          void closeScratch(scratchRef.current)
          scratchRef.current = ''
        }
        // Closing the tab is the documented "these questions are gone" — only a
        // session switch parks a thread, an explicit close discards it.
        panelMemory.delete(panelKey)
      }, [])

      // Follow the newest output only while the reader is already at the bottom:
      // scrolling up to read is not undone by the next streamed chunk.
      const stickRef = React.useRef(true)
      const onPanelScroll = () => {
        const node = scrollRef.current
        if (!node) return
        stickRef.current = node.scrollHeight - node.scrollTop - node.clientHeight < 48
      }

      React.useEffect(() => {
        threadRef.current = thread
        const node = scrollRef.current
        if (node && stickRef.current) node.scrollTop = node.scrollHeight
      }, [thread])

      const send = async () => {
        const question = draft.trim()
        if (question === '' || busy) return
        setError(null)
        setDraft('')
        const history = threadRef.current.map((row) => ({ role: row.role, text: row.text }))
        // Asking a new question means the reader wants to see the answer: follow again.
        stickRef.current = true
        setThread((current) => [...current, { role: 'user', text: question }, { role: 'assistant', text: '', reasoning: '' }])
        setBusy(true)
        const controller = new AbortController()
        abortRef.current = controller
        const patchLast = (patch) => {
          setThread((current) => {
            const next = current.slice()
            const last = next[next.length - 1]
            if (last && last.role === 'assistant') next[next.length - 1] = { ...last, ...patch(last) }
            return next
          })
        }
        const onDelta = (delta) => patchLast((last) => ({ text: last.text + delta }))
        const onReasoning = (delta) => patchLast((last) => ({ reasoning: `${last.reasoning ?? ''}${delta}` }))
        // A failed model attempt is retried server-side; the panel must drop what the
        // dead attempt had already printed instead of concatenating the retry onto it.
        const onReset = () => patchLast(() => ({ text: '', reasoning: '' }))
        // How far the panel's background now reaches in the main conversation.
        const onSync = (time) => {
          if (Number.isFinite(time) && time > 0) setSyncedAt(time)
        }
        try {
          // Prefer a throwaway Session (real tools, same cwd, deleted on close);
          // fall back to the lightweight one-shot call when it cannot be created.
          let usedScratch = false
          try {
            if (scratchRef.current === '') {
              scratchRef.current = await openScratch(sessionId)
              // The scratch Session belongs to this conversation's panel, so a later
              // switch back must reuse it instead of opening a second one.
              const seededAt = Date.now()
              setBranchAt(seededAt)
              rememberPanel(panelKey, { scratchId: scratchRef.current, branchAt: seededAt })
            }
            await askScratch({
              scratchId: scratchRef.current,
              sessionId,
              quote,
              quoteSource,
              question,
              signal: controller.signal,
              onDelta,
              onReasoning,
              onReset,
              onSync,
            })
            usedScratch = true
          } catch (scratchFailure) {
            if (scratchFailure?.name === 'AbortError') throw scratchFailure
            scratchRef.current = ''
          }
          if (!usedScratch) {
            await streamSideAsk({
              sessionId,
              quote,
              quoteSource,
              question,
              thread: history,
              signal: controller.signal,
              onDelta,
            })
          }
        } catch (failure) {
          // Whatever ended it, an assistant bubble that never got any text would sit
          // there saying "正在思考…" forever — drop it instead.
          const dropEmpty = () => {
            setThread((current) => {
              const next = current.slice()
              const last = next[next.length - 1]
              if (last && last.role === 'assistant' && last.text.trim() === '') next.pop()
              return next
            })
          }
          if (failure?.name === 'AbortError' || controller.signal.aborted) {
            dropEmpty()
          } else {
            setError(String(failure?.message ?? failure))
            dropEmpty()
          }
        } finally {
          if (abortRef.current === controller) abortRef.current = null
          setBusy(false)
        }
      }

      const onKeyDown = (event) => {
        if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent?.isComposing) {
          event.preventDefault()
          void send()
        }
      }

      return h(
        'div',
        { className: 'sm-panel' },
        h(
          'div',
          { className: 'sm-panelHead' },
          h(
            'div',
            { className: 'sm-panelHeadText' },
            h('div', { className: 'sm-panelTitleRow' },
              h('span', { className: 'sm-panelTitle' }, t('ask.title')),
              baseTitle ? h('span', { className: 'sm-panelBase', title: baseTitle }, formatTemplate(t('ask.base'), { title: baseTitle })) : null,
              branchAt
                ? h(
                    'span',
                    { className: 'sm-panelAt', title: t('ask.branchAtHint') },
                    formatTemplate(t('ask.branchAt'), { time: clockText(branchAt) }),
                    syncedAt > branchAt + 60_000 ? ` · ${formatTemplate(t('ask.syncedTo'), { time: clockText(syncedAt) })}` : '',
                  )
                : null,
            ),
            h('div', { className: 'sm-panelSub' }, t('ask.ephemeral')),
          ),
          h(
            'button',
            {
              type: 'button',
              className: 'sm-iconBtn',
              title: t('ask.clear'),
              onClick: () => {
                stop()
                setThread([])
                setError(null)
                setQuote('')
                setQuoteSource('')
                clearMarks('panel')
              },
            },
            icon('trash', 15),
          ),
        ),
        h(
          'div',
          { className: 'sm-panelScroll', ref: scrollRef, onScroll: onPanelScroll },
          thread.map((row, index) =>
            h(
              'div',
              { key: index, className: row.role === 'user' ? 'sm-bubbleRow sm-bubbleRowUser' : 'sm-bubbleRow' },
              row.role === 'user'
                ? h('div', { className: 'sm-bubble sm-bubbleUser' }, row.text)
                : h(
                    'div',
                    { className: 'sm-bubble sm-bubbleAnswer' },
                    row.reasoning && row.reasoning.trim() !== ''
                      ? h(
                          'details',
                          { className: 'sm-think', open: busy && row.text.trim() === '' ? true : undefined },
                          h('summary', null, t('ask.thinkingLabel')),
                          h('div', { className: 'sm-thinkBody' }, row.reasoning),
                        )
                      : null,
                    row.text.trim() === '' && row.reasoning && row.reasoning.trim() !== '' && busy
                      ? null
                      : row.text === ''
                        ? t('ask.thinking')
                        : h('div', { className: 'sm-markdown' }, renderMarkdown(row.text)),
                  ),
            ),
          ),
          error ? h('div', { className: 'sm-panelError' }, error) : null,
        ),
        h(
          'div',
          { className: 'sm-panelCompose' },
          quote !== ''
            ? h(
                'div',
                { className: 'sm-quoteRow' },
                h(
                  'div',
                  { className: 'sm-quoteChip', title: quoteSource === '' ? quote : `引自${quoteSource}\n${quote}` },
                  icon('quote', 12),
                  h('span', { className: 'sm-quoteChipLabel' }, quoteLabel(quote)),
                  h(
                    'button',
                    {
                      type: 'button',
                      className: 'sm-quoteChipClear',
                      title: t('ask.clearQuote'),
                      onClick: () => {
                        setQuote('')
                        setQuoteSource('')
                        clearMarks('panel')
                      },
                    },
                    icon('close', 10),
                  ),
                ),
              )
            : null,
          h(
            'div',
            { className: 'sm-composeRow' },
            h('textarea', {
              className: 'sm-panelInput',
              value: draft,
              rows: 1,
              placeholder: t('ask.placeholderShort'),
              onChange: (event) => setDraft(event.target.value),
              onKeyDown,
            }),
            busy
              ? h('button', { type: 'button', className: 'sm-stopBtn', title: t('ask.stop'), onClick: stop }, icon('stop', 14))
              : h(
                  'button',
                  {
                    type: 'button',
                    className: 'sm-sendBtn',
                    title: t('ask.send'),
                    'aria-label': t('ask.send'),
                    disabled: draft.trim() === '',
                    onClick: () => void send(),
                  },
                  icon('send', 16),
                ),
          ),
        ),
      )
    }

    // ------------------------------------------------------- delete menu entry

    function DeleteMenuItem(props) {
      const { sessionId, displayTitle, useWorkspaces, useMenuOpenState } = props
      const archived =
        typeof useWorkspaces === 'function'
          ? useWorkspaces((state) => Array.isArray(state?.archivedSessionIds) && state.archivedSessionIds.includes(sessionId))
          : false
      const openState = typeof useMenuOpenState === 'function' ? useMenuOpenState() : [false, () => {}]
      const setMenuOpen = openState[1]
      // The row menu offers the same entry everywhere: a live conversation is
      // archived on the way in, and the delete route takes it from there.
      return h(
        'button',
        {
          type: 'button',
          role: 'menuitem',
          className: 'sm-menuItem sm-menuItemDanger',
          onClick: () => {
            setMenuOpen(false)
            openDialog({ kind: 'delete', sessionId, title: displayTitle, archived, busy: false, error: null })
          },
        },
        icon('trash', 14),
        h('span', { className: 'sm-menuLabel' }, t('delete.menu')),
      )
    }

    // ------------------------------------------------------------------ dialogs

    function DialogShell({ children, onClose, width }) {
      React.useEffect(() => {
        const onKey = (event) => {
          if (event.key === 'Escape') onClose()
        }
        document.addEventListener('keydown', onKey)
        return () => document.removeEventListener('keydown', onKey)
      }, [onClose])
      return h(
        'div',
        { className: 'sm-mask', onMouseDown: (event) => { if (event.target === event.currentTarget) onClose() } },
        h('div', { className: 'sm-dialog', style: width ? { width } : undefined, role: 'dialog', 'aria-modal': true }, children),
      )
    }

    function VersionDialog({ dialog }) {
      const [busy, setBusy] = React.useState(false)
      const [error, setError] = React.useState(null)
      // Overwriting hides the original somewhere; whether it goes to Archived is
      // the user's call, and the answer sticks for next time.
      const [archiveOld, setArchiveOld] = React.useState(readArchivePreference)
      const changeArchive = (next) => {
        setArchiveOld(next)
        writeArchivePreference(next)
      }

      const run = async (overwrite) => {
        if (busy) return
        setBusy(true)
        setError(null)
        let archiveError = null
        let droppedError = false
        try {
          // Read the images back before forking: a failed read must not leave a
          // half-built branch behind, and dropping an image silently is worse.
          const { parts, unreadable } = await promptPartsOf(dialog.content, dialog.text, dialog.loadImage, dialog.sessionId)
          if (unreadable > 0) throw new Error(formatTemplate(t('edit.imageFailed'), { count: unreadable }))
          const childId = await ctx.sessions.fork({
            sessionId: dialog.sessionId,
            atSeq: dialog.boundary,
            // A branch keeps its own visible identity; an overwrite must read as the
            // same conversation, so it inherits the title unchanged.
            increaseTitle: !overwrite,
          })
          await ctx.sessions.using(childId, { source: 'controllerOperation' }, async (reference) => {
            await reference.ready
            const result = await reference.binding.session.prompt(parts, 'queue')
            if (result && result.ok === false) throw new Error(result.error?.message ?? 'prompt rejected')
            ctx.uiWorkspace.openSession(childId)
          })
          if (overwrite) {
            // Rewinding a conversation is a fork at that boundary in this host, so
            // the old one has to go somewhere: Archived hides it but keeps it
            // recoverable, and unchecked drops it for good (archive first, because
            // the delete route only touches archived sessions).
            try {
              await ctx.workspaces.archiveSession(dialog.sessionId)
            } catch (failure) {
              archiveError = String(failure?.message ?? failure)
            }
            if (archiveError === null && !archiveOld) {
              try {
                await postJson('/delete', { sessionId: dialog.sessionId })
                await ctx.sessions.refresh()
              } catch {
                droppedError = true
              }
            }
          }
          closeDialog()
          if (archiveError) ui.set((state) => ({ ...state, notice: formatTemplate(t('version.failed'), { message: archiveError }) }))
          else if (droppedError) ui.set((state) => ({ ...state, notice: t('version.notDeleted') }))
        } catch (failure) {
          setError(formatTemplate(t('version.failed'), { message: String(failure?.message ?? failure) }))
          setBusy(false)
        }
      }

      return h(
        DialogShell,
        { onClose: busy ? () => {} : closeDialog },
        h('div', { className: 'sm-dialogTitle' }, t('version.title')),
        h('div', { className: 'sm-dialogHint' }, t('version.hint')),
        h('div', { className: 'sm-choiceList' },
          h(
            'div',
            { className: 'sm-choice sm-choiceStack' },
            h(
              'button',
              { type: 'button', className: 'sm-choiceHit', disabled: busy, onClick: () => void run(true) },
              h('span', { className: 'sm-choiceTitle' }, t('version.overwrite')),
              h('span', { className: 'sm-choiceDesc' }, t('version.overwriteDesc')),
            ),
            h(
              'label',
              { className: 'sm-choiceOpt' },
              h('input', {
                type: 'checkbox',
                checked: archiveOld,
                disabled: busy,
                onChange: (event) => changeArchive(event.target.checked),
              }),
              h('span', null, t('version.archiveOld')),
            ),
          ),
          h(
            'button',
            { type: 'button', className: 'sm-choice', disabled: busy, onClick: () => void run(false) },
            h('span', { className: 'sm-choiceTitle' }, t('version.branch')),
            h('span', { className: 'sm-choiceDesc' }, t('version.branchDesc')),
          ),
        ),
        busy ? h('div', { className: 'sm-dialogHint' }, t('version.working')) : null,
        error ? h('div', { className: 'sm-dialogError' }, error) : null,
        h(
          'div',
          { className: 'sm-dialogActions' },
          h('button', { type: 'button', className: 'sm-ghostBtn', onClick: busy ? () => {} : closeDialog, disabled: busy }, t('edit.cancel')),
        ),
      )
    }

    function DeleteDialog({ dialog }) {
      const [busy, setBusy] = React.useState(false)
      const [error, setError] = React.useState(dialog.error || null)

      const run = async () => {
        if (busy) return
        setBusy(true)
        setError(null)
        // The Host only deletes archived Sessions, so a live one is archived on
        // the way in — and put back if the delete is refused, leaving the list as
        // it was instead of quietly hiding a conversation.
        const needsArchive = dialog.archived !== true
        let archivedHere = false
        try {
          if (needsArchive) {
            await ctx.workspaces.archiveSession(dialog.sessionId)
            archivedHere = true
          }
          await postJson('/delete', { sessionId: dialog.sessionId })
          closeDialog()
          try {
            await ctx.sessions.refresh()
          } catch {
            // the catalog refresh is best effort
          }
        } catch (failure) {
          if (archivedHere) {
            try {
              await ctx.workspaces.unarchiveSession(dialog.sessionId)
              await ctx.sessions.refresh()
            } catch {
              // leaving it archived is the safer failure
            }
          }
          setError(formatTemplate(t('delete.failed'), { message: String(failure?.message ?? failure) }))
          setBusy(false)
        }
      }

      return h(
        DialogShell,
        { onClose: busy ? () => {} : closeDialog, width: 460 },
        h('div', { className: 'sm-dialogTitle' }, t('delete.title')),
        h('div', { className: 'sm-dialogHint' }, t('delete.body')),
        dialog.archived === false ? h('div', { className: 'sm-dialogHint sm-dialogHintSmall' }, t('delete.archiveFirst')) : null,
        dialog.title ? h('div', { className: 'sm-dialogNote' }, formatTemplate(t('delete.note'), { title: dialog.title })) : null,
        h('div', { className: 'sm-dialogHint sm-dialogHintSmall' }, t('delete.liveHint')),
        busy ? h('div', { className: 'sm-dialogHint' }, t('delete.working')) : null,
        error ? h('div', { className: 'sm-dialogError' }, error) : null,
        h(
          'div',
          { className: 'sm-dialogActions' },
          h('button', { type: 'button', className: 'sm-ghostBtn', onClick: busy ? () => {} : closeDialog, disabled: busy }, t('delete.cancel')),
          h('button', { type: 'button', className: 'sm-dangerBtn', onClick: () => void run(), disabled: busy }, t('delete.confirm')),
        ),
      )
    }

    function NoticeDialog({ dialog }) {
      return h(
        DialogShell,
        { onClose: closeDialog, width: 380 },
        h('div', { className: 'sm-dialogHint' }, dialog.text),
        h(
          'div',
          { className: 'sm-dialogActions' },
          h('button', { type: 'button', className: 'sm-primaryBtn', onClick: closeDialog }, t('common.close')),
        ),
      )
    }

    function OverlayHost() {
      const state = React.useSyncExternalStore(ui.subscribe, ui.get, ui.get)
      const dialog = state.dialog
      let node = null
      if (dialog?.kind === 'version') node = h(VersionDialog, { key: 'version', dialog })
      else if (dialog?.kind === 'delete') node = h(DeleteDialog, { key: 'delete', dialog })
      else if (dialog?.kind === 'notice') node = h(NoticeDialog, { key: 'notice', dialog })

      React.useEffect(() => {
        if (!state.notice) return undefined
        const timer = setTimeout(() => ui.set((current) => ({ ...current, notice: null })), 4000)
        return () => clearTimeout(timer)
      }, [state.notice])

      return h(
        React.Fragment,
        null,
        h(SelectionBar),
        h(QuotedHighlights),
        node,
        state.notice ? h('div', { className: 'sm-toast' }, state.notice) : null,
      )
    }

    /**
     * Keeps the soft highlight on every quoted passage until its quote is gone.
     * The mark itself is the only marker: no badge, no numbering, no overlay.
     */
    function QuotedHighlights() {
      const state = React.useSyncExternalStore(marks.subscribe, marks.get, marks.get)

      React.useEffect(() => {
        try {
          const registry = globalThis.CSS?.highlights
          if (!registry) return
          const ranges = marks
            .get()
            .marks.map((item) => item.range)
            .filter((range) => range && range.startContainer?.isConnected)
          if (ranges.length === 0 || typeof Highlight !== 'function') registry.delete('sm-quoted')
          else registry.set('sm-quoted', new Highlight(...ranges))
        } catch {
          // the highlight is decorative
        }
      }, [state])

      return null
    }

    // ------------------------------------------------------------- dock entry

    /** Whether the resident composer currently owns focus (its caret is live). */
    function composerHasFocus() {
      const card = document.querySelector('[data-composer-card]')
      const active = document.activeElement
      return Boolean(card && active && card.contains(active))
    }

    /** Publishes the session's composer actions to the root-scope overlay. */
    function ComposerBridge(props) {
      const { sessionId, inputActions } = props
      const draft = typeof props.useInput === 'function' ? props.useInput((state) => state.draft) : ''
      const revision = typeof props.useInput === 'function' ? props.useInput((state) => state.draftRev) : 0
      const draftRef = React.useRef('')
      draftRef.current = typeof draft === 'string' ? draft : ''
      const revisionRef = React.useRef(0)
      revisionRef.current = typeof revision === 'number' ? revision : 0
      /**
       * Last caret the composer owned, as a draft offset plus the revision it was
       * read at. Selecting transcript text always takes the DOM selection away, so
       * without this the caret is gone exactly when a quote is asked for.
       */
      const caretRef = React.useRef({ at: null, rev: -1 })

      React.useEffect(() => {
        const onSelectionChange = () => {
          if (!composerHasFocus() || typeof inputActions?.captureInsertion !== 'function') return
          try {
            const span = inputActions.captureInsertion()
            if (span && Number.isFinite(span.start)) caretRef.current = { at: span.start, rev: span.draftRev }
          } catch {
            // a selection read is advisory only
          }
        }
        document.addEventListener('selectionchange', onSelectionChange)
        return () => document.removeEventListener('selectionchange', onSelectionChange)
      }, [inputActions])

      React.useEffect(() => {
        // A passage stays tinted only while the draft still carries its quote;
        // deleting the chip (or sending) drops the tint with it.
        const text = draftRef.current || ''
        dropMarks((item) => item.owner === 'draft' && item.payload !== '' && !text.includes(item.payload))
      }, [draft, revision])

      React.useEffect(() => {
        if (!sessionId) return undefined
        const api = {
          sessionId,
          getDraft: () => draftRef.current,
          setDraft: (text) => {
            if (typeof inputActions?.setDraft === 'function') inputActions.setDraft(text)
          },
          /**
           * Insert the quote as a real reference chip at the composer's caret, so
           * chips and typed text interleave.
           *
           * Offsets here are DETECT coordinates, where a chip counts as one
           * placeholder character — not the clipboard projection, where a chip
           * expands to its whole quoted text. `captureInsertion()` already answers
           * in detect coordinates and falls back to the end of the document, so it
           * is the only safe source for both the caret and the "append" position.
           */
          insertQuote: (text, source) => {
            try {
              const scope = ctx?.sessions?.scope?.(sessionId)
              const conversation = ctx?.get?.('conversation')
              const input = scope && conversation?.input?.for?.(scope)
              if (!scope || !input || typeof input.insertReference !== 'function') return false
              const capture = typeof inputActions?.captureInsertion === 'function' ? inputActions.captureInsertion() : null
              if (!capture || !Number.isFinite(capture.start)) return false
              const end = Number.isFinite(capture.end) ? capture.end : capture.start
              const rev = Number.isFinite(capture.draftRev) ? capture.draftRev : revisionRef.current
              const remembered = caretRef.current
              let at = end
              if (composerHasFocus()) at = capture.start
              else if (remembered.at !== null && remembered.rev === rev) at = Math.min(remembered.at, end)
              at = Math.max(0, Math.min(at, end))
              const id = `q-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
              const payload = quotePayload(text, source, sessionId)
              putQuote(id, payload)
              const label = quoteLabel(text)
              const inserted =
                input.insertReference(
                  {
                    source: QUOTE_SOURCE,
                    ref: id,
                    label,
                    appearance: 'session',
                    clipboardText: payload,
                  },
                  { start: at, end: at, draftRev: rev },
                ) === true
              // The insert moves the caret past the chip; forget the old offset so the
              // next quote appends after this one instead of reusing a stale position.
              if (inserted) caretRef.current = { at: null, rev: -1 }
              return inserted
            } catch {
              return false
            }
          },
          /**
           * Plain-text quote at the same caret, used when the chip path refuses
           * (for example with no retained Session generation).
           */
          insertQuoteText: (text, source) => {
            try {
              if (typeof inputActions?.insertText !== 'function' || typeof inputActions?.captureInsertion !== 'function') return false
              const capture = inputActions.captureInsertion()
              if (!capture || !Number.isFinite(capture.start)) return false
              const end = Number.isFinite(capture.end) ? capture.end : capture.start
              const remembered = caretRef.current
              let at = end
              if (composerHasFocus()) at = capture.start
              else if (remembered.at !== null && remembered.rev === capture.draftRev) at = Math.min(remembered.at, end)
              at = Math.max(0, Math.min(at, end))
              return inputActions.insertText(`${quotePayload(text, source, sessionId)}\n\n`, { start: at, end: at, draftRev: capture.draftRev }) === true
            } catch {
              return false
            }
          },
        }
        composers.bySession.set(sessionId, api)
        composers.active = sessionId
        return () => {
          if (composers.bySession.get(sessionId) === api) composers.bySession.delete(sessionId)
          if (composers.active === sessionId) composers.active = null
        }
      }, [sessionId, inputActions])

      return null
    }

    // ------------------------------------------------------------------- styles

    const CSS = `
.sm-userRow{display:flex;flex-direction:column;align-items:flex-end;gap:6px;min-width:0}
.sm-foot{display:flex;align-items:center;gap:8px;height:28px}
.sm-actions{display:flex;align-items:center;gap:8px;height:28px;opacity:0;transition:opacity 80ms}
.sm-userRow:hover .sm-actions,.sm-actions:focus-within{opacity:1}
.sm-actionBtn{display:inline-flex;align-items:center;gap:4px;height:24px;padding:0 7px;border:0;border-radius:var(--dsw-radius-sm,6px);background:transparent;color:var(--dsw-alias-label-tertiary,var(--dsw-alias-label-secondary));font:inherit;font-size:12px;line-height:1;cursor:pointer;transition:background .1s,color .1s}
.sm-actionBtn:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.05));color:var(--dsw-alias-label-primary)}
.sm-actionBtn svg{width:13px;height:13px}
.sm-time{color:var(--dsw-alias-label-tertiary,var(--dsw-alias-label-secondary));font-size:12px;line-height:1}

.sm-userRowEditing{align-items:stretch}
.sm-inlineEdit{display:flex;flex-direction:column;gap:8px;box-sizing:border-box;width:min(100%,760px);margin-left:auto;padding:12px 14px;border-radius:16px;border:1px solid var(--dsw-alias-border-l2,var(--dsw-alias-border-l1,rgba(0,0,0,.12)));background:var(--dsw-alias-bg-layer-2,var(--dsw-alias-bg-base));box-shadow:0 2px 10px rgba(0,0,0,.06)}
.sm-inlineInput{box-sizing:border-box;width:100%;min-height:46px;max-height:420px;padding:0;border:0;outline:none;resize:none;overflow-y:auto;background:transparent;color:var(--dsw-alias-label-primary);font:inherit;font-size:14px;line-height:1.65}
.sm-inlineVisual{display:flex;flex-wrap:wrap;gap:6px;min-width:0}
.sm-inlineVisual>div{align-items:flex-start}
/* The quotes this message carries, shown as chips while it is being edited. */
.sm-inlineQuotes{display:flex;flex-wrap:wrap;gap:4px;min-width:0;font-size:13px;line-height:1.65}
.sm-inlineError{font-size:12px;color:var(--dsw-alias-state-error-primary,#d33)}
.sm-inlineFoot{display:flex;align-items:center;justify-content:flex-end;gap:8px}
.sm-smallBtn{height:28px;padding:0 14px;font-size:12.5px}

.sm-selbar{position:fixed;z-index:70;display:flex;align-items:center;gap:2px;padding:4px;border-radius:12px;background:var(--dsw-alias-bg-overlay,var(--dsw-alias-bg-base));border:1px solid var(--dsw-alias-border-l1,transparent);box-shadow:0 8px 28px rgba(0,0,0,.16);font:inherit}
.sm-selbarBtn{display:inline-flex;align-items:center;gap:5px;height:28px;padding:0 10px;border:0;border-radius:8px;background:transparent;color:var(--dsw-alias-label-primary);font:inherit;font-size:12px;cursor:pointer;white-space:nowrap;transition:background .1s}
.sm-selbarBtn:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.05))}
.sm-selbarBtn svg{width:14px;height:14px}

.sm-mask{position:fixed;inset:0;z-index:90;display:grid;place-items:center;background:rgba(15,17,21,.34);backdrop-filter:blur(1px);padding:24px}
.sm-dialog{width:min(560px,94vw);max-height:88vh;overflow:auto;background:var(--dsw-alias-bg-overlay,var(--dsw-alias-bg-base));color:var(--dsw-alias-label-primary);border:1px solid var(--dsw-alias-border-l1,transparent);border-radius:16px;padding:20px 22px 18px;box-shadow:0 24px 60px rgba(0,0,0,.24);font-size:14px;line-height:1.6}
.sm-dialogTitle{font-size:16px;font-weight:600;margin-bottom:6px}
.sm-dialogHint{color:var(--dsw-alias-label-secondary);font-size:13px;margin-bottom:12px}
.sm-dialogHintSmall{font-size:12px;color:var(--dsw-alias-label-tertiary,var(--dsw-alias-label-secondary));margin:10px 0 0}
.sm-dialogNote{margin:2px 0 12px;padding:8px 10px;border-radius:8px;background:var(--dsw-alias-bg-layer-2,var(--dsw-alias-bg-layer-1,rgba(0,0,0,.04)));font-size:13px;color:var(--dsw-alias-label-secondary);word-break:break-all}
.sm-dialogInput{box-sizing:border-box;width:100%;resize:vertical;min-height:120px;padding:10px 12px;border-radius:10px;border:1px solid var(--dsw-alias-border-l2,var(--dsw-alias-border-l1,#d0d3d9));background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);font:inherit;font-size:13px;line-height:1.6}
.sm-dialogInput:focus{outline:2px solid var(--dsw-alias-brand-primary,#4d6bfe);outline-offset:1px}
.sm-dialogError{margin-top:10px;color:var(--dsw-alias-state-error-primary,#d33);font-size:13px}
.sm-dialogActions{display:flex;justify-content:flex-end;gap:8px;margin-top:16px}
.sm-choiceList{display:flex;flex-direction:column;gap:8px}
.sm-choice{display:flex;flex-direction:column;gap:3px;text-align:left;padding:12px 14px;border-radius:12px;border:1px solid var(--dsw-alias-border-l1,#dcdfe6);background:var(--dsw-alias-bg-base);color:inherit;font:inherit;cursor:pointer;transition:border-color .12s,background .12s}
.sm-choice:hover:not(:disabled){border-color:var(--dsw-alias-brand-primary,#4d6bfe);background:var(--dsw-alias-bg-layer-1,rgba(77,107,254,.04))}
.sm-choice:disabled{opacity:.55;cursor:default}
.sm-choiceStack{padding:0;gap:0;overflow:hidden}
.sm-choiceHit{display:flex;flex-direction:column;gap:3px;width:100%;text-align:left;padding:12px 14px;border:0;background:transparent;color:inherit;font:inherit;cursor:pointer}
.sm-choiceHit:hover:not(:disabled){background:var(--dsw-alias-bg-layer-1,rgba(77,107,254,.04))}
.sm-choiceHit:disabled{opacity:.55;cursor:default}
.sm-choiceOpt{display:flex;align-items:center;gap:7px;padding:9px 14px 11px;border-top:1px dashed var(--dsw-alias-border-l1,#dcdfe6);font-size:12.5px;color:var(--dsw-alias-label-secondary);cursor:pointer}
.sm-choiceOpt input{width:14px;height:14px;margin:0;accent-color:var(--dsw-alias-brand-primary,#4d6bfe);cursor:pointer}
.sm-choiceTitle{font-size:14px;font-weight:600}
.sm-choiceDesc{font-size:12.5px;color:var(--dsw-alias-label-secondary)}
.sm-ghostBtn,.sm-primaryBtn,.sm-dangerBtn{display:inline-flex;align-items:center;gap:6px;height:34px;padding:0 16px;border-radius:9px;font:inherit;font-size:13px;cursor:pointer;border:1px solid transparent;transition:opacity .12s,background .12s}
.sm-ghostBtn{background:transparent;border-color:var(--dsw-alias-border-l1,#d6d9df);color:var(--dsw-alias-label-primary)}
.sm-ghostBtn:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.05))}
.sm-primaryBtn{background:var(--dsw-alias-brand-primary,#4d6bfe);color:#fff}
.sm-primaryBtn:disabled{opacity:.45;cursor:default}
.sm-dangerBtn{background:var(--dsw-alias-state-error-primary,#d33);color:#fff}
.sm-toast{position:fixed;left:50%;bottom:28px;transform:translateX(-50%);z-index:95;padding:10px 16px;border-radius:10px;background:var(--dsw-alias-bg-overlay,var(--dsw-alias-bg-base));border:1px solid var(--dsw-alias-border-l1,transparent);box-shadow:0 10px 30px rgba(0,0,0,.18);font-size:13px;color:var(--dsw-alias-label-primary)}

::highlight(sm-quoted){background-color:rgba(59,91,219,.16);color:inherit}

.sm-panel{display:flex;flex-direction:column;height:100%;min-height:0;background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);font-size:13px}
.sm-panelHead{display:flex;align-items:flex-start;gap:8px;padding:12px 14px 10px;border-bottom:1px solid var(--dsw-alias-border-l1,transparent)}
.sm-panelHeadText{flex:1;min-width:0}
.sm-panelTitleRow{display:flex;align-items:center;gap:8px;min-width:0}
.sm-panelTitle{font-size:14px;font-weight:600;line-height:1.4;flex:none}
.sm-panelBase{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;padding:1px 8px;border-radius:999px;background:var(--dsw-alias-bg-layer-2,rgba(0,0,0,.05));color:var(--dsw-alias-label-secondary);font-size:11.5px;line-height:1.7}
.sm-panelAt{flex:none;padding:1px 8px;border-radius:999px;background:transparent;color:var(--dsw-alias-label-tertiary,var(--dsw-alias-label-secondary));font-size:11.5px;line-height:1.7;white-space:nowrap}
.sm-panelSub{font-size:11.5px;color:var(--dsw-alias-label-tertiary,var(--dsw-alias-label-secondary));margin-top:2px}
.sm-iconBtn{display:grid;place-items:center;width:26px;height:26px;border:0;border-radius:7px;background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer;flex:none}
.sm-iconBtn:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.05));color:var(--dsw-alias-label-primary)}
.sm-quoteRow{display:flex;min-width:0}
.sm-quoteChip{display:inline-flex;align-items:center;gap:4px;min-width:0;max-width:100%;padding:1px 3px 1px 6px;border-radius:var(--dsw-radius-sm,6px);background:var(--dsw-alias-state-business-tertiary,rgba(59,91,219,.12));color:var(--dsw-alias-state-business-primary,#3b5bdb);font-size:13px;line-height:1.65}
.sm-quoteChip>svg{flex:none;width:12px;height:12px;opacity:.85}
.sm-quoteChipLabel{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.sm-quoteChipClear{display:grid;place-items:center;flex:none;width:16px;height:16px;padding:0;border:0;border-radius:4px;background:transparent;color:inherit;cursor:pointer;opacity:.6}
.sm-quoteChipClear:hover{opacity:1;background:rgba(0,0,0,.08)}
.sm-quoteChipClear svg{width:10px;height:10px}
.sm-ownBubble{max-width:100%;padding:10px 16px;border-radius:var(--dsw-radius-xl,18px);background:var(--dsw-specific-bubble,var(--dsw-alias-bg-layer-2,rgba(0,0,0,.05)));color:var(--dsw-alias-label-primary);font-size:var(--dsh-content-font-size,14px);line-height:calc(22px + var(--dsh-content-font-delta,0px));white-space:pre-wrap;word-break:break-word}
.sm-ownText{white-space:pre-wrap}
.sm-sentQuote{display:inline-flex;align-items:center;gap:4px;max-width:240px;margin:0 2px;padding:0 6px;border-radius:var(--dsw-radius-sm,6px);background:var(--dsw-alias-state-business-tertiary,rgba(59,91,219,.12));color:var(--dsw-alias-state-business-primary,#3b5bdb);vertical-align:baseline;line-height:inherit;cursor:default}
.sm-sentQuote>svg{flex:none;width:12px;height:12px;opacity:.85}
.sm-sentQuoteText{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.sm-panelScroll{flex:1;min-height:0;overflow:auto;padding:14px 16px;display:flex;flex-direction:column;gap:14px}
.sm-bubbleRow{display:flex;justify-content:flex-start}
.sm-bubbleRowUser{justify-content:flex-end}
/* Matches the transcript's own user bubble: same colour, radius, padding and type. */
.sm-bubble{max-width:84%;font-size:var(--dsh-content-font-size,14px);line-height:calc(22px + var(--dsh-content-font-delta,0px));white-space:pre-wrap;word-break:break-word}
.sm-bubbleUser{padding:10px 16px;border-radius:var(--dsw-radius-xl,18px);background:var(--dsw-specific-bubble,var(--dsw-alias-bg-layer-2,#e8efff))}
.sm-bubbleAnswer{max-width:100%;padding:0;background:transparent;white-space:normal}
.sm-markdown{font-size:var(--dsh-content-font-size,14px);line-height:calc(22px + var(--dsh-content-font-delta,0px));color:var(--dsw-alias-label-primary)}
.sm-markdown p{margin:0 0 10px;white-space:pre-wrap}
.sm-markdown p:last-child{margin-bottom:0}
.sm-markdown h1,.sm-markdown h2,.sm-markdown h3,.sm-markdown h4{margin:14px 0 8px;line-height:1.35;font-weight:600}
.sm-markdown h1{font-size:19px}
.sm-markdown h2{font-size:17px}
.sm-markdown h3{font-size:15px}
.sm-markdown h4,.sm-markdown h5,.sm-markdown h6{font-size:14px}
.sm-markdown ul,.sm-markdown ol{margin:0 0 10px;padding-left:22px}
.sm-markdown li{margin:3px 0;white-space:pre-wrap}
.sm-markdown code{padding:1px 5px;border-radius:5px;background:var(--dsw-alias-bg-layer-2,rgba(0,0,0,.06));font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:12.5px}
.sm-codeBlock{margin:0 0 10px;padding:10px 12px;border-radius:10px;overflow:auto;background:var(--dsw-alias-bg-layer-2,rgba(0,0,0,.06));font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:12.5px;line-height:1.55;white-space:pre}
.sm-codeBlock code{padding:0;background:transparent;font-size:inherit}
.sm-markdown blockquote{margin:0 0 10px;padding:2px 0 2px 10px;border-left:3px solid var(--dsw-alias-border-l2,#d0d3d9);color:var(--dsw-alias-label-secondary);white-space:pre-wrap}
.sm-markdown hr{margin:14px 0;border:0;border-top:1px solid var(--dsw-alias-border-l1,#e3e5e9)}
.sm-mdTable{width:100%;margin:0 0 10px;border-collapse:collapse;font-size:12.5px}
.sm-mdTable th,.sm-mdTable td{padding:5px 8px;border:1px solid var(--dsw-alias-border-l1,#e3e5e9);text-align:left;vertical-align:top}
.sm-mdTable th{background:var(--dsw-alias-bg-layer-2,rgba(0,0,0,.04));font-weight:600}
.sm-think{margin:0 0 8px;font-size:12.5px;color:var(--dsw-alias-label-tertiary,var(--dsw-alias-label-secondary))}
.sm-think summary{cursor:pointer;user-select:none;opacity:.85}
.sm-thinkBody{margin-top:4px;padding-left:8px;border-left:2px solid var(--dsw-alias-border-l1,#e3e5e9);white-space:pre-wrap;line-height:1.6;max-height:220px;overflow:auto}
.sm-panelError{color:var(--dsw-alias-state-error-primary,#d33);font-size:12.5px;line-height:1.6}
.sm-panelCompose{display:flex;flex-direction:column;gap:8px;padding:0 12px 12px;border-top:0}
.sm-composeRow{display:flex;align-items:flex-end;gap:8px;padding:10px 10px 10px 14px;border-radius:28px;background:var(--dsw-alias-bg-base,#fff);box-shadow:0 0 0 .5px rgba(0,0,0,.1),0 4px 16px rgba(0,0,0,.03),0 0 24px rgba(0,0,0,.03)}
.sm-panelInput{flex:1;min-width:0;box-sizing:border-box;resize:none;padding:4px 0;border:0;background:transparent;color:var(--dsw-alias-label-primary);font:inherit;font-size:14px;line-height:24px}
.sm-panelInput:focus{outline:none}
.sm-panelInput::placeholder{color:var(--dsw-alias-label-tertiary,var(--dsw-alias-label-secondary))}
.sm-sendBtn{display:grid;place-items:center;flex:none;width:34px;height:34px;padding:0;border:0;border-radius:999px;background:var(--dsw-alias-state-business-primary,#4176e6);color:#fff;cursor:pointer;transition:background .12s}
.sm-sendBtn:hover:not(:disabled){background:#7aaaff}
.sm-sendBtn:disabled{opacity:.45;cursor:default}
.sm-sendBtn svg{width:16px;height:16px}
/* While generating, the send button becomes the same blue circle with a white
   square the main composer shows; hovering lightens it to #7aaaff — the exact
   colour the composer's own stop button uses on hover. */
.sm-stopBtn{display:grid;place-items:center;flex:none;width:34px;height:34px;padding:0;border:0;border-radius:999px;background:var(--dsw-alias-state-business-primary,#4176e6);color:#fff;cursor:pointer;transition:background .12s}
.sm-stopBtn:hover{background:#7aaaff}
.sm-stopBtn svg{width:15px;height:15px}

.sm-menuItem{display:flex;align-items:center;gap:8px;width:100%;height:32px;padding:0 10px;border:0;border-radius:8px;background:transparent;color:var(--dsw-alias-label-primary);font:inherit;font-size:13px;text-align:left;cursor:pointer}
.sm-menuItem:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.05))}
.sm-menuItemDanger{color:var(--dsw-alias-state-error-primary,#d33)}
.sm-menuItem svg{flex:none;width:14px;height:14px}
.sm-menuLabel{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
`

    // ------------------------------------------------------------------- plugin

    return {
      inject: ['slots', 'locale', 'sessions', 'workspaces', 'uiWorkspace', 'sidebarRight', 'sidebarRightTabs'],
      apply(context) {
        ctx = context
        t = context.locale.bind(NS)
        context.effect(() => context.locale.register(NS, { zh, en }), 'session-manager-plus: dictionaries')

        context.effect(() => {
          const tag = document.createElement('style')
          tag.dataset.plugin = 'dsh-session-manager-plus'
          tag.textContent = CSS
          document.head.appendChild(tag)
          return () => tag.remove()
        }, 'session-manager-plus: stylesheet')

        /**
         * Register the codec that lets a quote chip serialize back into the
         * prompt. The trigger roster is keyed by name and never lists an empty
         * candidate set, so this source contributes no menu items.
         */
        context.effect(() => {
          const triggers = context.get('inputTriggers')
          if (!triggers || typeof triggers.registerSource !== 'function') return () => {}
          return triggers.registerSource({
            trigger: '@',
            name: QUOTE_SOURCE,
            order: 900,
            showGroupTitle: false,
            candidates: async () => [],
            codec: { serialize: async (ref) => quoteTextOf(ref) },
          })
        }, 'session-manager-plus: quote codec')

        // user-message edit / quote
        context.slots.inject('conversation.chat.node', () =>
          context.slots.register({ name: 'conversation.chat.node', key: 'user', locale: NS, priority: -100 }, UserNodeView),
        )

        // composer bridge + selection toolbar + dialogs
        context.slots.inject('conversation.composer.dock', () =>
          context.slots.register({ name: 'conversation.composer.dock', id: 'session-manager-composer-bridge', order: 800 }, ComposerBridge),
        )
        context.slots.inject('shell.overlay', () =>
          context.slots.register({ name: 'shell.overlay', id: 'session-manager-overlay', order: 60, locale: NS }, OverlayHost),
        )

        // archived Session: permanent delete
        context.slots.inject('sidebar.workspaces.session.menu.item', () =>
          context.slots.register({ name: 'sidebar.workspaces.session.menu.item', id: 'session-manager-delete', order: 900, locale: NS }, DeleteMenuItem),
        )

        // right sidebar tab type: a page that also advertises itself on the guide
        // page, so the column's "+" menu lists 追问 beside 文件 / Git / 终端.
        context.effect(
          () =>
            context.sidebarRightTabs.register({
              id: TAB_ID,
              kind: TAB_KIND,
              title: () => t('ask.title'),
              keepMounted: true,
              guide: [
                {
                  id: 'ask',
                  order: 45,
                  title: () => t('ask.title'),
                  description: () => t('ask.subtitle'),
                  icon: SideAskGuideIcon,
                },
              ],
            }),
          'session-manager-plus: side-ask tab type',
        )
        context.slots.inject('sidebar.right.pane.tab', () =>
          context.slots.register({ name: 'sidebar.right.pane.tab', key: TAB_ID, locale: NS }, SideAskBody),
        )
        context.slots.inject('sidebar.right.pane.tab.title', () =>
          context.slots.register({ name: 'sidebar.right.pane.tab.title', key: TAB_ID, locale: NS }, () => h('span', null, t('ask.title'))),
        )
      },
    }
  },
})
