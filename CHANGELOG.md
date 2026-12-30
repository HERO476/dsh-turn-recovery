# Changelog

本文件记录 dsh-turn-recovery 的所有重要变更，格式参考 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/)，
版本号遵循 [语义化版本](https://semver.org/lang/zh-CN/)。

> **改名说明（0.2.0）**：本插件原名 `dsh-empty-turn-guard`，因与另外两个同名项目（`FYTXY/dsh-empty-turn-guard`、
> `@nlflora/dsh-empty-turn-guard`）冲突，自 0.2.0 起更名为 `dsh-turn-recovery`。0.1.x 及更早的条目保留旧名原文，
> 其提到的 `plugin:empty-turn-guard`、`empty-turn-guard.log` 等标识在 0.2.0 起分别改为 `plugin:turn-recovery`、`turn-recovery.log`。

## [0.4.1] - 2026-12-27

**宿主 0.4.0-rc.1（桌面端与 npm `next` 网页端）复核后的门槛修复版**。0.4.0 只在 0.3.0-rc.5 上验证过；桌面端 2026-12-27 重启进入 0.4.0-rc.1 后，`dsh-app-boot` 用 `engines.dsh` 判定兼容，`<0.4.0-0` 不覆盖 `0.4.0-rc.1`，整个 bundle 被跳过（stderr 一行 `skipping profile bundle "dsh-turn-recovery"`，日志里没有任何激活记录）。

### 修复

- **`engines.dsh` 上界 `<0.4.0-0` → `<0.5.0-0`**：逐项核对 0.4.0-rc.1 宿主源码并实跑，插件依赖的契约仍兼容，放宽门槛使桌面端与 `next` 网页端重新加载本插件。
- `package.json` 版本升到 0.4.1；README 门槛说明同步。

### 实测（宿主 0.4.0-rc.1，2026-12-27）

- 静态契约：`dsh-system-prompt` 的 `section()` 仍是数组注册、`complete:true` 只替换 sections、`required:true` context 在 `suppressRuntimeContext` 下保留；`dsh-app-boot` 用 `semver.satisfies(runtime, range, {includePrerelease:true})` 判定 `engines.dsh`，不满足且无 `compatibility.json` 精确版本豁免即跳过。`dsh-agent-loop` 的 `agent.send(message,'next-turn',true)` / `inbox.nextTurn` / `agent/inbox/claimed {message, turn}` / `agent/inbox/discarded {message}` 仍在；`TurnEndReasonMap` 仍为 7 种（含 `forked`），`MessageSourceMap` 新增来源都不在前台白名单（按后台处理）。
- 隔离 `DSH_HOME` + 0.4.0-rc.1 CLI（web profile 指到本插件）：
  - 未放宽前：`dsh: skipping profile bundle "dsh-turn-recovery": … requirements {"engines.dsh":">=0.2.1-rc.1 <0.4.0-0"} … Exact-version exemption: not active.`
  - 放宽后：`--dump-config` 出现 `# == dsh-turn-recovery` / `- id: turn-recovery`；headless 真跑（本机假 OpenAI SSE，首个响应仅 U+200B）：`plugin activated version=0.4.0 …`（探针副本）、`prompt section verify (agent scope): ok (source=layers)`、`turn/end turn=1 kind=completed empty=true` → `nudge SCHEDULED`（一次性进程稍后退出，`nudge LOST: agent disposed before delivery`，与历史结论一致；delivered/claimed 仍需长驻会话）。
- **0.4.0-rc.1 web 真 UI（2026-12-27 17:19，隔离 `DSH_HOME`，`dsh --profile web --host 127.0.0.1 --port 19040 --no-open` + 假 OpenAI SSE + Playwright chromium channel，插件 0.4.1）**：标准 / 聊天 / 极简三种预设各发一条消息触发空回合（首个响应仅 U+200B）。三路均：`turn/end … empty=true` → `nudge SCHEDULED` → `nudge DELIVERED via send(next-turn,wakeup)` → `guard message claimed turn=2 matched=true`，UI 显示补写后的可见正文；标准模式请求 `guardInSys=true`，聊天/极简（`complete:true` 预设）请求 `guardInSys=false, guardAnywhere=true`（收尾指令经 required runtime-context 送达）且日志记 `recovered via required runtime-context (complete:true section(s): deployment:persona-prefix; …)`。插件日志无 `CONTRACT DRIFT` / `SUSPICIOUS` / `FAILED`。
- 对照：npm `latest` 0.3.0-rc.5 的 `dsh --profile web --dump-config` 正常挂载本插件（无 skip）；`next` 0.4.0-rc.1 与桌面端同样的跳过问题，由本版修复。
- **桌面端**：0.4.1 写入后，桌面 host 进程（pid 19944）已于 17:33:35（09:33:35Z）重新加载插件：日志 `plugin activated: pid=19944 version=0.4.1 enabled=true instruction=true dryRun=false profile=? fp=d62ff2a4`、`prompt section registered: order=960 chars=222`、`guard armed (instruction=registered, uptime=4ms)`、`prompt section verify: ok (source=layers, name=turn-recovery)`；当前桌面会话的 system prompt 里已出现「回合收尾：必须留下看得见的正文」段。

### 测试

- `node test/guard.test.mjs` → **150 / 150 通过**（2026-12-27，node 24.22.3）；新增 1 例：`engines.dsh` 上界必须覆盖 `0.4.0-rc.1`。
- `node scripts/check-metadata.mjs` 通过（上界格式 x.y.z-0；双副本 7 文件一致）。

## [0.4.0] - 2026-12-24

**rc.5 复核后的补位修复版**：0.3.7 只能把聊天/极简预设吞掉收尾指令这件事**如实报出来**（`CONTRACT DRIFT (agent scope)`），但指令仍进不了模型。本版利用 rc.5 宿主「complete 只替换 sections、不丢 contexts」的语义，在检测到 scoped complete:true 后按该 agent 的 ctx 注册 **required runtime-context 补位**，让收尾指令真正到达模型。单测 144 → **149 例**。

### 修复

- **聊天/极简模式收尾指令真正补位**：`dsh-system-prompt` 的 `assemble()` 在 complete section 生效时只改 `presentation.sections`，`contexts` 原样保留；且 `PromptContext.required === true` 的条目在 `suppressRuntimeContext()`（预设 `includeRuntimeContext:false`）下仍会进入 `refreshContext`。插件现在在 agent-scope 自检发现 scoped `complete:true` 时：
  1. 通过 `agent.ctx.systemPrompt.context({ name:'turn-recovery', order:960, text:<收尾指令>, interpolate:false, required:true })` 注册补位；
  2. 用真实 `assemble({ session, scope: agent, agent })` 的 **contexts** 确认本段在列（不是只看注册成功）；
  3. 确认后记 `prompt section verify (agent scope): recovered via required runtime-context (complete:true section(s): …; closing instruction delivered as session context, name=turn-recovery)`；装配不确认或注册失败则仍记 DRIFT / `instruction runtime-context fallback FAILED`，不谎报；
  4. 每个 agent 只注册一次，`agent/disposed` 时释放；标准/ptc/cordis 预设（无 complete）不注册、不重复注入。
- **子代理会话也补位（自检前移到 sessionScope 之前）**：收尾指令是进程级段落，子代理 prompt 同样会被 scoped complete 吞掉；`sessionScope` 只该决定「要不要补写」，不该决定「收尾指令要不要进这个 agent 的 prompt」。现在 `turn/start` 的 agent-scope 自检/补位发生在 `sessionInScope()` 过滤之前。
- **新增配置 `injectInstructionInCompletePresets`（默认 true）**：设为 false 可退回 0.3.7 的「只告警、不补位」行为。配置类型表同步加入该键。

### 测试

- `node test/guard.test.mjs` → **149 / 149 通过**（2026-12-24，node 24.22.3）。新增 5 例：scoped complete → 注册 `required:true, interpolate:false` 补位并由 contexts 确认 recovered；补位未出现在 contexts → 仍报 DRIFT；agent.ctx 注册抛错 → 记 FAILED 并退回 DRIFT；`injectInstructionInCompletePresets:false` → 不注册补位；子代理会话被 `sessionScope` 过滤时补位仍执行。
- rc.5 隔离 web 真机（真实 `dsh-desktop-host/lib/cli.js --profile web` + 假 OpenAI SSE + Playwright 真 UI）：
  - 聊天模式 chat：日志 `recovered via required runtime-context … deployment:persona-prefix`；发给模型的请求 `hasGuardInstruction=true`（此前 rc.5/0.3.7 为 false）；补写链完整（`SCHEDULED → DELIVERED → claimed turn=2`，UI 2 轮 2 步）。
  - 标准模式：仍 `verify (agent scope): ok (source=layers)`，不注册补位，无重复注入；补写链完整。

## [0.3.7] - 2026-12-21

**宿主 0.3.0-rc.4（桌面端与独立 web）复核后的缺陷修复版**。0.3.6 只处理了「全局层有 complete:true 段落」的自检盲区；rc.4 实测确认聊天/极简预设的 `@deepseek-ai/dsh-persona { complete: true }` 挂在 **agent scope**，全局 layers 看不到它，于是收尾指令实际不进模型 prompt、自检却仍报 `prompt section verify: ok (source=layers)`。单测 139 → **144 例**。

### 修复

- **scoped complete:true 让收尾指令静默丢失且自检误报 ok（桌面端与网页端共用预设）**：`verifyPromptSectionVisible()` 原先只读 `layers.merge(undefined, ...)`（全局层）找 `complete === true`。rc.4 的 `presets/chat.patch.yml`、`presets/minimal.patch.yml` 用 `@deepseek-ai/dsh-persona` 且 `complete: true`，该 section 注册在按 agent 划分的 scoped layer（宿主 `assembleContextFor` 约定 `scope: agent`）。全局层里 `turn-recovery` 仍有正文且无全局 complete → 判 ok、从不回落 assemble；`assemble({})` 不带 scope 也看不到 scoped complete。实测（隔离 DSH_HOME + rc.4 web host + 假 OpenAI SSE + Playwright 真 UI）：聊天模式下发给模型的 system prompt 只有 persona 前缀、没有收尾指令，而日志仍是 `verify: ok (source=layers)`。现在：
  1. 启动 400ms 后的全局检查保留（快速发现全局缺段/全局 complete）；
  2. 每个 agent 的首个 `turn/start`（模型调用前）按其真实 scope 检查一次：`layers.merge(agent, ...)` 合并 global + 该 agent 的 scoped layer；发现 complete 或形状读不懂时回落 `assemble({ session: agent.session, scope: agent, agent })` 由真实装配结果定夺；
  3. 结论写 `prompt section verify (agent scope): ok …` / `CONTRACT DRIFT (agent scope): prompt section "turn-recovery" is absent … (agent-scoped complete:true section(s): …)`；同一 agent 只验一次，每个进程每类结论只记一次（`WeakSet` + 有界 Set，避免每个新会话刷日志）；assemble 失败但 layers 已看到 scoped complete 时直接报缺席，不再吞成 skipped；
  4. 行为不变：聊天/极简模式下补写链本身仍工作（补写是 user 消息），修复的是自检诚实性与告警。
- **0.3.6 更正**：其「layers 里有 complete:true 不再报 ok」只对全局层成立；scoped complete 由本条覆盖。

### 测试

- `node test/guard.test.mjs` → **144 / 144 通过**（2026-12-21，node 24.22.3）。
- 新增 5 例（0.3.7）：agent scope complete:true → 首个 turn/start 报 `(agent scope)` 缺席且 assemble 入参为 `{session, scope: agent, agent}`、同 agent 不重复验证；标准预设 scoped 无 complete → `(agent scope): ok (source=layers)` 且不调 assemble；同进程先标准 agent 后聊天 agent → 后者仍报 DRIFT；agent scope 同名空壳覆盖全局 turn-recovery → 报缺席；layers 不可读 → 回落 `assemble({session,scope:agent,agent})` 并报 ok。
- 真机复核（rc.4 web，隔离 DSH_HOME）：标准模式 `verify (agent scope): ok (source=layers)`；聊天模式 `CONTRACT DRIFT (agent scope) … deployment:persona-prefix`，且补写链仍走通（`SCHEDULED → DELIVERED → claimed turn=2 → 可见正文`）。桌面端当前运行进程未重启，下次启动加载 0.3.7；桌面默认 `ptc` 预设无 complete:true。

## [0.3.6] - 2026-12-16

**宿主 0.3.0-rc.3 复核后的缺陷修复版**。桌面端（Electron 内置宿主 0.3.0-rc.3）与独立
`dsh web`（同一宿主版本；隔离 `DSH_HOME` + 出厂 web 模板 + 本地假 OpenAI 兼容服务）复核：
核心补写链在 rc.3 上仍可用（网页端实跑 `turn=1` 仅 U+200B → `nudge SCHEDULED` →
`nudge DELIVERED via send(next-turn,wakeup)` → `guard message claimed matched=true` →
`turn=2` 可见正文）；本版修掉复核中确认的问题。单测 130 → **139 例**。

### 修复

- **认领日志的 `turn=` 记成了触发轮次**：`user/message` 的载荷是消息本体（没有顶层
  `turn`），0.3.1 回落到 `lastNudgeTurn`，那是**上一个空回合**。rc.3 实跑中日志写
  `guard message claimed turn=1`，而会话事件显示补写消息实际在 `turn=2` 被认领并开出
  可见回复。现在订阅宿主 `agent/inbox/claimed { message, turn }`（rc.3 在
  `inbox.claim()` 里先于 `session.append('user/message')` 发出），按补写消息 id 取真实
  认领轮次；没有该通知时退回当前回合 `s.turn`，最后才退回 `lastNudgeTurn`。只影响日志
  对账，不影响 `awaitingGuardTurn` 与补写行为。订阅失败按 `degraded contract` 记一行。
- **段落自检的两处盲区**：
  1. rc.3 的 `assemble()` 只要看到生效的 `complete:true` 段落，就把
     `presentation.sections` 整个换成 `[completeSection]`。旧版在 layers 快速路径看到
     `turn-recovery` 仍在册就直接写 `prompt section verify: ok (source=layers)`，从不调用
     `assemble()`，收尾指令其实已被吞掉。现在先扫描 layers 中每个名字的生效定义
     （同层同名注册数组的最后一条），发现 `complete:true` 就放弃 layers 结论、回落
     `assemble()` 由真实装配结果定夺，并记下原因 `a complete prompt section is active
     (it supersedes other sections)`。
  2. 旧版 `sectionVisibleIn` 遍历数组、任意一条有正文就判可见；rc.3 实际是后注册覆盖
     前者。现在只认最后一条生效登记（前有后空不再误报 ok，前空后有不再误报缺席）。
     回落 `assemble()` 时排除 `retire:true` 的退场通知，并按 trim 后的正文判非空。
- **普通消息的丢弃事件被逐条写成噪声**：rc.3 桌面端/网页端在编辑、替换或清理排队消息
  时，对 `source.kind='user'` 的普通消息也发 `agent/inbox/discarded`。旧版每次都写
  `inbox discarded: message … is not an in-flight nudge -> ignored`。现在只对
  `source.kind='plugin:turn-recovery'` 但未登记在途的残留留一行
  （`inbox discarded: turn-recovery-kind message … is not tracked as in-flight -> ignored`），
  普通消息的丢弃事件完全静默；真正的在途补写被丢弃仍记 `nudge DISCARDED by host`。
- **`scripts/check-metadata.mjs` 的一致性校验会自己跟自己比**：在已加载副本目录
  （`~/.dsh/plugins/dsh-turn-recovery`）里运行时，`root` 与默认 `installed` 是同一路径，
  旧版仍逐文件哈希比对并必然报「一致」。现在先按 realpath（Windows 大小写不敏感）判断
  两边是否同一目录：普通运行明确打印「跳过，不能自己跟自己比」；若处于 `prepublishOnly`
  发布门禁则直接失败，避免从安装目录误发布。只有两份不同目录时才做真实哈希比对。
- **两份副本漂移**：工作副本 `D:\Users\34332\AI\dsh-turn-recovery` 此前停在 0.3.4，
  已加载副本是 0.3.5。本版两处统一到 0.3.6，从工作副本运行 `npm run check` 会真正与
  已加载副本比对 7 个文件。

### 测试

- `node test/guard.test.mjs` → **139 / 139 通过**（2026-12-16，node 24.22.3）。
- 新增 0.3.6 回归：认领通知给出真实轮次（含 `user/message` 早于 `turn/start` 的场景）、
  无认领通知时退回当前回合、layers 遇 `complete:true` 必须回落并报缺席、`complete:true`
  但装配结果仍含本段时报 `ok (source=assemble)`、同层同名多次注册取最后一条的两个方向、
  `retire:true` 与纯空白回落不计为生效、普通消息丢弃静默而同来源残留仍留痕。
- `node scripts/check-metadata.mjs`：在安装副本目录运行明确打印「跳过（当前目录就是
  已加载副本本身…）」；在同步后的工作副本运行通过真实哈希比对。

## [0.3.5] - 2026-12-13

**宿主 0.3.0-rc.1 适配版**。桌面端（Electron，宿主 `0.3.0-rc.1`）与 `dsh web`
（同一宿主代码，`npm i @deepseek-ai/dsh@0.3.0-rc.1` 起的临时 profile）各实跑一次，
复现并修掉 3 个问题。单测 126 → **130 例**。

> 版本坐标：npm `@deepseek-ai/dsh` 的 `latest` 仍是 `0.2.2-rc.5`，桌面端装的是
> `next`（`0.3.0-rc.1`）。也就是说 0.3.x 宿主只从桌面端进来，正是 0.3.4 交付说明里
> "0.3.x 宿主不存在"这句假设失效的地方。

### 修复

- **段落自检误报 CONTRACT DRIFT（每次启动一条，真机上桌面端与 web 各一次）**：
  宿主 0.3.0-rc.1 把 `systemPrompt.layers` 里段落的**值形状**从
  `Map<name, {name, order, text}>` 改成 `Map<name, Array<{definition}>>`
  （`section()` 现在把注册 push 进数组，装配时后注册的覆盖前者）。
  插件仍读 `hit.text`，对数组恒为 `undefined` → 自检判「段落缺席」→
  日志写「收尾指令到不了模型」，**而段落其实在 prompt 里**（实测：那段时间的
  会话 system prompt 里就有这段原文）。现在按注册壳/裸定义两种形状取值，
  函数形态的段落与读不懂的形状一律回落到 `assemble()` 定夺，不再冒充结论。
- **"全局层查不到"被当成"缺席"**：`layers.merge(undefined, …)` 只覆盖全局层，
  段落挂在某个 scope 上时旧写法会直接判缺席 —— 与上一条同类。
  现在查不到就回落到 `assemble()`（它按 session 作用域装配），并把回落原因
  写进日志（`section not in the global layer` / `layers registration shape
  unrecognized` / `layers read threw (…)`），不再一律写 `layers unavailable`。
- **`forked` 收尾被当成未知词表**：宿主 0.3.0 的 `TurnEndReasonMap` 新增
  `forked`，`KNOWN_TURN_KINDS` 没跟上，于是 fork 一次会话就打一条
  `CONTRACT DRIFT: unknown turn/end reason.kind="forked"`。行为本来没错
  （forked 不在 `nudgeKinds`，照样不补写），但假漂移会把真漂移淹掉。

### 修正

- **profile 归因必须自证**：`profile=` 只读 `DSH_PROFILE*` 环境变量，而环境变量
  会被子进程继承 —— 从桌面端宿主里起的 `dsh web` 会读到**父进程**的值。实测：
  `DSH_HOME` 指向临时目录、profile 名叫 `etg` 的 web 宿主，日志写的是
  `profile=desktop`。现在要求 `$DSH_HOME/profiles/<name>` 真实存在，否则标
  `(?)` 并单独写一行 note；归因错了比空着更糟（会去翻错 profile 的配置）。

### 测试

- rig 新增 `__layers`：0.3.4 及更早的单测**从未走过 layers 分支**
  （rig 没有 `layers`，永远回落 assemble），所以宿主换值形状这件事在
  126 例全绿里完全隐形。新增 4 例：0.3.x 注册数组形状、0.2.x 裸定义形状、
  全局层查不到时回落 assemble、`forked` 不报漂移。
- `node test/guard.test.mjs` → **130 / 130 通过**（2026-12-13，node 24.22.3）。

### 实机验证（宿主 0.3.0-rc.1）

- 桌面端（Electron 0.3.0-rc.1，pid 38976）：修复前每次启动
  `CONTRACT DRIFT: prompt section "turn-recovery" is absent …`（当天 7 次）。
- `dsh web`（`@deepseek-ai/dsh@0.3.0-rc.1`，临时 profile + 本插件 link）：
  修复前同样一句；修复后 `prompt section verify: ok (source=layers, name=turn-recovery)`。
- 补写链路（headless profile + 本机假 OpenAI 兼容服务，首个响应只给 U+200B）：
  `turn/end … empty=true` → `nudge SCHEDULED` → `inbox dedupe available`
  → `nudge DELIVERED via send(next-turn,wakeup)` → `awaiting claim`。
  一次性进程随即退出，`turn=2 kind=aborted`（CLI 收尾取消），故 `claimed`
  仍为 0 —— 认领路径只能靠长驻会话证，历史证据见 0.3.4 的 13 次真机认领。

### 已知未验证

- 认领（`user/message` 对上补写 id）在 0.3.0-rc.1 上未直接观测到；
  依赖 `source.kind` 与 `data.id`，宿主这两处本次核对未变。
- `profiles/web` 已于 2026-12-13 装上本插件（`pnpm add link:…` +
  `dsh.profile.bundles` 增项，原 `package.json` 备份为
  `package.json.bak-before-turn-recovery-20261213`）；复刻该 profile 在
  0.3.0-rc.1 上实跑通过：`version=0.3.5`、`prompt section verify: ok (source=layers)`。

## [0.3.4] - 2026-12-11

**阈值合理性防护版**。起因是一次真实的 7 天静默事故（我自己造成的），它暴露了
插件对"荒谬配置"毫无防线。单测 122 → **126 例**。

### 修复（可观测性，本轮唯一的实质缺陷）
- **`minVisibleChars` 只校验"是不是数字"，不校验"合不合理"**：
  该键的语义是「可见字符少于 N 就算空回合」，而它决定要不要插一条补写、
  再唤醒一轮模型。0.3.3 及更早接受 0–100000 的任何值且不作声。
  实测事故：2026-12-04 为取证临时设成 **9999**，忘记恢复，一直生效 **7 天** ——
  **16 个真实回合**（`visibleChars` 687–1715）被判成空、**13 次虚假补写**、
  用户在界面上看到 13 条「请把上一回合的结论补出来」，而上一回合回答得好好的。
  现在 `minVisibleChars > 100`（`MIN_VISIBLE_CHARS_SANE_MAX`）会打一条
  `config issue`，明确说明后果与建议值。**行为不变**（阈值仍按用户写的生效），
  只把沉默变成告警。
- **新增运行期空回合率自检**：配置期告警只能拦住"写了个大数"，拦不住
  "写了个不大但依然过分的数"、也拦不住宿主改了 `assistant/message` 形状之类的
  外部原因。现在进程内满 5 个回合且过半判空时打一次
  `SUSPICIOUS: N of M completed turns judged empty (>=50%) -> minVisibleChars=…`，
  点明这会让每个空回合多烧一轮模型。

### 验证状态升级：投递链从「未验证」变为「已证」
0.3.3 期间（12-07 → 12-10）实测拿到 **13 次完整的
`scheduled → delivered → claimed`**，全部来自真实会话：

```
[f309a95f-0e9] turn=62  [e5dd2d19-ed3] turn=36/38  [a8bc40a5-986] turn=6
[f309a95f-0e9] turn=65  [3c3a5849-dd6] turn=1/3/5/7/10/13/16/19
```

关键特征：`delay=900ms`（生产值）、`turn=<数字>`（不再是历史上的 `?`）、
零 `LATE` 认领。对比 2026-11-19 那次唯一成功（`turn=?`、单次），本轮把样本从
1 提到 13 并修好了关联键。配套脚本 `scripts/capture-nudge-chain.mjs` 可按
session tag 自动聚合三段、并把测试产物（`delay=5ms`、纯数字 id）与真实流量分开。

### 观察到的正确行为（记录在案，不是缺陷）
同一事故期间 `stop chaining=13`：阈值 9999 下补写回合自己的 `visibleChars`
只有 160–410（模型按"用 1~3 句话补"作答），仍被判空 —— 插件识别出
「上一回合已是补写回合且仍空」并停止连环。**这道闸阻止了无限循环**，
在极端配置下救了场。

### 测试
`node test/guard.test.mjs` → **126 / 126 通过**。新增 4 例：
`minVisibleChars: 9999` 配置期告警、阈值 100/101 的边界、
空回合率过半的运行期告警、正常回合不误报。

### 已知未验证（承接 0.3.3）
- headless profile 零运行证据；`profile=?` 无法区分 desktop/headless
- 宿主 0.3.x / 0.4.x 不存在（npm 最新即 0.2.2-rc.5）
- 0.3.3 三项加固（轮转让位 / 硬链接复检 / `layers` 回落 note）真机零触发，
  需非默认场景才会走到

## [0.3.3] - 2026-12-04

**三方评审（架构 / 安全 / 验收）在 0.3.2 上的残余项收口版**。这一轮没有复现出的
功能缺陷，改动全部集中在"把低危残余堵掉 + 把证据分级写清"。单测 119 → **122 例**。

### 加固
- **轮转不再删别人的 `.1` 备份**：`rotateIfNeeded()` 以前无条件 `unlink` 旧备份。
  一旦本插件曾误认领一个外部（当时为空的）日志，那一步会删掉对方已有的备份 ——
  不可逆。现在先判归属：不是我们的就改名成 `.1.<ts>` 让位，内容原样保留。
- **硬链接也纳入复检**：0.3.2 的 60s 复检只判 `isSymbolicLink()`。NTFS 硬链接的
  `lstat` 仍报"普通文件"，但 `nlink > 1` 能识别；现在两者都回落默认路径并留痕。
- **`layers` 回落可观测**：自检从 `layers` 回落到 `assemble()` 时打
  `note: layers unavailable -> verifying prompt section via assemble() (this runs
  third-party assemble hooks)`。0.3.2 只在成功时记 `source=assemble`，
  一旦某个 hook 抛错就只剩 `verify failed`，分不清"回落"与"真缺席"。
- **测试硬保护**：rig 在 `DSH_HOME` 指向真实 `~/.dsh` 时直接抛错，拒绝运行。
  0.3.1 时代的生产日志污染（1,442 行）就是回落路径造成的，这条把它焊死。

### 文档
- README 新增「验证状态」三档：**真机已证 / 代码正确但真机未触发 / 尚未验证**，
  把「投递链」和「`completed` 空回合的真实处理」明确标为未证，不再混在"已修复"里。

### 测试
`node test/guard.test.mjs` → **122 / 122 通过**。新增 3 例：
轮转时外部 `.1` 改名让位且内容不变（构造 5 MiB+ 主文件）、
`layers` 缺失时回落 assemble 并留 note、rig 拒绝在真实 `~/.dsh` 上运行。

### 已知未验证（承接 0.3.2，未改善）
- **投递链 `scheduled → delivered → claimed` 真机仍零成功**（0.3.2 era 43 次激活、
  62 个回合、0 空回合、0 投递）
- `completed` 空回合的真实处理路径没有被真机走过（9 天内一次都没出现）
- headless profile 零运行证据；`profile=?` 使 desktop/headless 仍不可区分
- 0.3.x / 0.4.x 宿主不存在（npm 最新即 0.2.2-rc.5）

## [0.3.2] - 2026-11-25

**0.3.1 的缺陷修复版（含一处数据破坏回归）**。三方评审（架构 / 安全 / 验收）在
DSH 0.2.2-rc.5 上复核 0.3.1 的真机行为，结论：判定层与 A 段落正常，但 0.3.1
新引入的三处改动有真缺陷。单测 112 → **119 例**。

### 修复（数据安全，阻断级）
- **`stateFileOwned()` 的所有权判据污染了 budget 侧（回归，可复现数据破坏）**：
  0.3.1 为追溯老 guard-ids.log 加的「首行形如 `{"sid","id","at"}` 即认领」判据，
  被加在了 **budget 与 guard 共用**的函数里。于是一个 2.2 MB、首行恰好是
  `{sid,id,at}` 的外部采集日志会被 `compactBudget` 整份重写：
  **2,228,670 B → 458,048 B、26,000 条记录归零、还写了 OWN_MARK 并在外部目录里
  建了 guard-ids.log**。同一个 fixture 在 0.3.0 上是安全的（字节不变 + `NOT owned`），
  属纯回归。现在判据按角色分开：`stateFileOwned(file, isDefault, kind)`，
  budget 侧只认 OWN_MARK，guard 侧才接受记录形状。
- **相对路径绕过 `allowExternalState:false`**：`withinHome()` 对非绝对路径直接
  返回 true，于是 `logFile: "rel/x.log"` 既不报错也不被拦，文件写进**宿主进程
  cwd**（桌面端可能是安装目录）。现在相对路径按 DSH_HOME 解析（`resolveStatePath`），
  既受 strict 模式约束，也不再逃到 cwd。
- **`looksLikeOurLog()` 判据过宽**：0.3.1 只要求首 20 字节是 `[YYYY-`，任何
  `[ISO] msg` 风格的外部日志都会被认领并持续追加。现在要求首行同时命中本插件的
  短语词表（`OUR_LOG_HEAD`）。
- **日志路径 TOCTOU**：归属校验只在首次写入前跑一次；现在 `maybeRotate()` 每
  `LOG_ROTATE_CHECK_MS` 复查一次 `lstat`，发现路径变成符号链接就回落默认。

### 修复（契约与可观测性）
- **`injectInstruction:false` 每次启动误报 CONTRACT DRIFT（回归）**：
  该配置下根本没注册段落，0.3.1 仍会在 400ms 后打「段落缺席」，正好毁掉这条
  日志的信噪比。自检入口现在先判 `cfg.injectInstruction`。
- **`guard NOT armed (fail-closed: host contract missing …)` 结构性不可达**：
  `session/event` 订阅失败的 catch 里紧跟 `return`，`apply()` 提前结束，
  末尾的 `tryArm()` 永不执行 —— 行为 fail-closed 没错，但那行承诺不可达。
  现在只记录、不早退。
- **fail-closed 分级**：`agent` 生命周期 / `agent/inbox/discarded` 属清理/撤销通道
  （agents 表另有 `backfillAgents()`，`deliver()` 另有存活闸），缺失只该降级。
  现在它们进 `degradedIssues`，arm 时记 `guard armed (…, degraded=…)`，
  不再把降级误升级成「补写 + 收尾指令一起停摆」。
- **自检不再触发第三方 hook**：0.3.1 用 `assemble({})` 做自检，而本机
  `dsh-purge-community` 改写了 `prompt.assemble`（每次调用写日志 + 读磁盘）、
  `dsh-memory` 每次 assemble 跑一次 `graph.timeline` 召回；且 waterfall 抛错时
  只落 `verify failed`，真缺席时反而拿不到 CONTRACT DRIFT（假阴性）。
  现在优先用 `systemPrompt.layers.merge(undefined, l => l.sections).get(name)`
  读（不跑 waterfall），读不到才回落 `assemble()`，并标注 `source=layers|assemble`。
- **自检成功也留一行**：`prompt section verify: ok (source=…)` / `: skipped (…)`。
  0.3.1 只在失败时写日志，于是「没报错」既可能是通过、也可能是没跑。
- **`profile=` 在桌面端恒为 `-`**：Electron 主进程不导出 `DSH_PROFILE*`
  （实测 11/11 次激活；该变量只出现在工具子进程里）。现在写 `profile=?` 并补一行
  `note: profile marker unavailable …`，不再让人误读成"已归因"。env 值截断 32 字符。
- **激活行加代码指纹** `fp=<sha1 前 8 位>`：`version=` 取自 package.json，改代码
  忘了升版时「日志版本=代码版本」不成立（0.3.1 的污染段正是 version=0.3.0 却含
  0.3.1 独有日志）。
- **`nudgeSkipTools` 按名匹配的漂移信号**：跑满 `STATS_EVERY_TURNS`（50）回合仍
  从未见到名单里的任何工具名，报一次 `CONTRACT DRIFT: nudgeSkipTools [...] never
  observed`（宿主改名后这条白名单会静默失效）。

### 测试
- **rig 强制接管 `DSH_HOME`**：0.3.1 时代有一次跑批因 logFile 被拒而回落到
  **真实** `$DSH_HOME/logs/turn-recovery.log`，把 1,442 行测试日志写进生产日志
  （`claimed` 计数里 9 条是测试）。现在 rig 默认把 `DSH_HOME` 指到自己的临时目录，
  少数验证回落行为的用例显式传 `__keepDshHome: true`。
- `node test/guard.test.mjs` → **119 / 119 通过**。新增/改写 8 例：
  S1 外部 2.2 MB 采集日志逐字节不变（首行刻意做成 `{sid,id,at}`）、
  `injectInstruction:false` 不误报、相对路径落 home 不写 cwd、
  自检成功留正向行、ISO 头外部日志不被认领、指纹与 `profile=?`、
  清理通道降级仍可补写、判定通道失败时 NOT armed 行真的出现。

### 已知未验证（如实记录）
- **真机 `completed` 空回合样本仍为 0**：0.3.1 era（2026-11-20T13:49Z 起，102 行 /
  11 次激活）里 `SCHEDULED=DELIVERED=claimed=0`，`turn/end` 只有 `aborted=1` +
  `error=4`。所以「判定 → 投递 → 认领」的真机证据仍只有 2026-11-19 那 1 例（0.2.7）。
- `layers.merge` 的可用性按代码推断（宿主 `dsh-system-prompt` 的
  `section()` 落在 global layer）；真机上若读不到会自动回落 `assemble()` 并记
  `source=assemble`，不会静默。
- 0.3.x / 0.4.x 宿主不存在（npm 最新即 0.2.2-rc.5），跨主线仍是推断。
- `nudgeSkipTools` 的 50 回合漂移信号未在真机触发过（需要 50 个回合）。

## [0.3.1] - 2026-11-20

**三方评审（架构 / 安全 / 验收）缺陷修复版**。在 DSH **0.2.2-rc.5**（本地补丁版）上复核
0.3.0，结论是「判定层稳、投递层真机证据为零、且有一条发布说明与实际行为相反」。
本版把评审列出的 P0/P1 逐条修掉，单测 100 → **112 例**。

### 修复（阻断级）
- **`concludesTurn` 通道在 rc.5 上不可达（发布说明与实际相反）**：
  宿主全部 4 处 `append("tool/result")`（`dsh-tools/lib/pipeline.js`、
  `lib/types/batch.js`、`dsh-agent-loop` 的恢复重放、`dsh-compaction-tool-result-pruner`）
  写入的载荷都是 `{turn, step, message, error?, meta?}` —— `concludesTurn` 只活在内部的
  `ToolExecutionResult` 上，**不进 session 事件**。于是 0.3.0 宣称修好的
  「工具收尾不补写」在真机上恒不生效，而典型触发（用户取消计划评审）恰恰是
  「用户刚收回回合，插件 900ms 后又唤醒模型」。
  现在 `nudgeSkipTools` 默认 = `['exit_plan_mode']`，改用事件里**确实存在**的
  `tool/call.name`；`nudgeSkipConcludedTurns` 保留窄读取，但注释与 README 已改为
  「rc.5 不触发，等宿主把它带回事件里才自动生效」，不再当主防线。
- **`guard-ids.log` 缺所有权校验**：`compactGuardIds()` 与 `recordGuardId()` 都没有
  `stateFileOwned` 判定（budget 侧有），复现时一个 1.49 MB 的外部文件被整份重写成
  195 B（30,000 条记录丢失 + 写 `.bak`）。现在两侧同构校验，不属于自己就只走内存去重。
- **`sessionScope:'all'` 绕过后台生产者拒绝**：`sessionInScope()` 里
  `if (cfg.sessionScope === 'all') return true;` 在 `backgroundSession()` 判断之前，
  于是「照着 README 想让子代理也受保护」等于把 0.3.0 刚加的闸门整段短路
  （探针：同一条 `mnemon-review-*` 会话，`scope='all'` → sent=1，默认 `'root'` → sent=0）。
  命名空间拒绝现在提到 scope 开关之前，`sessionScope` 只管「子代理要不要纳入」。

### 修复（误判与可观测性）
- **`assistant/message.content` 非数组时把有正文的回合判成空**（假阳性补写）：
  `inspectMessage()` 现在把字符串按一段 text 计，其他非数组形状回报 `malformed`
  并打一行 `SUSPICIOUS`。
- **认领日志的 `turn=` 恒为 `?`**：宿主 `append("user/message", message)` 的载荷是
  **消息本体**，没有顶层 `turn`。改用插件自己记下的 `lastNudgeTurn`
  （生产日志实证：`guard message claimed turn=? matched=true [debe6bf6]`）。
- **收尾指令被 `complete:true` 段落静默吞掉**：arm 之后延迟一拍只读
  `systemPrompt.assemble()`，装配结果里没有本段就打
  `CONTRACT DRIFT: prompt section "turn-recovery" is absent…`。
  可用 `verifyPromptSection:false` 关掉。
- **默认指令的进程级生效从不提示**：新增一行启动 `note:`（不进 `configIssues` 计数，
  避免把真正的配置错误淹没）。
- **`guard-ids.log` 的首行标记不追溯**：0.2.x 创建的老文件首行是 `{"sid","id","at"}`，
  没有 `OWN_MARK`，只认标记会把「自己的老文件」判成外来文件。现在补一条形状判据。

### 加固
- **宿主契约缺失时 fail-closed**：`agent` 生命周期 / `agent/inbox/discarded` /
  `session/event` 任一订阅失败都记入 `contractIssues`，arm 时**不 arm** 并写
  `guard NOT armed (fail-closed: host contract missing -> …)`。
  旧版只写一行日志然后照常 arm —— 插件看起来在跑，实际上「用户点停止撤不掉补写」。
- **自定义 `logFile` 的追加侧补归属校验**：此前只有轮转侧有 `looksLikeOurLog`，
  追加侧会把本插件记录持续写进别人的 `.log`。现在首次写入前判定，不属于自己就
  回落默认路径。
- **路径穿越拒绝**：`logFile` / `budgetFile` 含 `..` 段直接回落默认并记 config issue
  （判定用原始字符串，不做 normalize —— normalize 正好会抹掉要拦的东西）。
  绝对路径仍是显式意图，`allowExternalState:false` 才强制钉在 `DSH_HOME` 内。
- **兜底日志带 pid**：`$TMP/turn-recovery-<pid>.log`，避免 POSIX 共享 /tmp 下被预置
  同名符号链接把日志行引到别处。
- **日志加 `profile=` 归因**：desktop 与 headless 都挂本插件、又写同一份日志，
  仅凭 pid 无法判断某行来自哪个环境。
- **段落 disposer 双重注册**：宿主 `section()` 返回的 disposer 内部已是
  `layers.effect(this.ctx, …)`，插件侧不再用 `ctx.effect` 包第二层。
- **发布门加一致性检查**：`check-metadata.mjs` 比对源码与已加载副本
  （`DSH_PLUGIN_INSTALL_DIR` 或 `~/.dsh/plugins/<name>`）的 7 个文件 SHA-256。

### 测试
`node test/guard.test.mjs` → **112 / 112 通过**。新增 12 例覆盖本版每条修复：
`sessionScope:'all'` 不得越权、外部 guard-ids.log 逐字节不变、
默认白名单与 `[]` 关闭、认领 turn 号可解析、字符串 content 不误判、
`complete:true` 的 CONTRACT DRIFT（正反两例）、订阅失败不 arm、路径穿越回落、
外部 logFile 不追加、启动 note 行。

### 已知未验证（如实记录）
- 真机 E2E「scheduled → delivered → claimed」在 0.3.x 仍**零成功证据**：
  生产日志里 `claimed` 全历史仅 1 次（`turn=?`，已由本版修好关联键）。
  0.3.0 上台后 6 次激活、4 次 `stats` 全为 `scheduled=0`（期间没有命中目标的空回合），
  所以「投递链可用」这句话目前只有 n=1 的样本支撑，发布说明不得声称已验证。
- 0.3.x / 0.4.x 宿主不存在（npm 最新即 0.2.2-rc.5），`engines.dsh` 上界仍是
  `<0.4.0-0`（推断风险，已由 fail-closed 契约断言兜底）。
- rc.3 / rc.4 未实装；三版 API 等价是「5–7 个宿主管包逐字节相同」的等价推断。
- `nudgeSources` / `allowedOrigins` 读的是生产者自报的 `source.kind`，宿主侧无认证，
  **不是安全边界**（见 README「已知限制」）。

## [0.3.0] - 2026-11-19

**评审缺陷修复版**。三专家评审（架构 / 安全 / 验收）在 DSH **0.2.2-rc.5** 上复核 0.2.7，
并用 live `app.asar` 解出的 `dsh-desktop-runtime` 版本与宿主源码逐条核对契约。
结论：判定层已在真机成立（首次观测到 `guard message claimed … matched=true`），
但**投递路径会把补写送进正在销毁的会话**，另有两条配置组合会越权/毁数据。
本版把评审列出的问题逐条修掉，测试 91 → 100 例。

### 修复（阻断级）

- **`agent/disposed` 提前 flush 把补写投进正在销毁的 agent（Blocker）**：
  0.2.7 在 dispose 时调 `runNudge`，而 `deliver()` 仍能从注册表里找到这个 agent，
  `send()` 不抛 → 记 `DELIVERED`、`delivered+1`、扣一小时预算、写 `guard-ids.log`，
  下两行才 `in-flight cleared`。消息永久留在该会话 `inbox.next-turn`，
  跨宿主重启都无人认领。生产实证：`2026-11-19T03:17:23.202Z DELIVERED` →
  `.204Z FLUSH on agent dispose -> delivered` → `.204Z in-flight cleared (agent disposed)`，
  两条消息（`590fce02…` / `c10a9137…`）至今仍在会话队列里，`claimed` 恒为 0。
  现在：dispose 时**先摘注册表**、再清状态，待发补写改记
  `nudge LOST: agent disposed before delivery` 并计入 `stats.lost`；
  `deliver()` 另加存活闸（`disposedSessions` + `agent.disposed`），任何路径都不会再投给死会话。
- **`foregroundKinds` 顺带授予了补写许可（Blocker，授权）**：
  `allowedOrigins` 曾把 `foregroundKinds` 并进去，而这个配置的语义只是
  「谁的消息能取消待发补写」。于是一个只想让社交桥取消补写的 profile，
  会让桥接会话变成可补写 —— 模型输出经桥发给真人第三方，
  正是 0.2.5 注释里写明「必须默认关掉」的未授权外部副作用。
  现在放行集合只由 `DEFAULT_NUDGE_SOURCES ∪ nudgeSources` 构成。
- **`budgetFile` / `logFile` 指向外部文件时会破坏对方数据（Blocker）**：
  压缩判据是「能解析出 ≥1 行像预算记录的内容就算自己的」——
  一个 1.1 MB 的外部 `audit.log`（NDJSON，恰好有一行 `{"id":…,"at":…}`）
  被整份重写成 40 B，外部记录全丢，同目录还被创建 `guard-ids.log`。
  现在：写入侧先落首行标记 `{"plugin":"turn-recovery","v":1}`；自定义路径若指向
  「已存在且没有该标记」的文件，则**不写、不压缩、不备份**，只记一次
  `state file NOT owned by turn-recovery`，预算退化为内存态。
  `guard-ids.log` 也不再跟着外来目录落盘。
- **日志轮转在 rename 失败时 `truncate(0)`（潜在，Windows 占用场景）**：
  那一刀会在「文件其实不是我们的」时把别人日志清零且不可恢复。
  现在只记 `log rotate skipped (rename failed, will retry next check)`；
  文件头判据也从「首字节 `[`」收紧为 `[YYYY-MM-DDT`。

### 修复（误判与语义）

- **工具 `concludeTurn` 的回合被判空并补写**：`dsh-plan-mode` 在用户**取消**计划评审时
  调 `exec.concludeTurn()`，回合以 `completed` 结束但最后一条助手消息只有 tool-call。
  现在订阅 `tool/call` / `tool/result`：命中 `concludesTurn` 即不补写
  （`nudgeSkipConcludedTurns`，默认开），另可用 `nudgeSkipTools` 指定工具名。
- **后台生产者会话被当人类回合补写**：`dsh-mnemon` 用 `source:{kind:'user'}` 写入
  一次性评审会话，宿主约定「非人类生产者必须自带 source」被它绕开。
  新增 `backgroundSessionPatterns`（默认 `mnemon-run-` / `mnemon-review-` / `mnemon-idle-`），
  命中即不补写；`[]` 可显式关闭。
- **`interrupted` 不在 `KNOWN_TURN_KINDS`**：宿主 `TurnEndReasonMap` 有它
  （crash-orphaned turn），旧版每次都误报 CONTRACT DRIFT。现加入已知集合，
  仍默认不在 `nudgeKinds` 里（不补写）。
- **日志 tag 8 位无法区分 `mnemon-run-v1` 与 `mnemon-review-v1`**（前 8 位都是
  `mnemon-r`，评审时两位专家因此各指认不同会话却都能对上）。改为 12 位。

### 变更

- 跨进程 nudge 锁从全局单锁改为**按会话派生**（`nudge-<hash>.lock`），
  不同会话不再互相阻塞；锁目录固定为插件 state 目录。
- `guardIdHistory` 增加 500 会话上限；新增 `nudgeMessageId → sessionId` 反向索引，
  使得 `stateById` 被 LRU 淘汰后「用户点停止」仍能定位在途补写。
- 收尾指令是**进程级** system prompt（宿主 root layer），`sessionScope: 'root'`
  不会让它避开子代理 —— 这不再是隐含行为：`instructionText` 非空时加载期记一条 config issue。
- `budgetFile` 首行标记与压缩前 `.bak` 备份让状态文件可自证归属。
- README 的 `engines` 上界说明与 `package.json` 统一为 `<0.4.0-0`，
  并注明 0.3.x 未实测；`"nudgeKinds" is empty` 的提示语改为与默认值一致。

### 测试

`node test/guard.test.mjs` → **100 / 100 通过**。新增 9 例覆盖上列修复：
`foregroundKinds` 不再授权、后台命名空间拒绝（含 `[]` 关闭）、
工具 concludeTurn 与 `nudgeSkipTools`、外来 `budgetFile` 逐字节不变、
日志 tag 12 位、`interrupted` 不报 drift、dispose 后不投递（两条路径）。

## [0.2.7] - 2026-11-18

**补写链闭环版**。三专家评审（架构 / 安全 / 验收）在 DSH **0.2.2-rc.3** 上复核 0.2.6：
判定层确实修对了（人类消息 + runtime-context 快照的回合恢复补写），但**端到端仍是 0 成功**
——生产日志 `scheduled=5 / delivered=2 / claimed=0`，而那 2 次 DELIVERED 出自复现会话。
本轮把补写链上的静默断点全部补上，并修掉 0.2.6 暴露的两处闸门语义错误。

### 修复（缺陷）

- **补写在 delayMs 窗口内被静默丢弃（P0）**：`agent/disposed` 里还写着
  `clearTimer(s, null)` —— `why` 为空不写日志，于是「排上却被清掉」与「还在等」在日志里
  完全同形。生产实证：`2026-11-18T03:32:56 / 03:39:21 / 03:44:31Z` 三条
  `nudge SCHEDULED … [mnemon-r]` 之后再无任何一行（同一 pid 42128 全程存活，已排除进程退出）。
  现在 disposed 会先**提前 flush**（agent 尚可调用时把这一笔真的投出去），
  失败/无事可做才记 lost；`clearTimer` 一律带原因并计 `cancelled`。
- **定时器被替换时静默 return（P0）**：`if (s.timer !== timer) return;` 是第二个无日志出口，
  现在记 `nudge LOST: timer superseded` 并计数。
- **`nudgeSources` 是替换语义 → 一配就全灭（P0）**：`extra.length > 0 ? new Set(extra) : null`
  让放行集合只剩用户写进去的 kind，人类来源 `user` 不在其中，于是**所有人类回合被
  fail-closed 拦掉**（探针：`sent=0`，期望 1）。改为**追加**语义。
- **「人类回合」与「允许外部副作用」被合成一个集合（P1）**：闸门原本只认
  `user` / `agent-message`，而 `retry`（点"重新生成"）、`user-question-reply`、
  `skill-invocation`、`session-reference` 同样由人触发（宿主 MessageSourceMap 共 25 种来源），
  这些回合的空正文会被当成可疑来源忽略。新增 `DEFAULT_NUDGE_SOURCES` 明确"人在说话"的来源集合。
- **`turn/end` 缺 `turn` 时闸门状态跨回合泄漏（P1）**：快照+复位原本在 `turn === null`
  早退**之后**，于是 `turnOrigin / sawUserMessage / lastSourceKind` 被带进下一回合，
  一个 `goal` / `schedule` / 桥接回合可能被误判成人类回合去补写（0.2.5 想封的越权侧效果），
  而日志还写 `state reset`，与事实相反。现在先快照+复位再早退，日志改
  `counters+origin reset`。
- **`max-tokens` 漏在默认集合外（P1）**：正文被推理/长度烧光是**最贴近目标**的空白场景
  （宿主 `dsh-agent-loop:970`），0.2.6 默认只补 `completed`。实测 216 个空回合里
  `completed` 只有 7 个（3.2%），其余 175 个 `error`、33 个 `aborted`、1 个 `blocked`、
  加 7 个 `completed` —— 默认集合现在含 `max-tokens`；`aborted/error/blocked` 仍默认关。
- **零消息回合 fail-open（P1）**：宿主 `agent-loop:765-768` 在 step0 无消息时直接以
  `completed` 结束本回合，这条路真实可达；旧版对「没见到来源」一律放行，等于往
  「用户没说过话的回合」插一条 `role:'user'`。新增 `allowOriginless`（默认 `false`）。

### 加固

- **补写回合检查前移**：`wasGuard`（补写回合又空 → 停止连环）提到来源闸门之前。
  补写消息的来源是 `plugin:turn-recovery`，不在放行集合里，先过闸门会被拦成
  `origin=(none)`，反而丢掉「停止连环」的语义。
- **CONTRACT DRIFT 自检**：`turn/end` 遇到未知 `reason.kind` 时每个 kind 报一行
  —— `engines.dsh` 已放宽到 `<0.4.0-0`，跨版本不能只靠"pnpm 会拦"。
- **跨进程锁**：`<state>/nudge.lock`（`O_EXCL`，TTL=`delayMs+2s`）。
  同 profile 被两个宿主同时挂载时，进程内的 `nudgeMessageId` 各算各的，会出现双发。
- **补写消息带 token**：`source.token` 落进消息（仅作**可疑标记**，不否决 late 认领 ——
  认领超时后 token 可能已被新一笔覆盖，用它否决会让真实晚到认领被当成陌生消息而连环补写）。
- **日志把 `origin` 与 `lastSource` 分开**：0.2.6 混用同一个字段，误报成
  `origin=runtime-context`，害过一轮排查。
- **stats 配平**：`scheduled / delivered / claimed / cancelled / dropped / lost` 六个计数，
  每个 SCHEDULED 都必须有终态行，final 里能一眼看出"排了几笔、没落地几笔"。
- **启动自检行补 `allowOriginless` 与 `state=<dir>`**：未隔离 `budgetFile` 的 harness
  会把测试数据写进生产 state（本轮复核就发生过，已清理）。

### 变更

- 单测 83 → **91** 例：新增 0.2.7 六条回归（nudgeSources 追加、retry 回合、
  缺 turn 后 goal 回合、max-tokens、allowOriginless、disposed flush）+ 两条可观测性
  （CONTRACT DRIFT 去重、日志字段分离）。夹具新增 `__autoHuman`：整回合一条 user/message
  都没有时自动补一条人类消息，让 `allowOriginless` 的默认 fail-closed 不影响既有用例。

### 已知未验证（如实记录）

- 真实宿主点「停止」时 `agent/inbox/discarded` 是否到达根 `ctx`：形状已核对，运行期未抓到。
- `mnemon-r` 会话为何在 900ms 内结束：已排除进程退出（同一 pid 存活），剩 disposed 与事件顺序两种。
- 0.3.x 无运行体可测；跨小版本只能靠 `host api` 自检行 + `CONTRACT DRIFT` 观察。
- 首页 UI 是否把补写渲染成"用户气泡"：未在网页端实机确认。

## [0.2.6] - 2026-11-14

**新版宿主契约破裂版**。对着 DSH **0.2.2-rc.3**（`app.asar` 内实际加载的运行时）
逐条核对事件形状后，查出 0.2.5 的**来源闸门在真实宿主上把每一个空回合都拦掉了** ——
功能整体失效，而 76 个单测全绿，因为单测没有复现宿主「每回合追加运行时上下文」的行为。

### 修复（缺陷）

- **来源闸门被 `runtime-context` 覆盖（P0，功能整体失效）**：宿主 `dsh-agent-loop`
  在人类消息之后会 append 一条 `user/message`，其 `source = { kind: 'runtime-context',
  form: 'snapshot' }`（时间在变，几乎每回合都重发）。0.2.5 的
  `if (form !== 'notice') s.turnOrigin = kind` 每见到一条就覆盖，于是
  `turnOrigin` 恒等于 `runtime-context`，空回合判定通过后被闸门拦下，
  **补写永不发生**。生产日志三周 `emptyCompleted=0 / delivered=0 / claimed=0`。
  改为：`turnOrigin` 只在来源落在放行集合里时记录，且**首个优先**、后面的不覆盖；
  另用 `lastSourceKind` 保留"实际拦截的是谁"用于日志。
- **`form:'notice'` 回合 fail-open（P1）**：旧版对 `turnOrigin === ''` 一律放行，
  于是「只有通知形态消息」的回合（`form:'notice'`）会被补写。现在一旦本回合见过
  带 `source.kind` 的消息、却没有一条在放行集合里，就 fail-closed。
  完全没见过消息的回合（罕见的内部回合）仍按旧行为放行，日志留痕。
- **回合计数不随回合复位（P1，静默漏判）**：`visibleChars / assistantMessages /
  sawTurnStart` 只在 `turn/start` 里清零。`turn/start` 没被看到的回合会沿用上一回合
  的计数：真的空回合被判成"非空"（漏补写），`sawTurnStart` 也停在 true，
  使"中途加载不判定"的保护同时失效。实测日志：`turn=2 … steps=1 visibleChars=27`，
  而该回合一条 assistant 消息都没有。现在 `turn/end` 先整体快照、**立刻复位**计数再判定；
  `s.turn` 以 `turn/end` 为准（缺 `turn/start` 时它落后一整回合，会让定时器的
  "回合已前进"检查把刚排的补写当成过期丢弃）。
- **复核 `turn/start` 缺失的语义（P1）**：新增 `everSawTurnStart`。本会话从未见过
  `turn/start` → 仍按"中途加载"跳过（fail-closed）；之前见过 → 视为事件丢失，
  用已复位的计数正常判定，不再整回合白漏一次补写。
- **新增 `nudgeKinds` 配置（P2，产品决定显式化）**：默认 `['completed']`。
  生产日志里 695 个 `turn/end` 有 200 个是空回合，全部是 `aborted` / `error` / `blocked`，
  而旧版只处理 `completed` —— 也就是说这套逻辑在本机三周内 0 次命中目标场景。
  是否给中断/报错回合补写是产品决定，现在把它做成配置：放开 `'aborted'` 等于
  "用户按了停止之后插件还会再唤醒一轮模型"，默认绝不打开。
- **新增 `SUSPICIOUS` 防御日志（P3）**：非空判定却没有任何 assistant 消息时记一行，
  用于发现"visibleChars 来自别处"这类回归。正常路径零成本。
- **启动自检行（P2）**：加载时打一行 `host api: systemPrompt.section=ok session/event=ok
  nudgeKinds=… nudgeSources=…`，跨小版本加载出问题时不必先读源码猜哪一步没接上。

### 变更

- `engines.dsh` 上界从 `<0.3.0-0` 放宽到 `<0.4.0-0`：旧上界会在 DSH 升到 0.3 时
  让 pnpm 直接拒绝装载 bundle（表现为插件**静默消失**）。跨 0.4 仍需重新适配。
- 单测 76 → **83** 例：新增 runtime-context 覆盖、纯上下文/纯 notice 回合、
  `turn/start` 缺失的计数复位、`nudgeKinds` 默认与放开、配置写错、启动自检。

### 已知未验证（如实记录）

- `agent/inbox/discarded` 在真实点「停止」时是否到达 `ctx.on`：源码形状已核对，
  运行期未抓到实例。
- 生产转录为 `session.v4.jsonl.zstd`，未解压核对 runtime-context 的落盘顺序；
  结论依据宿主源码（`dsh-agent-loop` 的 append 顺序）+ 灰盒复现 + 插件自身日志。

## [0.2.5] - 2026-11-12

**宿主契约修正版**。三专家评审（架构 / 安全 / 验收）对着宿主 0.2.2-rc.1 的
`app.asar` 源码与 8 天生产日志复核 0.2.4，查出一个「处理器在真实宿主上永远空转」
的契约漂移、一条会把模型输出发给第三方的越权路径，以及若干状态文件与路径问题。

### 修复（缺陷）

- **`agent/inbox/discarded` 载荷漂移（P1）**：宿主 0.2.2-rc.1 只发
  `{ message }`（`dsh-agent-loop/lib/index.js:199`，已从 asar 逐行核实），
  而 0.2.4 读的是 `payload.agent` → 处理器永远在第一行 `return`：用户点「停止」
  后待发补写不会被撤销，仍会多跑一个模型回合，且 `DISCARDED by host` 日志永不出现。
  改为按 `message.id` 反查 `stateById` 中的在途补写，不再依赖载荷里的 agent/session。
  单测夹具同步改成宿主真实形状（旧夹具自造 `{agent, message}`，所以 65 例全绿也测不到）。
- **来源闸门（P1）**：新增 `nudgeSources`。`turn/end` 会检查本回合最后一条
  `user/message` 的 `source.kind`，只有落在白名单（默认 = 前台白名单）才补写。
  社交桥（`wechat-social-bridge` / `form: relay`）默认被排除：桥接器会把模型输出
  发回给真人联系人，补写等于**替你对外发言**。
- **伪造认领不得释放在途标记（P2）**：`clearNudgeInFlight` 原来在「id 不匹配即忽略」
  之前无条件执行，同进程任一插件 append 一条同 kind、随意 id 的消息就能让守卫
  多唤醒一次模型。现在只在真的对上 id 时清；过期由 120s 认领超时兜底。
- **header 缺失时 fail-closed（P2）**：新增 `headerlessScope`，默认 `'out'`（不判定）。
  旧版按 id 形态把 `session-*` 当根会话，可能给「无 header 的子代理」补写，
  破坏委派语义。老宿主兼容可显式设 `'root'`。
- **`sawTurnStart` 不再被误清（P2）**：`turn/start` 缺数值 `turn` 时，
  后续 `assistant/message` 触发的重置会把 `sawTurnStart` 一并清成 false，
  整个回合被判成「中途加载」而跳过判定。现在只补记 turn 号、保留 `sawTurnStart`。
- **`logFile` / `budgetFile` 路径校验（P2）**：自定义路径必须 `.log` 结尾，否则回落默认并记
  config issue；轮转前检查文件头是否为本插件日志（首字节 `[`），不是就拒绝 rename/truncate ——
  避免一次配置手滑不可逆地毁掉无关文件。
- **状态文件压缩（P2）**：`guard-ids.log` 此前只增不减，超 1 MiB 后读侧按字节截断会把
  TTL 内的旧记录丢掉（晚到认领认不出 → 连环补写）。现在与预算文件同法按 TTL 原子压缩。
  预算/guard 压缩时若文件里有内容却一条都解析不出来，判定为「不是我们的文件」并拒绝重写。

### 加固

- `stateById` 改为 LRU（命中刷新插入序），避免长跑 >500 会话时把活跃会话按插入序淘汰。
- 日志压平扩展为 `\r \n U+2028 U+2029 ESC`（部分查看器把前两者当换行、把 ESC 当终端着色）。
- 状态文件压缩、路径拒绝、来源拦截都会留一行日志，便于现场判定「为什么没补写」。

### 测试

- 65 → 76 例。新增：真实形状的丢弃事件（含陌生 id）、来源闸门（默认拦 / 显式放开）、
  headerlessScope 两种取值、`sawTurnStart` 补记、guard-ids 压缩、`logFile` 回落、控制字符压平。
- 测试夹具默认带根会话 header（0.2.5 起无 header 视为范围外），需要测无 header 时传 `__noHeader`。

### 已知遗留

- 「`agent/inbox/discarded` 是否真的广播到插件根 `ctx`」仍**未验证**；
  收不到时 900ms 停止窗口依然存在（README 已如实标注）。
- 补写投递 → 认领 → 跨重启去重整条链在真实宿主上仍**零生产证据**
  （`delivered=0 claimed=0`），需按 README 的 dryRun 流程取证。

## [0.2.4] - 2026-11-09

**运行期复核版**。0.2.3 之后按 8 天生产日志（645 个 `turn/end`）回头复查代码，
修掉一处「装了但可能静默不工作」的状态索引隐患，并清掉每回合都要付的同步与
日志开销；顺带把「守卫究竟为什么没触发」变成一行可读的聚合统计。

### 修复

- **会话状态只按 session 对象身份索引**（`P1`）：`state` 是 WeakMap，而宿主在
  不同代码路径上可能给出不同的 session 实例（同文件的 `agentOf` 早就为此加了
  `agentsById`）。一旦身份漂移，`turn/start` 落在对象 A、`assistant/message` 与
  `turn/end` 落在对象 B，B 的状态里 `sawTurnStart` 恒为 false，判定链整体早退，
  只留一行 `turn/start not observed` —— 与 0.2.1 修过的「orchestrator-* 被判成
  子代理、19 次静默跳过」是同一类故障。现在加有界的 `stateById`（500 条）双索引，
  `agent/disposed` 时两个索引同时清理。
- **布尔配置拼错不会被发现**：`enabled: "flase"` 被 `enabledOr` 当成 `true` 且
  无人提示。布尔键现在只承认 `true/false/1/0/on/off/yes/no`，其余记一条
  `config issue: "enabled" looks like a typo`。
- **`foregroundKinds` 里的非字符串元素被静默丢弃**：现在记一条 config issue。
- **预算文件压缩失败会留下 `.tmp-<pid>`**：`rename` 失败（Windows 上 EPERM/EBUSY）
  时先 unlink 再抛，不再往 state 目录里积垃圾。

### 性能 / 日志

- **每行日志都同步 `mkdirSync`**：目录改为只建一次（写失败复位、下次自愈），
  少掉宿主事件循环上每行一次的同步系统调用。
- **正常回合的 `turn/end` 行占日志一半**（实测 645/1286 行）：新增
  `logTurns: 'empty' | 'all'`，默认 `empty` 只在空回合/跳过判定时写行，排查期切
  `all` 恢复逐回合记录。
- **每条 assistant 消息两遍遍历 + 一次 `Array.from()`**：合并成一次遍历的
  `inspectMessage()`，字符数用 `for...of` 累加（仍给精确总数，日志的
  `visibleChars` 不退化成「至少 1」）。
- **`GUARD_IDS_MAX` 与字面量 `8` 脱钩**：投递时的截断改用常量。
- **一小时预算谓词写了 4 遍**：抽成 `withinWindow(at, now)` 与
  `budgetExhausted(s, now)`，窗口与时钟容忍度以后只改一处。

### 可观测性

- **新增 `stats:` 聚合行**（每 50 个回合 + 卸载时 `(final)`）：
  `turns / emptyCompleted / emptyOther / delivered / claimed`。生产经验是
  `completed` 空回合 8 天为 0、空回合全是 `steps=0` 的 `error`/`aborted`；有了
  这行就能区分「守卫没触发是因为目标场景没发生」和「守卫坏了」。

### 文档

- 更正 README「已知限制」里的实测数据：空回合不是「`aborted` / `blocked`」，
  而是 `error` 162 / `aborted` 20、`completed` 0；并补上 `logTurns`、
  `stats` 与状态双索引的说明。

## [0.2.3] - 2026-11-05

**三方复核（架构 / 安全 / 验收）后的加固版**。0.2.2 的判定链没有 P0 缺陷，但复核在
持久化文件与部署侧查出实质问题：预算文件可被本地输入拖垮或投毒、跨重启的补写 id 记忆
不落盘、段落注册一次冲突就让插件永久停摆、inbox 去重依赖未公开结构却没有探测。
本版逐项修掉，并补齐 README 里对「桌面端 vs 网页端」的错误期待。

### 修复

- **预算文件同步整读会阻塞宿主**（安全复核实测 64 MB ≈ 544 ms）：`hydrateBudget` 改为先
  `stat`，超过 1 MiB 只读尾部并丢掉截断的首行，日志留一行
  `persisted state read: file is …B, tail …B only`。
- **预算文件可被未来时间戳投毒**：一条 `at > now` 的记录会让 `now - t < HOUR_MS` 恒成立、
  永久留在预算里，该会话从此被判成「本小时预算用尽」而静默不补写。解析与修剪统一加
  `+5min` 时钟容忍，超出即丢弃。
- **预算记录格式改为 JSON 行**：旧格式 `id at` 在会话 id 含空格时会被截断成错账；
  新格式兼容读旧文件（两种都认）。
- **压缩预算文件会覆盖别的进程刚追加的行**：改为「重读磁盘 → 合并 → 临时文件 → `rename`
  原子替换」，并把写入统一成 append-only。
- **跨重启的补写 id 不落盘**：新增 `<budgetFile 同目录>/guard-ids.log`（JSON 行，
  24 小时 TTL、每会话 8 条）。宿主重启后认领「重启前投递」的那条消息时仍记为
  `LATE, from guardIds`，补写回合再空不会连环补第二笔。
- **段落注册一次失败就永久停摆**：改为最多重试 3 次（150 ms 间隔），只有注册成功才
  `armed`；重试耗尽仍 fail-closed（`guard NOT armed`），期间所有判定链不工作
  （`session/event` 与 `deliver` 都先看 `armed`）。
- **`agent.inbox.nextTurn` 去重依赖未公开结构**：加能力探测，缺失时记一行
  `inbox dedupe UNAVAILABLE …` 并降级（认领 id 匹配仍在），不再静默失效。
- **`skip scope` 日志上限**：200 → 2000，且触顶时明确记一行，不再无声无息。

### 变更

- `nudge DRY-RUN` 日志补 `budgetUsed=n/max`，并注明干跑不落预算 —— 旧文案容易让人以为
  `dryRun` 能验证限流。
- README 新增「桌面端与网页端」章节：内嵌 Web UI 与桌面端同进程同实例；独立
  `dsh web` 在 `profiles/web` 不存在时走出厂模板，插件静默不加载。
- 回归用例 49 → 58：预算尾部读取、未来时间戳、JSON 落盘、跨重启认领、inbox 探测降级、
  段落注册重试成功，以及 `enabled:false` / `injectInstruction:false` 三条开关语义。

### 未变

- 补写消息仍是 `role: 'user'` + `source.kind = 'plugin:turn-recovery'`（宿主不允许插件改 role）。
- 真实宿主上的端到端投递仍未观测到（生产日志 `nudge DELIVERED = 0`）。本版只加固了
  与「能不能安全地投递」有关的边角，闭合这一项仍需要在真机上跑一次 `dryRun` + 一次真实投递。

## [0.2.2] - 2026-11-04

**代码审查修复 + 可验证性补强**。针对 0.2.1 的复审（宿主 `0.2.2-alpha.3` 源码取证、
`~/.dsh/logs/turn-recovery.log` 28 次激活 0 次 `nudge DELIVERED` 的实证）逐项修复，
不含行为方向的改变，但对「补写到底有没有发生」的日志与状态记账做了实质纠正。

### 新增

- **`dryRun` 配置项**：判定链、限流、日志全部照走，唯独不把补写交给宿主。
  这是给「生产环境从未观测到真实补写」准备的验证通道 —— 在真机上把 `dryRun: true`，
  等一次空回合，日志里出现 `nudge DRY-RUN: would deliver` 就说明整条判定链在生产可用，
  而且不会因此多跑一轮模型、不占小时预算。

### 修复

- **`guardSentForTurn` 先置位、后调度**（P3-1）：`scheduleNudge` 可能在内部早退
  （已有在途补写 / 宿主队列里已有一笔 / 干跑），旧版在此之前就把回合记成「已补过」，
  日志写 `already nudged` 而实际一笔没发，同一回合再触发一次 `turn/end` 也就永久放弃。
  现在 `scheduleNudge` 返回 `scheduled` / `dry-run` / `skipped:<原因>`，只有真的接了活才记账，
  并额外打一行 `nudge outcome turn=N: <结果>`。字段同时更名为 `nudgeHandledTurn`（语义更准）。
- **`turn/end` 提前清空 `pendingTurn`**（P3-2）：那道「回合已前进就丢弃定时器」的检查靠它做判据，
  而 `turn/end` 在调度之后又把它清零，于是一个没有 `turn/start` 的第二个 `turn/end` 之后
  检查恒不生效，补写可能插进下一个回合。现在 `turn/end` 不再碰它（更名 `scheduledTurn`），
  清理职责只落在定时器自身与 `clearTimer` 上。
- **认领超时可重排第二笔**（P3-3）：120s 超时后 `nudgeMessageId` 被清掉并允许重排，
  但宿主仍可能认领那笔「已超时」的消息，旧版会把它判成 `NOT ours`，导致后面的空回合
  又被补一笔。现在保留最近 8 条投递 id（`guardIds`），晚到的认领照样算作补写回合
  （日志 `guard message claimed (LATE, from guardIds)`）。同时把「清在途标记」挪到
  宿主队列去重之后，避免清掉标记后重复排期。
- **`budgetHistory` 只增不减**（P2-2）：跨重启限流的内存 map 生命周期等于进程，旧版只在
  预算文件 >1 MB 时重建，重建后 map 里仍留着过期条目。现在重建时按一小时窗口同时修剪 map，
  并每 256 次投递做一次纯内存修剪（清过期条目与空会话）。
- **配置写错无人报警**（P3-4）：宿主不校验插件配置（本包不导出 `Config` schema，原因见 README），
  `maxNudgesPerHr`、`minVisibleChars: "abc"` 这类手滑会被静默兜底成默认值，用户以为改生效了。
  现在加载期检查未知键、数字/布尔/字符串类型、`sessionScope` 取值、`foregroundKinds` 形态，
  逐条写 `config issue: ...` 与汇总行。只报告、不抛错 —— 一个笔误不该让整个插件拒绝加载。
- **日志 `tag()` 对 `worker-*` 只截前 8 位**（P3-6）：前缀剥离正则补上 `worker-`，
  多 worker 会话不再全挤成 `[worker-a]`。

### 说明

- **`source.kind = 'plugin:turn-recovery'` 不在宿主 `MessageSourceMap` 的类型联合内**（P3-5）：
  宿主运行时只校验 `source.kind` 是非空字符串（`dsh-session` 的 `assertMessageEventShape`），
  类型联合的缺项只影响本仓库以外的 TS 读者，前端对未知 kind 有 `default` 分支。
  保持现状并写进 README「已知限制」，不改协议用法。
- 回归用例 43 → 49：新增 P3-1（早退不记账）、P3-2（回合前进丢弃）、`dryRun`、
  P3-3（晚到认领）、配置写错告警、`worker-` tag。

## [0.2.1] - 2026-11-03

**适配性修复**：针对 DSH `0.2.2-alpha.3` 实测（宿主 `dsh-session` / `dsh-agent-loop` /
`dsh-system-prompt` / `dsh-app-boot` 源码取证 + 本机 37 个会话日志复核）。不含新功能，
但有三处行为变化，升级前请读。

### 修复

- **会话范围改按 `SessionHeader` 判定**（原 `lib/index.js` 用 `/^session-/` 猜 id 前缀）：
  只有 `header.origin === 'subagent'` 或 `header.delegationDepth > 0` 才算子代理会话。
  0.2.0 把 `orchestrator-*` 这类顶层会话全部当成子代理过滤掉，实测日志里有 19 条
  `skip scope: non-root session orchestrator` —— 通过路由器（orchestrator 会话）跑的
  主对话从来没被保护过。宿主没有 header 时（老宿主 / 测试桩）退回 id 形态判定。
- **取消策略由「后台黑名单」改为「前台白名单」**：默认只有 `source.kind === 'user'`
  与 `'agent-message'` 会取消待发补写，且 `source.form === 'notice'` 永远不取消。
  0.2.0 的黑名单没收录宿主后来新增的 `tool-jobs` / `action-cards` / `plan-mode` /
  `tool-goal`（都是 `form: "notice"`）与 `goal` / `schedule` 自动化来源，它们会让
  已排好的补写被静默取消。未知来源现在一律按后台处理，漏取消由 `turn/start`
  分支兜底；自定义桥接可继续用 `foregroundKinds` 加回取消语义。
- **prompt 段落注册失败改为 fail-closed**：宿主对同名 section 重复注册会直接 throw
  （同一插件被两个 bundle 各装一次就会这样）。旧版 catch 之后仍打印 `guard armed`，
  于是「222 字符收尾指令其实没进 prompt」在日志里看不出来，且两个实例会各发一条补写。
  现在记 `guard NOT armed (fail-closed: ...)` 并整体不启用。
- **投放前查宿主队列去重**：`nudgeMessageId` 是进程内记忆，重启 / 热重载 / 双实例时为空。
  投递前检查 `agent.inbox.nextTurn` 里是否已有 `plugin:turn-recovery` 来源的待认领消息，
  有则跳过，避免同一个空回合被连投两笔。
- **小时预算跨重启生效**：投递时刻追加到 `$DSH_HOME/state/turn-recovery/nudges.log`，
  进程启动后首次见到某会话时回读最近一小时。旧版的 `nudgeTimes` 只在内存里，重启即清零，
  同一会话每次重启都能重新领满额度。
- **`engines.dsh` 上界收紧为 `<0.3.0-0`**：宿主用 `semver` 的 `includePrerelease: true`
  判定门槛，`<0.3.0` 会放行 `0.3.0-alpha.1` / `0.3.0-beta.2`（实测为 true）。`-0` 是显式的
  预发布截断。`scripts/check-metadata.mjs` 新增规则强制上界必须写成 `x.y.z-0`。
- **日志可读性**：`guard armed` 现在带 `instruction=registered|disabled`；`skip scope`
  带上判定依据（`header says subagent` / `id is not a root shape`）；`tag()` 同时剥掉
  `orchestrator-` 前缀（否则所有 orchestrator 会话在日志里都显示成 `[orchestr]`）。
- **日志行内的换行被压平**：会话 id、错误文本里带 `\n` 时可以伪造出一行看似插件自己
  写的记录（例如假的 `guard armed` 或 `turn/end`），现在一律替换为空格。

### 新增配置

- `foregroundKinds: string[]`：追加「会取消待发补写」的来源 `kind`（默认 `user` / `agent-message`）。
- `budgetFile: string`：补写预算的持久化路径（默认 `$DSH_HOME/state/turn-recovery/nudges.log`）。

### 已知边界（不变，仅补文档）

- 可见字符按**回合累计**而非末条消息计：先写结论、后被工具调用打断的回合不算空。
- 非 `completed` 回合（`aborted` / `interrupted` / `error` / `max-tokens` / `blocked`）一律不补写。
- `minVisibleChars` 默认 1 是刻意取最小阈值；要「短于 N 字也算空」可自行调高。

### 验证

- `node test/guard.test.mjs`：43 个用例全通过（新增 9 个：header 判根、notice 不取消、
  前台白名单、`fail-closed`、inbox 去重、跨重启限流、预算落盘、`foregroundKinds`、日志压平）。
- `node scripts/check-metadata.mjs`：通过；负向验证把上界改回 `<0.3.0` 会失败。

## [0.2.0] - 2026-11-01

**更名发布**，功能与 0.1.6 完全一致，不含行为变化。

### 变更

- npm 包名 `dsh-empty-turn-guard` → **`dsh-turn-recovery`**；GitHub 仓库同步更名。
- 运行时插件 id `empty-turn-guard` → **`turn-recovery`**（`export const name`、`dsh.bundle.patch` 的 `- id:`、profile 里覆盖用的 `- id:` 全部随之改变）。
- 补写消息来源 `plugin:empty-turn-guard` → **`plugin:turn-recovery`**。
- 系统提示段落名 `empty-turn-guard` → **`turn-recovery`**（`order` 仍为 960）。
- 日志文件名 `empty-turn-guard.log` → **`turn-recovery.log`**。
- 版本号从 0.1.6 跳到 0.2.0：包名与插件 id 都是破坏性变更（旧的 profile 注册与 `node_modules` 链接必须更新，否则宿主会静默跳过该 bundle），按语义化版本应当断代。

### 升级须知

从 0.1.x 升级需要同时改三处，缺一处宿主要么静默不加载、要么加载旧目录：

1. profile 的 `dependencies` 与 `dsh.profile.bundles` 里的包名；
2. profile 的 `cordis.patch.yml` 里 `- id: empty-turn-guard` → `- id: turn-recovery`（配置内容不变）；
3. `node_modules` 里的包链接（junction）需要重建为新包名。

旧日志文件 `~/.dsh/logs/empty-turn-guard.log` 不会自动改名，可以保留作历史，也可以直接删除。


修复第四轮复核（DSH `0.2.1-rc.5`）确认的两个**独立状态机缺陷**，以及用户点停止不可观察、
日志/配置层面的若干小问题。`lib/index.js` 的判定口径没变，改的都是「状态什么时候被清/被置」。

### 修复

- **P2-A 认领不校验消息 id（中）**：`user/message` 只要 `source.kind = 'plugin:empty-turn-guard'`
  就置 `awaitingGuardTurn = true`，而 `matched` 只写进日志。于是上次进程遗留、重放、或另一实例
  写入的同来源消息会被当成「补写回合」，让下一个**真正的**空回合被 `stop chaining` 静默跳过。
  现在只有 id 与在途补写一致才置位，不一致记 `NOT ours` 并忽略。
- **P2-B 缺少数值 turn 的 turn/end 不清状态（中）**：早退分支在 `wasGuard` 取值与清零之前
  `return`，`awaitingGuardTurn` 永久留在 `true`。现在先取后清，再判断 turn 是否可判定。
  （当前宿主唯一 emitter 恒给 number，属潜伏缺陷，用 mock 可复现。）
- **P2-C 用户点停止不可观察（低，缓解）**：宿主 `cancel()` 只清 inbox + abort，不发 session 事件，
  900ms 窗口内仍会补写。现在订阅宿主的 `agent/inbox/discarded`，**只**在丢弃的正是我们那条
  补写时才撤标记；宿主不广播该事件时退回旧行为，不会误伤。
- **日志轮转更鲁棒（低）**：Windows 上多进程持句柄时 `rename` 会 EPERM/EBUSY，现在回退
  `truncate(0)` 并记一条日志（宁可丢历史，也不让日志无限长）。
- **agent 注册表对账（低）**：除 `agent/disposed` 外，注册表每增长 20 条向宿主 `agents.list()`
  对账一次，删掉已消失的条目。
- **会话过滤留痕（低）**：`sessionScope='root'` 过滤掉的会话每个 id 记一条 `skip scope` 日志，
  「插件没加载」与「被 scope 静默过滤」不再长得一样。
- **激活日志带版本号**：`plugin activated: pid=… version=…`，版本从自身 `package.json` 读，
  不再需要靠「某字段是否存在」推断进程里跑的是哪一版。
- **`instructionText` 上限 4000 字符**：它进每回合 system prompt，超长会长期抬高输入 token。

### 测试

- `test/guard.test.mjs` 28 → **34 条**：新增 P2-A（id 不符不吞下一回合）、P2-B（缺 turn 也清状态）、
  P2-C（丢弃自己那条 → 释放在途标记；丢弃别人的 → 不动）、激活日志版本号、`skip scope` 只记一次、
  `instructionText` 截断。
- 修了测试夹具的一处失真：`guardClaim()` 过去不带 id，无法表达「认领」。

## [0.1.5] - 2026-10-29

修复桌面端 / 网页端复核发现的状态机与来源分类问题。

### 修复

- **投递 ≠ 认领（中）**：`awaitingGuardTurn` 过去在 `agent.send()` 成功时就置位，但 send 只是把消息放进
  `next-turn` 队列；消息在认领前可能被用户停止/会话取消清掉，下一次真正的空回合会被当成「连环补写」
  跳过。现在投递成功只记录 `nudgeMessageId`（在途），只有转录里出现 `source.kind =
  'plugin:empty-turn-guard'` 的 `user/message`（被宿主认领）才置位 `awaitingGuardTurn`。在途补写 120 秒
  未被认领视为过期；上一笔未认领前不再排第二笔。
- **后台来源白名单覆盖最新宿主（中）**：新增 `agent-instructions` / `ptc-mode` / `model-selection` /
  `session-reference` / `skill-invocation` / `compact-checkpoint`。这些是宿主或插件写入的上下文/状态消息，
  不是有人在说话；旧白名单会把它们当插话，取消待发补写。
- **文档口径**：README 的附件判定改为「助手消息含附件不算空」；补充 `dsh headless` 一次性进程的限制；
  更新 2026-10-29 的实测样本。

### 测试

- `test/guard.test.mjs` 从 27 条扩到 **28 条**：新增「投递 ≠ 认领」用例；后台注入用例覆盖最新宿主的
  6 个来源；预算/连环补写用例改为显式模拟宿主认领。

### 验证

- 用真实 DSH `0.2.1-rc.3` 宿主 + 假模型做端到端验证：turn 1 返回 ZWSP → 插件 `nudge DELIVERED` →
  turn 2 出现 `plugin:empty-turn-guard` 的 `user/message` → 模型返回可见正文，`wasGuard=true`。
  桌面端生产日志仍未遇到 `completed` 空回合，链路已由 e2e 覆盖。

## [0.1.4] - 2026-10-29

修复第三轮评审（技术方案评审团：架构 / 应用安全 / 现实核对）确认的缺陷。核心是**空回合判定本身**：
0.1.3 之前漏判「UI 空白但 `visibleChars >= 1`」的回合，而那正是本插件唯一要救的场景。

### 修复

- **零宽集改用 Unicode 属性（高）**：0.1.3 的手写码位清单漏了 `U+2066–U+2069`（双向隔离符）、`U+E0001`、
  `U+E0020–U+E007F`（tag 字符）、`U+1D173–U+1D17A`（音乐控制符）——这些字符渲染为空白却被计成正文，
  回合因此不补写。现在改用 `\p{Default_Ignorable_Code_Point}` 并补 `U+2800`/`U+3164`/`U+FFA0` 三个
  不属于 DI 的填充符，实测不误伤中文/英文/数字/标点。
- **`inject` 假投递（高）**：`agent.inject(m)` 实际是 `send(m, 'next-step', false)`——**不唤醒**，
  消息躺在 next-step 队列里等下一个回合认领。旧实现把它当第三级兜底，于是日志写 `DELIVERED`、
  `awaitingGuardTurn` 置 `true`，却没有任何新回合发生，下一次真空回合还会被当成「连环补写」跳过。
  0.1.4 起只保留会唤醒的 `send(next-turn, wakeup)` 与等价的 `followup`，全部失败就明确记 `NOT DELIVERED`。
- **热重载中途误判（中）**：0.1.3 去掉了 `assistantMessages > 0` 门槛后，插件在回合中途加载/热重载时
  看不到该回合早前的助手消息，`visibleChars = 0` 会被当成空回合而发假提醒。新增 `sawTurnStart`，
  没见过 `turn/start` 的回合一律不判定（日志 `turn/start not observed`）。
- **日志 tag 恒定（中）**：根会话 id 形如 `session-<uuid>`，`id.slice(0, 8)` 恒为 `session-`，多会话无法区分。
  现在先剥 `session-` 前缀再取 8 位。
- **图片附件回合误判（低）**：只有 `image` / `file` / `attachment` / `audio` / `video` 的回合在界面上并非空白，
  不再判空（`tool-call`、`reasoning` 仍按空回合处理）。
- **`turn` 缺失（低）**：`turn/end` 没有数值 `turn` 时直接跳过判定（旧实现拿 `s.turn` 兜底，两者都为 `null`
  会命中 `guardSentForTurn === turn` 而静默跳过）。
- **会话范围（低）**：默认只处理根会话（`/^session-/`）。子代理会话（裸 UUID）「只调工具不回正文」是正常收尾，
  社交桥会话（`social-*`）也不是空回合，都不再补写。需要旧行为可设 `sessionScope: 'all'`。
- **插话判定（低）**：`runtime-context` / `time-context` / `skill-catalog` / `dsh-mnemon` 与 `plugin:*`
  视为背景注入，不取消待发补写；其余来源（真人、子代理回报、微信/社交桥）都取消。
- **兜底日志不轮转（低）**：`maybeRotate` 现在对主路径和 `os.tmpdir()` 兜底路径都生效，轮转前显式删除旧 `.1`
  （避免 Windows 上覆盖失败）。
- **`engines.dsh` 加上界**：`>=0.2.1-rc.1 <0.3.0`。原来没有上界，将来 0.3.0 起 API 若变，插件会静默加载失败或行为异常。

### 测试

- `test/guard.test.mjs` 从 19 条扩到 **27 条**。新增：中途加载不判定、图片附件不判空、`turn` 缺失、
  会话范围（root/all）、后台注入不取消 / 社交桥取消、只有 `inject` 可用时不算投递成功、
  DI 码位（`U+2066`/`U+E0020`/`U+1D173`/`U+E0100`/`U+FFA0`）、日志 tag 剥前缀。

### 已知未解

- 补写消息仍以 `role:'user'` 落进持久转录（`source.kind = 'plugin:empty-turn-guard'`）。宿主
  `dsh-session` 对 `source.kind` 无枚举校验，桌面 UI 会把非 `user` 来源渲染成 `kind:'context'` 的上下文块
  而非用户气泡，但转录层面它仍是一条 user 消息——插件侧无法改 `role`，只能靠 `source` 标注。
- 生产环境至今 **0 次**真实补写投递（日志 `nudge DELIVERED` 为 0），链路正确性仍缺一次端到端演练。

## [0.1.3] - 2026-10-26

修复评审（技术方案评审团：架构 / 应用安全 / 现实核对）发现的缺陷，重点是空回合补写的状态机。

### 修复

- **补写状态机（高）**：`awaitingGuardTurn` 在三条早退路径上不清零——真人插话取消、补写回合非 `completed`（`aborted` / `error` / `max-tokens`）、三级投递全失败——导致**下一次真正的空回合被误判成「连环补写」而静默跳过**，日志还写 `stop chaining`。现在 `turn/end` 入口先取 `wasGuard` 再无条件清零；投递失败也显式清零。
- **`runtime-context` 被当成真人插话（中）**：宿主每一步都会 append 一条 `source.kind === 'runtime-context'` 的 `user/message`（`dsh-agent-loop`），旧实现把所有非本插件的 `user/message` 都当成真人取消补写，实际上补写几乎必被取消。现在只有 `source.kind === 'user'`（`source` 缺失时保守视为真人）才取消。
- **小时预算被取消操作吃掉（中）**：旧实现「调度即记账」，取消/失败也占额度；现在按**投递成功**记账。
- **零宽字符集过窄（中）**：补上 `U+3164`（韩文填充符，最常被当作「隐形字」）、`U+2800`（盲文空白）、`U+180B–U+180E`、`U+FE00–U+FE0F`、`U+2065`、`U+206A–U+206F`、`U+FFA0`、`U+E0100–U+E01EF`、`U+034F`、`U+061C`、`U+115F`、`U+1160`、`U+17B4`、`U+17B5`、`U+2028`、`U+2029` 等。
- **配置语义**：`maxNudgesPerHour: 0` 现在真的关闭补写（旧实现被 `|| 3` 吞成 3）；`delayMs: "abc"` 等非法值回落默认值（旧实现 `|| 0` 变成 0 毫秒）；`enabled: "false"` 字符串现在真的关闭（旧实现只认布尔 `false`）。
- **回合竞态**：空回合结束后 900ms 内若新回合自己起来，旧实现会把补写插进别人的回合；现在 `turn/start` 取消过期定时器，定时器触发时再校验 `pendingTurn` 是否仍等于当前回合。
- **漏判**：没有任何 `assistant/message` 的 `completed` 回合（`visibleChars === 0`）旧实现因为 `assistantMessages > 0` 前置条件而漏判，现在会补写。
- **热启用惰性**：旧实现只靠 `agent/created` 填 agent 表，插件热启用时存量会话永远没有 agent、补写全被 `SKIPPED`。现在启动时向宿主 `agents` 注册表 `list()` 回填一次。
- **日志**：跟随 `DSH_HOME`（旧实现硬编码 `os.homedir()`）、超过 5 MB 自动轮转、每行带会话 id 前 8 位与 `wasGuard`。

### 变更

- 补写消息正文不再要求模型「不要提及这条提醒」：该消息以 `role:'user'` 落进持久转录，隐瞒来源属于破坏转录完整性。现在明确写「插件自动补发」，并带 `source = { kind: 'plugin:empty-turn-guard', plugin, reason }`。

### 测试

- `test/guard.test.mjs` 从 9 条扩到 **19 条**（此处原写「18 条」有误），并修正**事件载荷形状**：宿主 `session.append(type, data)` 的 `data` 就是消息本体（`data.source.kind`），旧用例包了一层 `{ message: { source } }`，导致「真人插话取消」「plugin 来源不参与判定」两条用例实际空转。新增：非 completed 后不污染下一回合、投递全失败后可恢复、`runtime-context` 不取消、新回合丢弃过期补写、配置 0/非法值语义、扩展零宽集、热启用回填、卸载清理。

### 明确不做

- `inject = ['systemPrompt']` 保持硬依赖。本版本 `@deepseek-ai/cordis` 的 `Inject.resolve` 只接受数组或「name → config 映射」，**没有 `required`/`optional` 语义**；改成 `{ optional: [...] }` 会被当成「等一个叫 optional 的服务」，插件永不激活。

## [0.1.2] - 2026-10-25

放宽宿主版本门槛：功能无改动。

### 变更

- `engines.dsh` 从 `>=0.2.1-rc.2` 放宽到 `>=0.2.1-rc.1`。
  依据：本插件用到的宿主 API（`ctx.systemPrompt.section`、`agent.send` / `followup` / `inject`、
  `agent/created`、`session/event`、`dsh.bundle.patch` 加载）在 DSH `0.2.1-rc.1` / `rc.2` / `rc.3`
  三个版本的实现**逐字节相同**（`dsh-system-prompt`、`dsh-agent-loop`、`dsh-agent`、`dsh-session`、
  `dsh-app-boot`、`dsh-plugin-manager`、`dsh-web-app` 的 `lib/index.js` md5 三版本一致，差异仅在
  `package.json` 的版本号字段）。所以 rc.1 上代码本来就能跑，旧门槛只是把它挡在门外——
  宿主 `dsh-app-boot` 的版本闸门不满足时会把 bundle 收进 `skippedBundles`，启动只打一行
  `dsh: skipping profile bundle "dsh-empty-turn-guard": …` 然后**静默不加载**。

### 注意

- **不要**把范围写成 `>=0.2.1`。semver 规则里预发布版本不满足「不含预发布标识的同段范围」，
  `0.2.1-rc.3` 对 `>=0.2.1` 判为 `false`，那样会把 rc.1 / rc.2 / rc.3 全部挡掉。

## [0.1.1] - 2026-10-25

发布规范化版本：功能与 0.1.0 一致，补齐工程与元数据。

### 新增

- `test/guard.test.mjs`：9 条契约测试，用 mock ctx 驱动真实 `apply()`，不依赖宿主即可回归。
  覆盖零宽空回合补写、正常回合不干预、非 `completed` 不补写、补写回合再空不连环、
  真人插话取消、`send` 失败降级 `followup`、`plugin:` 来源消息不参与判定。
- `scripts/check-metadata.mjs`：发布前元数据检查，校验字段齐全、`files` 路径真实存在、
  无 `TODO` 占位符、`cordis.patch.yml` 的 `- insert:` 与包名对齐、入口可 `import`。
- `CHANGELOG.md`（本文件）。

### 修正

- 重新统计并修正 README 里的实测样本数据（原 0.1.0 写的是 738 回合 / 102 空 / 13.8%，
  该口径把只有工具调用的步骤也算成了空回合）。准确口径：208 会话 / 766 回合，
  可见正文为空的回合 39 个（5.1%），其中 `completed` 的 8 个（1.2%）才是本插件处理的对象。

### 变更

- `package.json` 补齐发布元数据：`repository` / `homepage` / `bugs` / `author` / `exports` /
  `engines` / `publishConfig` / `scripts`。
- `prepublishOnly` 串联 `check-metadata` 与 `test`，检查不过不允许发布。

## [0.1.0] - 2026-10-25

首个可用版本。

### 新增

- **C 空回合保护**：监听 `session/event`，在 `turn/end`（`reason.kind === 'completed'`）时
  累计本回合所有 `assistant/message` 的可见正文；去掉零宽字符后为空则自动排一条
  `target: 'next-turn'` 的补写消息（`agent.send(msg, 'next-turn', true)`，
  失败依次降级 `followup` → `inject`），让模型在下一回合补出正文。
- **A 收尾指令注入**：通过 `systemPrompt.section({ name, order: 960, interpolate: false })`
  注入 222 字指令，要求每回合以看得见的正文收尾、禁止用零宽字符或空白充当回答。
- 防误伤：同回合最多补写一次、补写回合再空即停、每小时最多 3 次、
  定时器触发前收到真人消息立即取消、`plugin:` 来源消息不参与判定。
- 日志落 `~/.dsh/logs/empty-turn-guard.log`，主路径不可写时兜底到系统临时目录。

### 说明

- 修复目标问题：模型把输出预算烧在 reasoning 上、正文只返回一个 `U+200B`，
  而 DSH 的 `EMPTY_RESPONSE` 判空因「文本非空」不触发，回合被记为 `completed` 但界面空白。
