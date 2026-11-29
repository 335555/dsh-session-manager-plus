# 会话管理增强 · dsh-session-manager-plus

> 把「问错了只能重开」「想追问又怕污染主线」「删不掉的测试会话」这三件事，一次解决。

DeepSeek Harness（DSH）Web 界面的插件。装上之后，会话里多出四个能力：**就地改历史提问**、**划选即引用 / 引用追问**、**用完即删的旁路追问面板**、**彻底删除会话**。

![临时追问面板](docs/images/3-temp-ask-panel.png)

---

## 装

```bash
dsh plugin --profile web add github:335555/dsh-session-manager-plus
```

然后重开 `dsh web`（客户端代码要重新加载）。

卸载：

```bash
dsh plugin --profile web remove session-manager-plus
```

---

## 四个能力

### 1. 就地编辑历史提问

悬停任意一条自己发过的消息，右侧出现 **复制 / 编辑 / 引用**：

![消息悬停操作](docs/images/5-inline-edit-actions.png)

点「编辑」**就在原位改**（不弹大窗口），改完点「发送」：

![就地编辑](docs/images/6-inline-editor.png)

发送时问你一句，选**覆盖**还是**分支**：

| 选 | 结果 |
|---|---|
| **覆盖** | 原会话继续，旧版本按你的设置归档（可在弹窗里勾掉） |
| **分支** | 从这条提问 fork 一个新会话，原会话保持不动 |

图片、文件这些附件会一起带过去，不用重新上传。

### 2. 划选 → 引用 / 引用追问

选中对话里的任意文字，浮动条上出现两个按钮：

![划选操作](docs/images/1-selection-actions.png)

- **引用**：把这段原文做成胶囊放进输入框——按**光标位置**插入，能和已经打了一半的字混排；
- **引用追问**：直接把这段原文带进右侧追问面板（见下一条）。

胶囊就是你输入框里的一个整体，后面可以继续写字：

![输入框里的引用胶囊](docs/images/2-composer-chip.png)

发送之后，消息里仍然保持这个胶囊，而模型收到的是结构化的引用块：

```
<chat_selection agent_id="session-…" turn="42" role="回答">
被引用的原文
</chat_selection>
```

### 3. 临时追问：一个用完即删的旁路会话

点「引用追问」，右侧栏开一个**临时会话**：

- 它**带着主对话的上下文**——而且是**压缩摘要 + 压缩点之后的原文**，跟主对话模型看到的完全一致；
- 回答**实时流式**输出，思考过程折在「思考」块里，正文按 Markdown 渲染（标题/列表/表格/代码块）；
- 你觉得它答得不错，可以把结论复制回主对话；**关掉标签页，这段对话连同它背后的会话一起销毁**，主对话里不留任何记录。

它很轻：只挂一个 `read`（能读文件），其余工具定义一个都不加载，所以第一句回答通常 **1 秒级**，成本也低。

面板头部会标出它属于哪个对话、以及**快照时间**：

![面板头部](docs/images/3-temp-ask-panel.png)

> 想平行问几件事？不同会话各自保留自己的追问面板：切走再切回来，线程还在；关掉才算丢弃。

### 4. 彻底删除会话

会话菜单的「…」里多一项红色 **彻底删除**：

![会话菜单](docs/images/4-delete-menu.png)

它会先把会话归档、再删掉日志目录和索引缓存——不是"从列表里藏起来"。删除过程中任何一步失败会自动回滚，不会留下半个会话。

> 只对**已归档**的会话生效：没归档的会先提示你归档（避免手滑删掉正在用的会话）。

---

## 和主界面长得一样

用户气泡、输入框、圆形发送/停止键、Markdown 排版、思考折叠块，全部照主对话的取值抄：

| 元素 | 取值 |
|---|---|
| 用户气泡 | `--dsw-specific-bubble` / `--dsw-radius-xl` / `10px 16px` |
| 正文 | `--dsh-content-font-size` / `calc(22px + --dsh-content-font-delta)` |
| 输入区 | 白底、28px 圆角、同一圈阴影、34px 圆形按钮 |
| 悬浮色 | `#7aaaff`（与主输入框停止键一致） |

用起来不像"另一个东西"。

---

## 一点实现说明

<details>
<summary><b>为什么临时追问不用「fork 历史」而用文本转录？</b></summary>

fork 整段事件会把主对话里的工具调用一起带过去，面板里的模型就会接着干主对话的活、甚至重放那些工具调用，API 直接报 `tool result has no matching call`。

所以改成把转录放进第一条消息。转录来源是 **`session.surface.nodes`（模型可见序列）**，不是全量日志：主对话被压缩过的部分，面板拿到的就是那条压缩摘要，而不是压缩前的原文。

代价：这是**打开面板那一刻**的快照，之后主对话继续聊的内容不会同步。
</details>

<details>
<summary><b>为什么面板只挂一个 read 工具？</b></summary>

`ctx.agents.create()` 建出来的 agent 只拿得到**全局**工具（memory / 待办 / 技能 / MCP…），预设里的文件工具根本不会挂上来。所以插件的做法是：把那些用不上的全局工具全部隐藏，再给它注册一个自己的 `read`。

顺带的好处是：没有几十个 MCP 工具的定义，请求更小、回答更快。
</details>

<details>
<summary><b>会话数据存在哪？</b></summary>

插件不新建数据库，全部读写 DSH 自己的东西：

- 会话日志 `$DSH_HOME/sessions/<workspace>/<session-id>/`
- 引文原文 `localStorage`（`dsh.session-manager.quotes.v1`，最多 80 条）
- 临时会话账本 `$DSH_HOME/session-manager-scratch.json`（启动时清理上次残留）
</details>

---

## 已知限制

- 临时追问的上下文是**打开面板那一刻**的快照；
- 面板里的会话只挂 `read`，没有写文件、执行命令等能力（故意的）；
- 「彻底删除」只对已归档会话生效；
- 如果被删的会话正开在某个标签页里，需要重启 `dsh` 才彻底消失；
- 在 **DSH 0.2.1-rc.2 + Web profile** 上开发和验证，更早/更新的版本可能要对齐内部 API。

---

## 开发

```
.
├── index.js          # Host 半边：HTTP 路由（删除、临时会话、文件转发）
├── client.js         # 浏览器半边：气泡、编辑器、面板、菜单、对话框
├── cordis.patch.yml  # 把插件挂进 profile
├── icon.svg
├── locale/{zh,en}.json
└── docs/images/      # README 截图
```

Host 半边在 `webServer` 上开同源路由；浏览器半边通过 `window.__ModuleLoader__` 加载，往 `conversation.chat.node`、`conversation.composer.dock`、`shell.overlay`、`sidebar.workspaces.session.menu.item`、`sidebar.right.pane.tab` 这些插槽里挂组件。

本地调试：把仓库链接进 profile（`dsh plugin --profile web add link:D:/path/to/repo`），改客户端代码后 `Ctrl+R`，改 Host 代码后重新挂载插件或重启 `dsh web`。

---

## English

A DeepSeek Harness (Web GUI) plugin that makes a session editable and disposable:

- **Edit a past prompt in place** — overwrite the session or fork a branch from that turn.
- **Select text → Quote / Ask aside** — quotes become chips in the composer, sent messages keep them, and the model receives a structured `<chat_selection>` block.
- **Temp-ask panel** — a throwaway side conversation that carries the main conversation's *compacted* context (summary + post-compaction turns), streams live, renders Markdown, reads files via a single `read` tool, and is destroyed when you close the tab.
- **Permanent delete** — archives a session, then removes its log and cache, with rollback on failure.

Requires DSH 0.2.1-rc.2 (Web profile). MIT licensed.

---

## 许可

MIT
