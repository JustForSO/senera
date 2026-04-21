# XML 工具运行时基线（XML Skill Runtime Baseline）

这是一个面向大模型的本地“工具编排运行时”：模型用 **纯 XML** 输出下一步动作（`<answer>/<ask_user>/<plan>/<tool_calls>`），宿主只负责 **解析、校验、执行、回传 tool_results、失败则驱动 repair**。它不是简单把 chat 包一层工具调用，而是把 **决策阶段、动态上下文、能力披露、结构化记忆、空间状态、插件产物治理** 统一成一套可配置 runtime。

路由、工具选择、参数生成尽量由模型完成；策略、阶段、提示词、子代理、预算则通过 `config.yaml + prompts/*` 模板系统演进。

## 你能用它做什么

- 把自然语言请求稳定地转换成可执行的 XML 工具调用。
- 把 `plan -> tool_calls -> tool_results -> answer` 做成稳定闭环，而不是一次 prompt 碰运气。
- 对模型输出做强校验（单一 XML root + JSON Schema 参数校验），失败时用 `<diagnostic>` 引导模型做“最小改动修复”。
- 在工具/插件规模很大时，通过“渐进式披露（Progressive Disclosure）”控制工具注入：先发现能力，再暴露签名后执行。
- 把 SVG / 场景文档 / 事件流编译进 **Spatial IR（空间数据库）**（落盘到 `.memory/scenes/*.json`），用 `scene.*` 做可复现的空间检索与时间线查询。
- 把长期信息写入 **结构化 Memory Bank**（落盘到 `.memory/banks/*.json`，带 tags/entities/links/importance），用 `memory.*` 做可控的检索与回忆。
- 统一接入：内置工具（scene/memory/runtime）、进程插件（`plugins/*`）、MCP 发现工具（可选），并保持统一签名、统一 contract、统一 tool_results 回传。
- 产物（SVG/图片等）统一落盘到 `.outputs/`，可选通过本地 HTTP 服务代理访问。

## 能力与优势（按模块展开）

### 产品层面的核心优势

- **模型主导，宿主收敛**：宿主不靠一堆启发式规则替模型做路由，重点放在 XML 合约、参数校验、执行调度、repair 闭环。
- **协议与模型解耦**：输出协议是 XML，不绑死某一家原生 tools call；但运行时内部已经把 mode、stage、`tool_results`、repair、follow-up 这些关键环节拆清楚了。
- **上下文不是一坨字符串**：场景、记忆、工具曝光、MCP、执行策略都由独立 context fragment provider 生成和排序，可以按 channel 注入。
- **状态不是纯文本聊天历史**：除了消息历史，还有 active scene、active bank、recent entry、可见工具集、tool provider snapshot 等结构化会话态。
- **既能做 agent，也能做基础设施**：它不仅能跑一个 agent，还能作为上层 IDE、工作流、任务系统、前端壳子的运行时内核。

### 配置即策略（YAML + Prompt 模板）

- **决策阶段/输出模式可配置**：`xmlRuntime.decisionStages/*` 与 `xmlRuntime.decisionModes/*` 用 YAML 定义每个 stage 允许的 XML root、阶段指令、转移关系、提示词 hint。
- **子代理可配置且独立模型参数**：`execution_strategy / turn_directive / plan_prefill` 都有独立 `llm/model/temperature/maxOutputTokens`，不与主模型复用。
- **提示词全模板化**：所有系统提示词、repair hint、follow-up 指令来自 `prompts/**/PromptManifest.json + Template.md.liquid`，并支持 `prompts.strictVariables=true` 的变量缺失即失败。
- **预算与注入上限显式化**：可用 `maxToolRounds/maxPlanRounds/maxRepairAttempts/maxVisibleTools/maxSkillTokens` 控制“多轮、repair、工具注入”成本。

### 系统子代理（Plan/Act/Answer 可拆分）

- **Execution Strategy 子代理（默认开启）**：在主循环前输出 `<execution_strategy>`，推荐 `plan_then_act` 或 `direct_tool_or_answer` 或 `answer_directly`，避免宿主侧做启发式判断（`xmlRuntime.executionStrategy.resolver`）。
- **Turn Directive 子代理（可选）**：输出 `<turn_directive>` 为下一轮收紧 `allowed_kinds`（例如明确只允许 `<answer>` 或只允许 `<tool_calls>`），把“下一步允许做什么”交给模型（`xmlRuntime.turnDirective`）。
- **Plan Prefill 子代理（可选）**：在复杂/高风险任务先自动产出一份短 `<plan>`（`xmlRuntime.executionStrategy.workflow.planPrefill`）。

### 运行时内核（XML 决策 + 多轮执行）

- **模式一等对象**：同一套 XML 合约覆盖 `<answer>/<ask_user>/<plan>/<tool_calls>`，普通回答也走 `<answer>`。
- **阶段化合约**：支持 `initial/after_plan/after_tool_results` 等 stage，每阶段只允许配置里声明的 root；拒绝“多 root 拼接”“混入非 XML 文本”。
- **类型化参数**：工具输入用 JSON Schema 定义；XML -> JS object 后做 schema 校验（required/类型/范围/extra fields）。
- **Repair 闭环**：校验失败回传 `<diagnostic>`（错误类型、指针定位、expected_output、可用 tool_signatures），要求模型只改坏掉的部分重新输出。
- **工具结果对齐**：用 `tool_call_id` 将 `<tool_results>` 精确映射回 `<tool_calls>`，避免“结果串台”。
- **并行工具（可选）**：工具声明 `contract.concurrency=parallel_safe` 且 `xmlRuntime.parallelToolCalls.enabled=true` 时，同一轮允许并行执行无依赖 calls。

### 动态上下文工程（渐进式披露）

- **可见工具集**：在 `search_only` 下，默认只暴露 `runtime.search_tools` 与 `alwaysVisibleTools`，其余工具在“未披露”状态不可直接调用。
- **逐轮披露签名**：模型先 `runtime.search_tools` 找到候选工具，宿主将命中工具加入“会话可见集”，并在下一轮注入这些工具的签名与用法（`visibleToolsContext.maxTools/maxSkillTokens`）。
- **避免工具爆炸**：把“全量工具说明”从初始化挪到按需注入，降低 token 成本与误选率。

### 上下文编排与会话一致性

- **上下文分片注册表**：场景上下文、memory bank、memory routing、tool exposure、MCP、execution strategy 都是独立 provider 生成的 fragment，不是手写字符串拼接。
- **按通道注入**：同一份结构化上下文可以区分注入到 `system` 或 `follow_up`，减少“首轮指令”和“工具结果回合”互相污染。
- **会话级工具快照**：`ToolProviderRegistry` 会按 `sessionId` 维护 binding snapshot，保证同一会话内工具目录与 skill 提示词解析是一致的。
- **共享状态可追踪**：scene session、bank session、visible tools、active bank/scene 都是显式状态，不需要靠模型自己从长聊天记录里反推。

### 工具与插件统一抽象

- **统一工具目录**：内置工具、进程插件（`plugins/*`）、MCP 发现工具都标准化成同一套“摘要 + 输入 schema + 合约 + intent guidance”。
- **契约化执行**：工具显式声明 `domain/category/concurrency/effects(reads/writes)/outputs`，宿主可据此做并发与安全边界控制。
- **类 TypeScript 入参签名**：运行时把 JSON Schema 渲染成 TypeScript 风格签名（required/optional 一眼可见），减少模型“猜字段/猜类型”。
- **MCP 不是孤立外挂**：MCP 侧的 tools/resources/prompts 会被发现、归一化并纳入统一上下文，不是简单“连上就扔给模型”。

### 空间数据库：Spatial IR / Scene Memory（可复现的空间与事件查询）

这一块不是“文本记忆”，而是结构化 Spatial IR + 运行时索引（scene 落盘到 `.memory/scenes/*.json`；session 落盘到 `.memory/sessions/*.json`；snapshot 落盘到 `.memory/snapshots/<sceneId>/*.json`），适合做确定性的空间检索与事件时间线查询。

- **导入/编译**：`scene.create_from_document` / `scene.import_svg` / `scene.create_from_event_flow` 将外部输入编译进 Spatial IR 并持久化。
- **增量事件写入**：`scene.append_events` 只更新事件时间线，不重建对象图。
- **结构化空间检索**：`scene.select_objects` 支持 reference/search/offset/point/neighbors 等模式，返回稳定 object ids 与命中理由。
- **时间线检索**：`scene.select_events` 按 scene 或 object 查询事件；`scene.describe_object` 聚合对象 profile + relations + 最近事件。
- **诊断/回放**：`scene.list_scenes` / `scene.get_stats` 检查“是否加载/规模/时间范围”；`scene.render_svg` 将 Spatial IR 投影回 SVG 便于回放。

### 结构化记忆：Memory Banks（可控、可检索、可链接）

- **默认库 + 自定义库**：`memory.list_banks` 查看内置分类库；`memory.define_bank` 在不改代码的情况下扩展分类体系（可带 routingProfile/aliases）。bank 落盘到 `.memory/banks/*.json`；session 落盘到 `.memory/bankSessions/*.json`；snapshot 落盘到 `.memory/bankSnapshots/<bankId>/*.json`。
- **结构化写入**：`memory.write_entry` 支持 `tags/entities/aliases/importance/links/source`，把“长期信息”从自由文本里抽离出来。
- **关系可遍历**：`memory.link_entries` 让 entry 之间形成显式图关系，后续可做 linked traversal。
- **多种检索模式**：`memory.search_entries` 支持 `hybrid/recent/linked`，并可配置 embedding + rerank（落盘缓存到 `.memory/bankEmbeddings/*.json`）。
- **精读与对齐**：`memory.read_entry` 返回 entry 详情 + 相关链接条目，避免“只给片段摘要”。

### 快照、回放与可调试性

- **写入可自动快照**：scene 与 memory 都支持 snapshot on write，适合做回放、审计、对比、失败复盘。
- **Repair 有诊断上下文**：runtime 不会只说“格式错了”，而是回传结构化 `<diagnostic>`，包含失败原因、定位和期望输出。
- **结果链条清晰**：tool_call_id、tool_results、follow-up instructions 都是显式协议，出错时可以快速定位是“决策错”“参数错”还是“工具执行错”。

### 检索组件：向量嵌入 + 重排序（可选，但可插拔）

- **工具检索（runtime.search_tools）**：ToolSearchEngineV1 支持 embedding 检索、候选截断、rerank 重排、embedding cache（`.memory/toolSearch/toolEmbeddings.json`）。
- **记忆检索（memory.search_entries hybrid）**：MemorySearchEngineV1 支持 embedding 检索 + rerank（可选）。
- **重要原则**：检索分数只用于“检索输出排序”，宿主不拿分数替模型做路由；最终仍由模型通过 `<tool_calls>` 做选择。

### 提示词系统（全模板化，便于演进）

- 所有系统提示词/repair hint 都由 `PromptManifest.json + Template.md.liquid` 渲染，支持 partials 与严格变量校验（缺变量直接 fail fast）。
- 这让“策略与文案”可在不改代码的情况下迭代，避免把长指令硬编码在 JS 里。

### 产物与输出治理

- **插件不能随便吐文件**：artifact kind、maxCount、namespace 都要先在 `plugin.json` 声明，运行时会校验返回结果是否越界。
- **统一 URL 出口**：artifact 会写入 `.outputs/`，同时生成 record 和本地 HTTP URL；上层系统消费的是 URL，而不是脆弱的本地路径。
- **元数据完整**：artifact record 会保留 kind、mime、label、size、pluginName、createdAt、storage 信息，便于追踪和复用。

## 运行方式（Quickstart）

1. 安装依赖

```bash
pnpm install
```

2. 配置运行时（本地）

- 复制 [`config.example.yaml`](./config.example.yaml) 为 `config.yaml`
- 填写 `openai.apiKey/baseURL/model`（OpenAI 兼容接口即可）
- `config.yaml` 已在 `.gitignore` 中忽略，避免把密钥提交到仓库

3. 运行 agent

```bash
npm run agent -- "把 hello 变成大写"
```

4. 可选：启动本地 artifacts 代理服务

```bash
npm run serve:outputs
```

## 运行时协议（模型输出契约）

模型每一轮必须输出且只能输出一个根节点：

**回答**
```xml
<answer>
  <content>给用户的最终回复文本。</content>
</answer>
```

**澄清用户**
```xml
<ask_user>
  <question>需要用户补充的一个关键信息是什么？</question>
  <reason>为什么必须问这个问题才能继续。</reason>
  <missing_inputs>
    <item>bankId</item>
  </missing_inputs>
  <options>
    <item>project</item>
    <item>daily_log</item>
  </options>
  <answer_format>回复一个 bankId。</answer_format>
</ask_user>
```

**计划（可选）**
```xml
<plan>
  <summary>简短计划摘要。</summary>
  <steps>
    <item>最小可执行步骤 1。</item>
    <item>最小可执行步骤 2。</item>
  </steps>
  <candidate_tools>
    <item>scene.list_scenes</item>
  </candidate_tools>
  <completion_criteria>完成的可验证标准。</completion_criteria>
</plan>
```

**工具调用**
```xml
<tool_calls>
  <tool_call tool="scene.list_scenes" id="call_scene_list_01">
    <arguments>
      <sessionId>default</sessionId>
    </arguments>
  </tool_call>
</tool_calls>
```

工具执行后，宿主会回传：

```xml
<tool_results>
  <tool_result tool_call_id="call_scene_list_01" tool="scene.list_scenes" status="success">
    <outputs>...</outputs>
  </tool_result>
</tool_results>
```

然后模型继续选择输出 `<answer>/<ask_user>/<tool_calls>`（或在允许的阶段输出 `<plan>`）。

参数类型说明：XML 参数值都是文本节点；运行时会基于工具的 JSON Schema 做类型校验与必要的类型 coercion（例如 schema 要求 integer 时，`<maxResults>3</maxResults>` 会被当作整数处理）。不需要 `<number>`/`<boolean>` 之类额外包装标签。

## 工具如何“被模型知道”

默认示例配置推荐先用 `xmlRuntime.progressiveDisclosure.mode=full` 跑通主流程；当工具量变大时再切到 `search_only`：

- `full`：在 system prompt 中直接注入可见工具签名，适合工具数量较少或你暂时不想接 embedding 服务。
- `search_only`：初始只暴露 `runtime.search_tools`，模型先发现能力，再由宿主逐轮注入签名。

注意：`search_only` 依赖 `runtime.search_tools`，它需要启用 `xmlRuntime.toolSearch.v1.embeddings.enabled=true` 并配置可用的 embedding 服务；否则请保持 `mode=full` 或关闭 progressive disclosure。

## 向量嵌入与重排序（是否使用取决于配置）

本项目里，向量/重排用于“检索型能力”内部（例如 `runtime.search_tools`、`memory.search_entries` 的 hybrid），宿主不拿分数替模型做路由。

开关位置：

- 工具检索：`xmlRuntime.toolSearch.v1.embeddings.enabled` 与 `xmlRuntime.toolSearch.v1.rerank.enabled`
- 记忆检索：`memory.search.v1.embeddings.enabled` 与 `memory.search.v1.rerank.enabled`

默认示例配置里都是 `enabled: false`。若要启用，请配置 `apiKey/baseURL/model` 等参数，并提供可用的 OpenAI 兼容服务端点。

## 插件系统与 artifacts

- 每个插件位于 `plugins/<name>/`，用 `plugin.json` 声明输入/输出 schema、执行方式、artifact 策略与 skill 提示词。
- 运行时把 artifact 统一写入 `.outputs/`，并通过本地 server 以 `http://127.0.0.1:<port>/artifacts/<id>.<ext>` 访问。

## 目录结构

```text
src/
  aiRuntime/        OpenAI 兼容 chat client + 主运行时
  mcp/              MCP server/session/transport/discovery（可选）
  outputServer/      本地 artifacts 代理服务
  pluginRegistry/    进程插件注册与执行
  runtimeKernel/    决策阶段、XML 校验、repair、上下文注入策略
  runtimeTools/      内置工具（scene/memory）
  toolProviders/     工具 provider 适配层（builtin/plugin/mcp）
  xmlBaseline/      XML 解析、归一化、schema 校验、diagnostic 输出
  jsonSchema/        JSON Schema 编译与 TS-like 签名渲染
  memoryBanks/      结构化 memory bank（含向量检索可选）
  shared/            配置/文件系统/时间等公共模块
  spatialMemory/    场景/空间 IR 与检索工具
  prompts/          Manifest + Liquid 模板的统一提示词系统
plugins/            进程插件（可产出 artifacts）
tests/              单元测试（Node 直接执行）
config.example.yaml 示例配置（可提交）
config.yaml         本地配置（已忽略，不要提交）
```

## 开发与测试

```bash
npm run check
npm test
```

说明：在某些受限环境下，进程插件测试可能会因为 `spawn EPERM` 失败（与系统权限/沙箱有关），不影响核心 XML 运行时逻辑。
