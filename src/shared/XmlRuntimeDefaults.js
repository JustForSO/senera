function freezeDecisionStageDefinition(stage) {
  return Object.freeze({
    allowedKinds: Object.freeze([...(Array.isArray(stage.allowedKinds) ? stage.allowedKinds : [])]),
    instructions: Object.freeze([...(Array.isArray(stage.instructions) ? stage.instructions : [])]),
    xml: Object.freeze({
      ...(stage.xml ?? {})
    }),
    transitions: Object.freeze({
      ...(stage.transitions ?? {})
    })
  });
}

export const DEFAULT_RUNTIME_SYSTEM_PROMPT_IDENTITY = Object.freeze([
  // Provide system prompt identity lines via config.yaml (xmlRuntime.systemPrompt.identity).
]);

export const DEFAULT_RUNTIME_SYSTEM_PROMPT_DECISION_POLICY = Object.freeze([
  // Provide decision policy lines via config.yaml (xmlRuntime.systemPrompt.decisionPolicy).
]);

export const DEFAULT_RUNTIME_SYSTEM_PROMPT = Object.freeze({
  identity: DEFAULT_RUNTIME_SYSTEM_PROMPT_IDENTITY,
  decisionPolicy: DEFAULT_RUNTIME_SYSTEM_PROMPT_DECISION_POLICY
});

export const DEFAULT_RUNTIME_EXECUTION_STRATEGY_AGENT_IDENTITY = Object.freeze([
  // Configure these via config.yaml (xmlRuntime.executionStrategy.resolver.systemPrompt.identity).
]);

export const DEFAULT_RUNTIME_EXECUTION_STRATEGY_AGENT_DECISION_POLICY = Object.freeze([
  // Configure these via config.yaml (xmlRuntime.executionStrategy.resolver.systemPrompt.decisionPolicy).
]);

export const DEFAULT_RUNTIME_PLAN_PREFILL_AGENT_IDENTITY = Object.freeze([
  // Configure these via config.yaml (xmlRuntime.executionStrategy.workflow.planPrefill.systemPrompt.identity).
]);

export const DEFAULT_RUNTIME_PLAN_PREFILL_AGENT_DECISION_POLICY = Object.freeze([
  // Configure these via config.yaml (xmlRuntime.executionStrategy.workflow.planPrefill.systemPrompt.decisionPolicy).
]);

export const DEFAULT_RUNTIME_TURN_DIRECTIVE_AGENT_IDENTITY = Object.freeze([
  // Configure these via config.yaml (xmlRuntime.turnDirective.systemPrompt.identity).
]);

export const DEFAULT_RUNTIME_TURN_DIRECTIVE_AGENT_DECISION_POLICY = Object.freeze([
  // Configure these via config.yaml (xmlRuntime.turnDirective.systemPrompt.decisionPolicy).
]);

export const DEFAULT_RUNTIME_DECISION_STAGE_INITIAL_STAGE = "initial";

export const DEFAULT_RUNTIME_DECISION_STAGE_DEFINITIONS = Object.freeze({
  initial: freezeDecisionStageDefinition({
    allowedKinds: ["answer", "ask_user", "plan", "tool_calls"],
    instructions: [],
    xml: {
      requireSingleRoot: true,
      allowMixedText: false
    },
    transitions: {
      afterPlanStage: "after_plan",
      afterToolResultsStage: "after_tool_results"
    }
  }),
  after_plan: freezeDecisionStageDefinition({
    allowedKinds: ["answer", "ask_user", "tool_calls"],
    instructions: [],
    xml: {
      requireSingleRoot: true,
      allowMixedText: false
    },
    transitions: {
      afterPlanStage: "after_plan",
      afterToolResultsStage: "after_tool_results"
    }
  }),
  after_tool_results: freezeDecisionStageDefinition({
    allowedKinds: ["answer", "ask_user", "tool_calls"],
    instructions: [],
    xml: {
      requireSingleRoot: true,
      allowMixedText: false
    },
    transitions: {
      afterPlanStage: "after_plan",
      afterToolResultsStage: "after_tool_results"
    }
  })
});

export const DEFAULT_RUNTIME_DECISION_STAGE_CATALOG = Object.freeze({
  initialStage: DEFAULT_RUNTIME_DECISION_STAGE_INITIAL_STAGE,
  definitions: DEFAULT_RUNTIME_DECISION_STAGE_DEFINITIONS
});
