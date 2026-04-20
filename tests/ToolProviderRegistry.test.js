import assert from "node:assert/strict";

import {
  BuiltinToolProvider,
  ProcessPluginToolProvider,
  createToolProviderDescriptor,
  resolveToolProviderProfile,
  ToolProviderRegistry
} from "../src/index.js";

async function runCase(name, fn) {
  try {
    await fn();
    console.log(`PASS ${name}`);
  } catch (error) {
    console.error(`FAIL ${name}`);
    throw error;
  }
}

await runCase("indexes built-in and process plugin tools through one provider registry", async () => {
  const registry = new ToolProviderRegistry({
    providers: [
      new BuiltinToolProvider({
        builtinTools: [createBuiltinToolDefinition()]
      }),
      new ProcessPluginToolProvider({
        pluginRegistry: createFakePluginRegistry()
      })
    ]
  });

  const summaries = registry.list();
  const bindings = summaries.map((tool) => registry.get(tool.name));
  const skillPrompts = registry.listSkillPrompts(["alpha.read", "beta.echo"]);
  const builtinResult = await registry.execute("alpha.read", {
    targetId: "alpha-01"
  });
  const pluginResult = await registry.execute("beta.echo", {
    text: "hello"
  });

  assert.deepEqual(
    summaries.map((tool) => tool.name),
    ["alpha.read", "beta.echo"]
  );
  assert.equal(summaries[0]?.provider?.kind, "builtin");
  assert.equal(summaries[0]?.provider?.transport, "inproc");
  assert.equal(summaries[1]?.provider?.kind, "process_plugin");
  assert.equal(summaries[1]?.provider?.transport, "child_process");
  assert.equal(bindings[0]?.provider?.remoteToolName, "alpha.read");
  assert.equal(bindings[1]?.provider?.runtime, "node");
  assert.equal(skillPrompts[0]?.provider?.kind, "builtin");
  assert.equal(skillPrompts[1]?.provider?.kind, "process_plugin");
  assert.equal(builtinResult.outputs.source, "builtin");
  assert.equal(pluginResult.outputs.source, "plugin");
});

await runCase("rejects duplicate tool names across providers", async () => {
  const registry = new ToolProviderRegistry({
    providers: [
      new BuiltinToolProvider({
        builtinTools: [createBuiltinToolDefinition()]
      }),
      new BuiltinToolProvider({
        builtinTools: [createBuiltinToolDefinition()]
      })
    ]
  });

  assert.throws(
    () => registry.list(),
    /Duplicate tool "alpha\.read"/
  );
});

await runCase("infers provider profiles from transport metadata instead of source-only fallback", async () => {
  const processDescriptor = createToolProviderDescriptor({
    source: "plugin",
    transport: "child_process",
    sourceId: "text.echo"
  });
  const connectedDescriptor = createToolProviderDescriptor({
    source: "plugin",
    transport: "stdio",
    sourceId: "workspace_docs"
  });
  const connectedProfile = resolveToolProviderProfile({
    source: "plugin",
    transport: "stdio"
  });

  assert.equal(processDescriptor.kind, "process_plugin");
  assert.equal(connectedDescriptor.kind, "connected");
  assert.equal(connectedProfile.groupId, "connected_tools");
});

console.log("All tool provider registry checks passed.");

function createBuiltinToolDefinition() {
  return {
    name: "alpha.read",
    title: "Alpha Read",
    description: "Read a fixed alpha payload through the built-in provider.",
    keywords: ["alpha", "read"],
    inputSchema: {
      type: "object",
      properties: {
        targetId: {
          type: "string",
          minLength: 1
        }
      },
      required: ["targetId"],
      additionalProperties: false
    },
    outputsSchema: {
      type: "object",
      properties: {
        targetId: {
          type: "string"
        },
        source: {
          type: "string"
        }
      },
      required: ["targetId", "source"],
      additionalProperties: false
    },
    runtimeContract: {
      domain: "alpha",
      category: "read",
      effects: {
        reads: ["alpha_store"]
      }
    },
    modelGuidance: {
      whenToUse: ["Use when the runtime should read alpha state."],
      successCriteria: ["Returns the alpha target id with a builtin source marker."]
    },
    async execute(input) {
      return {
        summary: `Read ${input.targetId} through the builtin provider.`,
        outputs: {
          targetId: input.targetId,
          source: "builtin"
        }
      };
    }
  };
}

function createFakePluginRegistry() {
  const plugin = {
    name: "beta.echo",
    title: "Beta Echo",
    description: "Echo text through a process plugin provider.",
    skillMarkdown: [
      "# Skill: beta.echo",
      "",
      "Process-backed echo tool."
    ].join("\n"),
    manifest: {
      name: "beta.echo",
      title: "Beta Echo",
      description: "Echo text through a process plugin provider.",
      keywords: ["beta", "echo", "text"],
      execution: {
        type: "process",
        runtime: "node",
        entry: "./index.js",
        args: [],
        shell: false,
        stdin: "json",
        stdout: "json"
      },
      permissions: {
        network: false,
        filesystem: "none",
        shell: false
      },
      artifacts: {
        enabled: false,
        allowedKinds: []
      },
      modelGuidance: {
        whenToUse: ["Use when the runtime should echo text through an external process."],
        whenNotToUse: ["Avoid when a built-in text tool is already available."],
        successCriteria: ["Returns the echoed text and a plugin source marker."],
        caveats: [],
        argumentNotes: {}
      },
      runtimeIntent: {},
      inputSchema: {
        type: "object",
        properties: {
          text: {
            type: "string",
            minLength: 1
          }
        },
        required: ["text"],
        additionalProperties: false
      },
      outputsSchema: {
        type: "object",
        properties: {
          text: {
            type: "string"
          },
          source: {
            type: "string"
          }
        },
        required: ["text", "source"],
        additionalProperties: false
      }
    },
    validators: {
      input: {
        parse(value) {
          return value;
        }
      },
      outputs: {
        parse(value) {
          return value;
        }
      }
    }
  };
  const summary = {
    name: plugin.name,
    title: plugin.title,
    description: plugin.description,
    keywords: plugin.manifest.keywords,
    runtime: plugin.manifest.execution.runtime,
    source: "plugin",
    groupId: "external_plugins",
    groupTitle: "External Plugins",
    groupDescription: "Process-executed plugin tools registered through the plugin registry.",
    groupOrder: 200,
    contract: {
      domain: "plugin",
      category: "external",
      summary: "plugin/external; reads plugin_inputs; visibility prioritized",
      outputs: {
        artifacts: {
          enabled: false
        }
      }
    },
    intent: {
      labels: ["beta.echo", "Beta Echo"],
      verbs: ["echo"],
      subjects: ["text"],
      domains: ["plugin", "external", "node"],
      scenarios: ["Echo text through a process plugin provider."],
      operations: ["external"],
      stateScopes: ["plugin"],
      summary: "operations external; state plugin; subjects text",
      lines: ["Intent operations: external."]
    },
    requiredInputs: ["text"],
    optionalInputs: [],
    whenToUse: plugin.manifest.modelGuidance.whenToUse,
    whenNotToUse: plugin.manifest.modelGuidance.whenNotToUse,
    successCriteria: plugin.manifest.modelGuidance.successCriteria,
    artifacts: {
      enabled: false,
      allowedKinds: [],
      maxCount: null,
      summary: "No artifacts."
    }
  };

  return {
    list() {
      return [summary];
    },
    get(name) {
      if (name !== plugin.name) {
        throw new Error(`Unknown plugin "${name}".`);
      }
      return plugin;
    },
    async execute(name, input) {
      if (name !== plugin.name) {
        throw new Error(`Unknown plugin "${name}".`);
      }

      return {
        summary: `Echoed ${input.text} through the plugin provider.`,
        outputs: {
          text: input.text,
          source: "plugin"
        },
        artifacts: []
      };
    }
  };
}
