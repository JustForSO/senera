# XML 工具运行时基线（XML Skill Runtime Baseline）

这是一个面向大模型的本地“工具编排运行时”：模型用 **纯 XML** 输出下一步动作（`<answer>/<ask_user>/<plan>/<tool_calls>`），宿主只负责 **解析、校验、执行、回传 tool_results、失败则驱动 repair**，避免在宿主侧写一堆启发式路由与硬编码规则。

## 你能用它做什么

- 把自然语言请求稳定地转换成可执行的 XML 工具调用。
- 在工具/插件规模很大时，通过“渐进式披露”避免工具爆炸，让模型先用 `runtime.search_tools` 找到合适工具，再注入签名后执行。
- 对模型输出做强校验（XML 合约 + JSON Schema 参数校验），失败时用 `<diagnostic>` 引导模型最小改动修复。
- 统一接入：内置工具（scene/memory/runtime）、进程插件（plugins/*）、以及 MCP（可选）。
- 产物（SVG/图片等）统一落盘到 `.outputs/` 并通过本地 HTTP 代理可访问。

## 核心优势（为什么这套方案更稳）

- **XML-first，模式一等对象**：普通回答也走 `<answer>`，不靠“没解析到 XML 就当文本”的兜底逻辑。
- **强结构约束 + 自修复闭环**：解析失败、合约不匹配、schema 不通过都会触发 repair，直到输出符合契约或达到最大尝试次数。
- **强类型参数**：每个工具的输入由 JSON Schema 定义，运行时会生成 TypeScript-like 签名注入给模型，减少“参数猜测”。
- **渐进式工具披露**：默认只暴露搜索工具，模型先检索再执行，显著降低 token 与误选工具概率。
- **可并行 tool calls**：工具声明 `contract.concurrency=parallel_safe` 时，同轮可并行执行，降低整体延迟。
- **可插拔扩展面**：工具提供者、插件执行、MCP 发现、向量检索与 rerank 都是可替换模块。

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
    <item>runtime.search_tools</item>
  </candidate_tools>
  <completion_criteria>完成的可验证标准。</completion_criteria>
</plan>
```

**工具调用**
```xml
<tool_calls>
  <tool_call tool="runtime.search_tools" id="call_search01">
    <arguments>
      <query>scene.select_objects</query>
      <maxResults>3</maxResults>
    </arguments>
  </tool_call>
</tool_calls>
```

工具执行后，宿主会回传：

```xml
<tool_results>
  <tool_result tool_call_id="call_search01" tool="runtime.search_tools" status="success">
    <outputs>...</outputs>
  </tool_result>
</tool_results>
```

然后模型继续选择输出 `<answer>/<ask_user>/<tool_calls>`（或在允许的阶段输出 `<plan>`）。

## 工具如何“被模型知道”

默认启用 `xmlRuntime.progressiveDisclosure.mode=search_only`：

- 初始只暴露 `runtime.search_tools`（以及 `alwaysVisibleTools`）。
- 模型需要更多能力时先调用 `runtime.search_tools`，宿主将命中的工具加入“本会话可见工具集”。
- 下一轮通过 `# Visible Tools` 系统消息把这些可见工具的 **签名与用法** 注入给模型，再让模型输出 `<tool_calls>`。

## 向量嵌入与重排序（是否使用取决于配置）

本项目里，向量/重排用于“检索型能力”内部（例如 `runtime.search_tools`、`memory.search_entries` 的 hybrid），宿主不拿分数替模型做路由。

开关位置：

- 工具检索：`xmlRuntime.toolSearch.v1.embeddings.enabled` 与 `xmlRuntime.toolSearch.v1.rerank.enabled`
- 记忆检索：`memory.search.v1.embeddings.enabled` 与 `memory.search.v1.rerank.enabled`

默认示例配置里都是 `enabled: false`。若要启用，请配置 `apiKey/baseURL/model` 等参数，并提供可用的 OpenAI 兼容服务端点。

## 插件系统与 artifacts

- 每个插件位于 `plugins/<name>/`，用 `plugin.json` 声明输入/输出 schema、执行方式、artifact 策略与 skill prompt。
- 运行时把 artifact 统一写入 `.outputs/`，并通过本地 server 以 `http://127.0.0.1:<port>/artifacts/<id>.<ext>` 访问。

## 目录结构

```text
src/
  aiRuntime/        OpenAI 兼容 chat client + 主运行时
  runtimeKernel/    决策阶段、XML 校验、repair、上下文注入策略
  xmlBaseline/      XML 解析、归一化、schema 校验、diagnostic 输出
  memoryBanks/      结构化 memory bank（含向量检索可选）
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

## 上传到 GitHub（建议做法）

- 提交 `package.json` 与锁文件（`pnpm-lock.yaml` 或 `package-lock.json`，二选一）。
- 不要提交 `node_modules/`、`.outputs/`、`.memory/`、`.temp/`、以及 `config.yaml`（本仓库已通过 `.gitignore` 处理）。

