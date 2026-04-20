import assert from "node:assert/strict";
import { rm } from "node:fs/promises";
import { resolve } from "node:path";

import { XmlSkillRuntime, loadRuntimeConfig } from "../src/index.js";
import { asArray, parseXmlRoot } from "./helpers/XmlTestUtils.js";

const projectRoot = process.cwd();
const FakeOutputServer = {
  origin: "http://127.0.0.1:4310",
  routePath: "/artifacts"
};

function createEmptyPluginRegistry() {
  return {
    runtimeContext: {
      timeZone: "Asia/Shanghai",
      outputServer: FakeOutputServer
    },
    list() {
      return [];
    },
    get(name) {
      throw new Error(`Unknown plugin "${name}".`);
    }
  };
}

function createFakeEchoToolCatalog() {
  const textEchoTool = {
    name: "text.echo",
    inputSchema: {
      type: "object",
      properties: {
        text: { type: "string", minLength: 1 },
        style: {
          type: "string",
          enum: ["upper", "lower", "identity"]
        }
      },
      required: ["text", "style"],
      additionalProperties: false
    },
    summary: {
      name: "text.echo",
      title: "Echo Text",
      description: "Echo text in a deterministic style for hermetic runtime tests.",
      source: "builtin",
      groupId: "test_tools",
      groupTitle: "Test Tools",
      groupDescription: "Hermetic test tools used by runtime unit tests.",
      requiredInputs: ["text", "style"],
      optionalInputs: [],
      intent: {
        labels: ["text.echo", "Echo Text"],
        verbs: ["echo", "transform"],
        subjects: ["text"],
        domains: ["text", "testing"],
        scenarios: ["Apply a deterministic text transformation in hermetic tests."],
        operations: ["transform"],
        stateScopes: ["generic"],
        summary: "operations transform; state generic; subjects text",
        lines: ["Intent operations: transform."]
      },
      whenToUse: ["Use when a deterministic text transformation is required."],
      whenNotToUse: [],
      successCriteria: ["Returns schema-valid transformed text."],
      artifacts: {
        enabled: false,
        allowedKinds: [],
        maxCount: null,
        summary: "No artifacts."
      }
    },
    async execute(input) {
      const transformed = input.style === "upper"
        ? input.text.toUpperCase()
        : input.style === "lower"
          ? input.text.toLowerCase()
          : input.text;
      return {
        summary: `Echoed text with ${input.style} style.`,
        outputs: {
          renderedText: `[echo] ${transformed}`,
          style: input.style,
          length: `[echo] ${transformed}`.length
        },
        artifacts: []
      };
    }
  };
  const tools = new Map([[textEchoTool.name, textEchoTool]]);

  return {
    list() {
      return [...tools.values()].map((tool) => tool.summary);
    },
    get(name) {
      const tool = tools.get(name);
      if (!tool) {
        throw new Error(`Unknown tool "${name}".`);
      }
      return tool;
    },
    async execute(name, input) {
      return this.get(name).execute(input);
    },
    async buildSystemPromptContext(options = {}) {
      const toolGroups = [
        {
          id: "test_tools",
          title: "Test Tools",
          description: "Hermetic test tools used by runtime unit tests.",
          source: "builtin",
          order: 1,
          tools: this.list()
        }
      ];

      return {
        timeZone: "Asia/Shanghai",
        outputServer: FakeOutputServer,
        tools: this.list(),
        toolGroups,
        candidateToolSkills: [],
        candidateToolSkillGroups: [],
        memorySummary: "No shared structured memory is active in this hermetic test.",
        activeSessionId: options.sessionId ?? "default",
        mcpContext: {
          enabled: false,
          serverCount: 0,
          servers: [],
          summary: "No MCP servers are connected."
        },
        executionStrategy: {
          recommendedMode: "direct_tool_or_answer",
          complexity: "low",
          riskLevel: "low",
          reasons: [],
          summary: "Recommended execution mode: direct_tool_or_answer. Complexity: low. Risk: low."
        }
      };
    },
    async buildSceneContextXml() {
      return "<scene_context><summary>No shared scene context is active in this hermetic test.</summary></scene_context>";
    },
    async buildSharedContextXml() {
      return [
        "<shared_context>",
        "  <scene_context><summary>No shared scene context is active in this hermetic test.</summary></scene_context>",
        "  <memory_bank_context><summary>No shared memory-bank context is active in this hermetic test.</summary></memory_bank_context>",
        "  <tool_exposure_context><summary>No prioritized tools were inferred from the current request.</summary><prioritized_tools /></tool_exposure_context>",
        "  <execution_strategy_context><summary>Recommended execution mode: direct_tool_or_answer. Complexity: low. Risk: low.</summary><recommended_mode>direct_tool_or_answer</recommended_mode><complexity>low</complexity><risk_level>low</risk_level><reasons /></execution_strategy_context>",
        "</shared_context>"
      ].join("\n");
    }
  };
}

class FakeChatClient {
  constructor(responses) {
    this.responses = [...responses];
    this.calls = [];
  }

  async generateText(options) {
    const response = isExecutionStrategyPhase(options.phase)
      ? createDefaultExecutionStrategyResponse()
      : this.responses.shift();
    if (!response) {
      throw new Error("No fake model response remaining.");
    }

    this.calls.push({
      messages: structuredClone(options.messages),
      phase: options.phase ?? null,
      model: options.model ?? null,
      temperature: options.temperature ?? null,
      maxOutputTokens: options.maxOutputTokens ?? null
    });

    options.onEvent?.({
      type: "stream.started",
      request: {
        model: options.model ?? "fake-model",
        temperature: options.temperature ?? 0.4,
        maxOutputTokens: options.maxOutputTokens ?? null,
        messageCount: options.messages.length
      }
    });

    let text = "";
    const chunks = response.chunks ?? [response.text];
    for (let index = 0; index < chunks.length; index += 1) {
      text += chunks[index];
      options.onEvent?.({
        type: "stream.delta",
        delta: chunks[index],
        text,
        chunkIndex: index + 1,
        chunk: null
      });
    }

    const result = {
      text: response.text,
      chunkCount: chunks.length,
      finishReason: "stop",
      request: {
        model: options.model ?? "fake-model",
        temperature: options.temperature ?? 0.4,
        maxOutputTokens: options.maxOutputTokens ?? null,
        messageCount: options.messages.length
      }
    };

    options.onEvent?.({
      type: "stream.completed",
      ...result
    });

    return result;
  }
}

function isExecutionStrategyPhase(phase) {
  return typeof phase === "string" && phase.startsWith("execution_strategy");
}

function createDefaultExecutionStrategyResponse() {
  return {
    text: [
      "<execution_strategy>",
      "  <recommended_mode>direct_tool_or_answer</recommended_mode>",
      "  <complexity>low</complexity>",
      "  <risk_level>low</risk_level>",
      "  <reasons>",
      "    <item>The request looks like a direct action or direct answer path.</item>",
      "  </reasons>",
      "</execution_strategy>"
    ].join("\n")
  };
}

function findLastCallByPhase(calls, phasePrefix) {
  const items = Array.isArray(calls) ? calls : [];
  for (let index = items.length - 1; index >= 0; index -= 1) {
    const phase = items[index]?.phase ?? "";
    if (typeof phase === "string" && phase.startsWith(phasePrefix)) {
      return items[index];
    }
  }
  return null;
}

function findLastCallWithUserXmlRoot(calls, rootName) {
  const items = Array.isArray(calls) ? calls : [];
  const needle = typeof rootName === "string" && rootName.length > 0
    ? `<${rootName}`
    : "";
  if (needle.length === 0) {
    return null;
  }

  for (let index = items.length - 1; index >= 0; index -= 1) {
    const content = items[index]?.messages?.at(-1)?.content ?? "";
    if (typeof content === "string" && content.includes(needle)) {
      return items[index];
    }
  }

  return null;
}

async function runCase(name, fn) {
  try {
    await fn();
    console.log(`PASS ${name}`);
  } catch (error) {
    console.error(`FAIL ${name}`);
    throw error;
  }
}

await runCase("returns an answer when the model emits answer XML", async () => {
  const fakeChatClient = new FakeChatClient([
    {
      text: [
        "<answer>",
        "  <content>这是直接回答。</content>",
        "</answer>"
      ].join("\n"),
      chunks: [
        "<answer>\n  <content>这是",
        "直接回答。</content>\n</answer>"
      ]
    }
  ]);
  const runtime = await XmlSkillRuntime.create({
    projectRoot,
    chatClient: fakeChatClient,
    pluginRegistry: createEmptyPluginRegistry(),
    toolCatalog: createFakeEchoToolCatalog()
  });
  const events = [];

  const result = await runtime.run("你好", {
    onEvent: (event) => events.push(event)
  });

  assert.equal(result.mode, "answer");
  assert.equal(result.answer, "这是直接回答。");
  assert.deepEqual(result.toolCalls, []);
  assert.deepEqual(result.toolResults, []);
  assert.equal(fakeChatClient.calls.length, 1);
  assert.equal(events.filter((event) => event.type === "stream.delta").length, 2);
});

await runCase("returns a structured ask-user result when the model needs clarification", async () => {
  const fakeChatClient = new FakeChatClient([
    {
      text: [
        "<ask_user>",
        "  <question>Which bank should I use?</question>",
        "  <reason>The next tool call requires bankId.</reason>",
        "  <missing_inputs><item>bankId</item></missing_inputs>",
        "  <options><item>project</item><item>scratch</item></options>",
        "  <answer_format>Reply with one bank id.</answer_format>",
        "</ask_user>"
      ].join("\n")
    }
  ]);
  const runtime = await XmlSkillRuntime.create({
    projectRoot,
    chatClient: fakeChatClient,
    pluginRegistry: createEmptyPluginRegistry(),
    toolCatalog: createFakeEchoToolCatalog()
  });

  const result = await runtime.run("需要写入记忆，但你先问我 bankId", {
    onEvent: () => {}
  });

  assert.equal(result.mode, "ask_user");
  assert.equal(result.question, "Which bank should I use?");
  assert.equal(result.askUser?.reason, "The next tool call requires bankId.");
  assert.deepEqual(result.askUser?.missingInputs, ["bankId"]);
  assert.deepEqual(result.askUser?.options, ["project", "scratch"]);
  assert.deepEqual(result.toolCalls, []);
  assert.deepEqual(result.toolResults, []);
});

await runCase("repairs invalid tool-call XML, executes multiple tool calls, and returns matching tool_results XML", async () => {
  const fakeChatClient = new FakeChatClient([
    {
      text: [
        "<tool_calls>",
        "  <tool_call tool=\"text.echo\">",
        "    <arguments>",
        "      <style>bad</style>",
        "    </arguments>",
        "  </tool_call>",
        "</tool_calls>"
      ].join("\n"),
      chunks: [
        "<tool_calls>",
        "\n  <tool_call tool=\"text.echo\">",
        "\n    <arguments>\n      <style>bad</style>\n    </arguments>\n  </tool_call>\n</tool_calls>"
      ]
    },
    {
      text: [
        "<tool_calls>",
        "  <tool_call tool=\"text.echo\" id=\"call_echo01\">",
        "    <arguments>",
        "      <text>hello</text>",
        "      <style>upper</style>",
        "    </arguments>",
        "  </tool_call>",
        "  <tool_call tool=\"text.echo\" id=\"call_echo02\">",
        "    <arguments>",
        "      <text>BYE</text>",
        "      <style>lower</style>",
        "    </arguments>",
        "  </tool_call>",
        "</tool_calls>"
      ].join("\n"),
      chunks: [
        "<tool_calls>\n  <tool_call tool=\"text.echo\" id=\"call_echo01\">",
        "\n    <arguments>\n      <text>hello</text>\n      <style>upper</style>\n    </arguments>\n  </tool_call>",
        "\n  <tool_call tool=\"text.echo\" id=\"call_echo02\">\n    <arguments>\n      <text>BYE</text>\n      <style>lower</style>\n    </arguments>\n  </tool_call>\n</tool_calls>"
      ]
    },
    {
      text: [
        "<answer>",
        "  <content>已经处理好了，结果分别是 HELLO 和 bye。</content>",
        "</answer>"
      ].join("\n"),
      chunks: [
        "<answer>\n  <content>已经处理好了，",
        "结果分别是 HELLO 和 bye。</content>\n</answer>"
      ]
    }
  ]);
  const runtime = await XmlSkillRuntime.create({
    projectRoot,
    chatClient: fakeChatClient,
    pluginRegistry: createEmptyPluginRegistry(),
    toolCatalog: createFakeEchoToolCatalog()
  });

  const result = await runtime.run("把 hello 变成大写，再把 BYE 变成小写", {
    onEvent: () => {}
  });

  assert.equal(result.mode, "tool");
  assert.equal(result.answer, "已经处理好了，结果分别是 HELLO 和 bye。");
  assert.equal(result.toolCalls.length, 2);
  assert.deepEqual(
    result.toolCalls.map((item) => ({ tool: item.tool, callId: item.callId, round: item.round })),
    [
      { tool: "text.echo", callId: "call_echo01", round: 1 },
      { tool: "text.echo", callId: "call_echo02", round: 1 }
    ]
  );
  assert.equal(result.toolResults.length, 2);
  assert.deepEqual(
    result.toolResults.map((item) => ({ toolCallId: item.toolCallId, status: item.status, round: item.round })),
    [
      { toolCallId: "call_echo01", status: "success", round: 1 },
      { toolCallId: "call_echo02", status: "success", round: 1 }
    ]
  );
  assert.equal(result.toolResults[0].result.outputs.renderedText, "[echo] HELLO");
  assert.equal(result.toolResults[1].result.outputs.renderedText, "[echo] bye");
  const diagnosticCall = findLastCallWithUserXmlRoot(fakeChatClient.calls, "diagnostic")
    ?? findLastCallByPhase(fakeChatClient.calls, "repair_1")
    ?? fakeChatClient.calls.at(-1);
  const diagnostic = parseXmlRoot(diagnosticCall?.messages.at(-1)?.content ?? "", "diagnostic", {
    projectRoot
  });
  const diagnosticIssues = asArray(diagnostic.issues?.issue);
  assert.ok(diagnosticIssues.some((issue) => String(issue["@_path"] ?? "").includes("/arguments/text")));
  const followUpCall = findLastCallWithUserXmlRoot(fakeChatClient.calls, "runtime_follow_up")
    ?? findLastCallByPhase(fakeChatClient.calls, "decision")
    ?? fakeChatClient.calls.at(-1);
  const followUp = parseXmlRoot(followUpCall?.messages.at(-1)?.content ?? "", "runtime_follow_up", {
    projectRoot
  });
  const toolResults = asArray(followUp.tool_results?.tool_result);
  assert.equal(toolResults.length, 2);
  assert.equal(toolResults[0]?.["@_tool_call_id"], "call_echo01");
  assert.equal(toolResults[1]?.["@_tool_call_id"], "call_echo02");
  assert.ok(followUp.shared_context?.scene_context);
  assert.ok(followUp.shared_context?.memory_bank_context);
  assert.ok(followUp.shared_context?.tool_exposure_context);
});

await runCase("executes built-in scene tools and injects shared scene_context into the follow-up turn", async () => {
  const memoryDir = ".memory/testXmlSkillRuntime";
  const absoluteMemoryDir = resolve(projectRoot, memoryDir);
  await rm(absoluteMemoryDir, { recursive: true, force: true });

  try {
    const fakeChatClient = new FakeChatClient([
      {
        text: [
          "<tool_calls>",
          "  <tool_call tool=\"runtime.search_tools\" id=\"call_search01\">",
          "    <arguments>",
          "      <query>scene.create_from_event_flow</query>",
          "      <maxResults>1</maxResults>",
          "    </arguments>",
          "  </tool_call>",
          "</tool_calls>"
        ].join("\n")
      },
      {
        text: [
          "<tool_calls>",
          "  <tool_call tool=\"scene.create_from_event_flow\" id=\"call_scene01\">",
          "    <arguments>",
          "      <sceneId>RuntimeFlow</sceneId>",
          "      <records>",
          "        <item>",
          "          <time>2026-04-01T09:00:00Z</time>",
          "          <subject>UserA</subject>",
          "          <action>triggers</action>",
          "          <object>CommandX</object>",
          "        </item>",
          "        <item>",
          "          <time>2026-04-01T09:00:01Z</time>",
          "          <subject>ModuleB</subject>",
          "          <action>requests</action>",
          "          <object>ServiceC</object>",
          "        </item>",
          "      </records>",
          "    </arguments>",
          "  </tool_call>",
          "</tool_calls>"
        ].join("\n")
      },
      {
        text: [
          "<answer>",
          "  <content>RuntimeFlow 已经进入共享结构记忆，可以继续做后续查询。</content>",
          "</answer>"
        ].join("\n"),
        chunks: [
          "<answer>\n  <content>RuntimeFlow 已经进入共享结构记忆，",
          "可以继续做后续查询。</content>\n</answer>"
        ]
      }
    ]);
    const baseRuntimeConfig = loadRuntimeConfig(projectRoot);
    const runtime = await XmlSkillRuntime.create({
      projectRoot,
      chatClient: fakeChatClient,
      runtimeConfig: {
        ...baseRuntimeConfig,
        memory: {
          dir: memoryDir,
          defaultSessionId: "runtime-test-session",
          snapshots: false
        },
        xmlRuntime: {
          ...baseRuntimeConfig.xmlRuntime,
          toolSearch: {
            ...baseRuntimeConfig.xmlRuntime.toolSearch,
            v1: {
              ...baseRuntimeConfig.xmlRuntime.toolSearch?.v1,
              embeddings: {
                ...baseRuntimeConfig.xmlRuntime.toolSearch?.v1?.embeddings,
                enabled: true,
                model: "fake-embed-1",
                batchSize: 16,
                cache: { enabled: false }
              },
              rerank: {
                ...baseRuntimeConfig.xmlRuntime.toolSearch?.v1?.rerank,
                enabled: false
              }
            }
          }
        }
      },
      toolSearchEmbeddingsClient: createFakeToolSearchEmbeddingsClient(),
      toolSearchEmbeddingsRepository: createInMemoryToolEmbeddingsRepository()
    });

    const result = await runtime.run("把这个事件流编译成共享场景", {
      sessionId: "runtime-test-session"
    });

    assert.equal(result.mode, "tool");
    assert.equal(result.toolCalls[0]?.tool, "runtime.search_tools");
    assert.equal(result.toolCalls[1]?.tool, "scene.create_from_event_flow");
    assert.equal(result.toolResults.at(-1)?.status, "success");
    assert.equal(result.toolResults.at(-1)?.result.outputs.sceneId, "RuntimeFlow");
    const followUpCall = findLastCallWithUserXmlRoot(fakeChatClient.calls, "runtime_follow_up")
      ?? findLastCallByPhase(fakeChatClient.calls, "decision")
      ?? fakeChatClient.calls.at(-1);
    const followUp = parseXmlRoot(followUpCall?.messages.at(-1)?.content ?? "", "runtime_follow_up", {
      projectRoot
    });
    assert.equal(followUp.shared_context?.scene_context?.session?.active_scene_id, "RuntimeFlow");
    assert.ok(followUp.shared_context?.memory_bank_context);
    assert.equal(followUp.shared_context?.tool_exposure_context ?? null, null);
    assert.equal(asArray(followUp.tool_results?.tool_result)[0]?.outputs?.sceneId, "RuntimeFlow");
  } finally {
    await rm(absoluteMemoryDir, { recursive: true, force: true });
  }
});

await runCase("executes built-in memory tools and injects shared memory_bank_context into the follow-up turn", async () => {
  const memoryDir = ".memory/testXmlSkillRuntimeMemory";
  const absoluteMemoryDir = resolve(projectRoot, memoryDir);
  await rm(absoluteMemoryDir, { recursive: true, force: true });

  try {
    const fakeChatClient = new FakeChatClient([
      {
        text: [
          "<tool_calls>",
          "  <tool_call tool=\"runtime.search_tools\" id=\"call_search02\">",
          "    <arguments>",
          "      <query>memory.write_entry</query>",
          "      <maxResults>1</maxResults>",
          "    </arguments>",
          "  </tool_call>",
          "</tool_calls>"
        ].join("\n")
      },
      {
        text: [
          "<tool_calls>",
          "  <tool_call tool=\"memory.write_entry\" id=\"call_memory01\">",
          "    <arguments>",
          "      <bankId>project</bankId>",
          "      <title>Structured memory routing</title>",
          "      <summary>Use memory.* classified banks instead of legacy free-form scene query paths.</summary>",
          "      <tags>",
          "        <item>memory</item>",
          "        <item>architecture</item>",
          "      </tags>",
          "      <entities>",
          "        <item>XmlSkillRuntime</item>",
          "      </entities>",
          "      <importance>5</importance>",
          "    </arguments>",
          "  </tool_call>",
          "</tool_calls>"
        ].join("\n")
      },
      {
        text: [
          "<answer>",
          "  <content>项目级结构记忆已经写入共享 memory bank。</content>",
          "</answer>"
        ].join("\n"),
        chunks: [
          "<answer>\n  <content>项目级结构记忆已经写入",
          "共享 memory bank。</content>\n</answer>"
        ]
      }
    ]);
    const baseRuntimeConfig = loadRuntimeConfig(projectRoot);
    const runtime = await XmlSkillRuntime.create({
      projectRoot,
      chatClient: fakeChatClient,
      runtimeConfig: {
        ...baseRuntimeConfig,
        memory: {
          dir: memoryDir,
          defaultSessionId: "runtime-memory-session",
          snapshots: false
        },
        xmlRuntime: {
          ...baseRuntimeConfig.xmlRuntime,
          toolSearch: {
            ...baseRuntimeConfig.xmlRuntime.toolSearch,
            v1: {
              ...baseRuntimeConfig.xmlRuntime.toolSearch?.v1,
              embeddings: {
                ...baseRuntimeConfig.xmlRuntime.toolSearch?.v1?.embeddings,
                enabled: true,
                model: "fake-embed-1",
                batchSize: 16,
                cache: { enabled: false }
              },
              rerank: {
                ...baseRuntimeConfig.xmlRuntime.toolSearch?.v1?.rerank,
                enabled: false
              }
            }
          }
        }
      },
      toolSearchEmbeddingsClient: createFakeToolSearchEmbeddingsClient(),
      toolSearchEmbeddingsRepository: createInMemoryToolEmbeddingsRepository()
    });

    const result = await runtime.run("把当前框架的结构化记忆路由记住", {
      sessionId: "runtime-memory-session"
    });

    assert.equal(result.mode, "tool");
    assert.equal(result.toolCalls[0]?.tool, "runtime.search_tools");
    assert.equal(result.toolCalls[1]?.tool, "memory.write_entry");
    assert.equal(result.toolResults.at(-1)?.status, "success");
    assert.equal(result.toolResults.at(-1)?.result.outputs.bank.bankId, "project");
    const followUpCall = findLastCallWithUserXmlRoot(fakeChatClient.calls, "runtime_follow_up")
      ?? findLastCallByPhase(fakeChatClient.calls, "decision")
      ?? fakeChatClient.calls.at(-1);
    const followUp = parseXmlRoot(followUpCall?.messages.at(-1)?.content ?? "", "runtime_follow_up", {
      projectRoot
    });
    assert.ok(followUp.shared_context?.scene_context);
    assert.equal(followUp.shared_context?.memory_bank_context?.session?.active_bank_id, "project");
    assert.equal(followUp.shared_context?.memory_routing_context ?? null, null);
    assert.equal(followUp.shared_context?.tool_exposure_context ?? null, null);
    assert.equal(asArray(followUp.tool_results?.tool_result)[0]?.outputs?.entry?.title, "Structured memory routing");
  } finally {
    await rm(absoluteMemoryDir, { recursive: true, force: true });
  }
});

await runCase("accepts a planning round before tool execution and answer synthesis", async () => {
  const fakeChatClient = new FakeChatClient([
    {
      text: [
        "<plan>",
        "  <summary>Inspect the request, call the echo tool, then answer.</summary>",
        "  <steps>",
        "    <item>Call the echo tool with the required style.</item>",
        "  </steps>",
        "  <candidate_tools>",
        "    <item>text.echo</item>",
        "  </candidate_tools>",
        "  <completion_criteria>Return the transformed text to the user.</completion_criteria>",
        "</plan>"
      ].join("\n")
    },
    {
      text: [
        "<tool_calls>",
        "  <tool_call tool=\"text.echo\" id=\"call_echo99\">",
        "    <arguments>",
        "      <text>hello</text>",
        "      <style>upper</style>",
        "    </arguments>",
        "  </tool_call>",
        "</tool_calls>"
      ].join("\n")
    },
    {
      text: [
        "<answer>",
        "  <content>最终结果是 HELLO。</content>",
        "</answer>"
      ].join("\n"),
      chunks: [
        "<answer>\n  <content>最终结果是 ",
        "HELLO。</content>\n</answer>"
      ]
    }
  ]);
  const runtime = await XmlSkillRuntime.create({
    projectRoot,
    chatClient: fakeChatClient,
    pluginRegistry: createEmptyPluginRegistry(),
    toolCatalog: createFakeEchoToolCatalog()
  });

  const result = await runtime.run("先想一下再把 hello 变成大写", {
    onEvent: () => {}
  });

  assert.equal(result.mode, "tool");
  assert.equal(result.answer, "最终结果是 HELLO。");
  assert.equal(result.plans.length, 1);
  assert.equal(result.plans[0]?.summary, "Inspect the request, call the echo tool, then answer.");
  assert.equal(result.toolCalls[0]?.callId, "call_echo99");
  const planningFollowUpCall = findLastCallWithUserXmlRoot(fakeChatClient.calls, "runtime_plan_follow_up")
    ?? findLastCallByPhase(fakeChatClient.calls, "decision")
    ?? fakeChatClient.calls.at(-1);
  const planningFollowUp = parseXmlRoot(planningFollowUpCall?.messages.at(-1)?.content ?? "", "runtime_plan_follow_up", {
    projectRoot
  });
  assert.equal(planningFollowUp.plan?.summary, "Inspect the request, call the echo tool, then answer.");
  assert.ok(planningFollowUp.shared_context?.execution_strategy_context);
});

await runCase("supports plan-prefill sub-agent: prefill plan -> runtime_plan_follow_up -> continue at after_plan stage", async () => {
  const fakeChatClient = new FakeChatClient([
    {
      text: [
        "<plan>",
        "  <summary>Prefill: decide next action safely.</summary>",
        "  <steps>",
        "    <item>Confirm the intent and choose the smallest next step.</item>",
        "  </steps>",
        "  <candidate_tools />",
        "  <completion_criteria>The runtime can begin execution from the smallest next step.</completion_criteria>",
        "</plan>"
      ].join("\n")
    },
    {
      text: [
        "<answer>",
        "  <content>好的，我会按计划从最小可执行步骤开始。</content>",
        "</answer>"
      ].join("\n")
    }
  ]);
  const toolCatalog = createFakeEchoToolCatalog();
  const baseBuildContext = toolCatalog.buildSystemPromptContext.bind(toolCatalog);
  toolCatalog.buildSystemPromptContext = async (options = {}) => ({
    ...(await baseBuildContext(options)),
    executionStrategy: {
      recommendedMode: "plan_then_act",
      complexity: "high",
      riskLevel: "low",
      prefillPlan: true,
      reasons: ["User explicitly asked to plan first."],
      summary: "Recommended execution mode: plan_then_act. Complexity: high. Risk: low."
    }
  });

  const baseConfig = loadRuntimeConfig(projectRoot);
  const runtime = await XmlSkillRuntime.create({
    projectRoot,
    chatClient: fakeChatClient,
    pluginRegistry: createEmptyPluginRegistry(),
    toolCatalog,
    runtimeConfig: {
      ...baseConfig,
      xmlRuntime: {
        ...baseConfig.xmlRuntime,
        executionStrategy: {
          ...baseConfig.xmlRuntime.executionStrategy,
          workflow: {
            ...baseConfig.xmlRuntime.executionStrategy.workflow,
            planPrefill: {
              ...baseConfig.xmlRuntime.executionStrategy.workflow.planPrefill,
              enabled: true,
              maxRepairAttempts: 1
            }
          }
        }
      }
    }
  });

  const result = await runtime.run("先规划一下再回答", {
    onEvent: () => {}
  });

  assert.equal(result.mode, "answer");
  assert.equal(result.answer, "好的，我会按计划从最小可执行步骤开始。");
  assert.equal(result.plans.length, 1);
  assert.equal(result.plans[0]?.summary, "Prefill: decide next action safely.");
  assert.equal(fakeChatClient.calls[0]?.phase, "plan_prefill");
  assert.equal(fakeChatClient.calls[1]?.phase, "decision_1_after_plan");

  const followUpCall = findLastCallWithUserXmlRoot(fakeChatClient.calls, "runtime_plan_follow_up")
    ?? fakeChatClient.calls.at(-1);
  const followUp = parseXmlRoot(followUpCall?.messages.at(-1)?.content ?? "", "runtime_plan_follow_up", {
    projectRoot
  });
  assert.equal(followUp.plan?.summary, "Prefill: decide next action safely.");
});

function createFakeToolSearchEmbeddingsClient() {
  function embedOne(text) {
    const value = String(text ?? "").toLowerCase();
    const memory = (value.includes("memory") ? 1 : 0) + (value.includes("project") ? 0.25 : 0);
    const scene = (value.includes("scene") ? 1 : 0) + (value.includes("spatial") ? 0.5 : 0);
    return [memory, scene];
  }

  return {
    async embedText(text) {
      return embedOne(text);
    },
    async embedTexts(texts) {
      return (Array.isArray(texts) ? texts : []).map((text) => embedOne(text));
    }
  };
}

function createInMemoryToolEmbeddingsRepository() {
  let stored = null;

  return {
    async readEmbeddings() {
      return stored;
    },
    async writeEmbeddings(payload) {
      stored = payload;
      return stored;
    }
  };
}
