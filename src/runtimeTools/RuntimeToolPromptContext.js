import {
  buildSchemaFieldSummaries,
  buildSchemaTypeSignatures
} from "../jsonSchema/index.js";
import {
  buildRuntimeToolContractLines,
  createRuntimeToolContract
} from "../runtimeKernel/contracts/RuntimeToolContract.js";
import { createToolPresentationMetadata } from "../toolProviders/ToolProviderProfiles.js";
import {
  buildRuntimeIntentLines,
  buildRuntimeIntentSummary,
  createRuntimeIntentProfile,
  mergeRuntimeIntentProfiles
} from "../runtimeKernel/contracts/RuntimeIntentProfile.js";

function normalizeStringList(value) {
  return Array.isArray(value)
    ? value.filter((item) => typeof item === "string" && item.trim().length > 0).map((item) => item.trim())
    : [];
}

function normalizeStringMap(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return {};
  }

  return Object.fromEntries(
    Object.entries(value)
      .filter(([, item]) => typeof item === "string" && item.trim().length > 0)
      .map(([key, item]) => [key, item.trim()])
  );
}

function normalizeModelGuidance(modelGuidance) {
  return {
    whenToUse: normalizeStringList(modelGuidance?.whenToUse),
    whenNotToUse: normalizeStringList(modelGuidance?.whenNotToUse),
    successCriteria: normalizeStringList(modelGuidance?.successCriteria),
    caveats: normalizeStringList(modelGuidance?.caveats),
    argumentNotes: normalizeStringMap(modelGuidance?.argumentNotes)
  };
}

function inferInputNames(schema, requiredOnly) {
  const properties = schema && typeof schema === "object" && !Array.isArray(schema) && schema.properties
    ? schema.properties
    : {};
  const required = new Set(Array.isArray(schema?.required) ? schema.required : []);

  return Object.keys(properties)
    .filter((name) => requiredOnly ? required.has(name) : !required.has(name))
    .sort((left, right) => left.localeCompare(right));
}

function resolveToolGroup(tool) {
  const presentation = createToolPresentationMetadata(tool);

  return {
    id: presentation.groupId,
    title: presentation.groupTitle,
    description: presentation.groupDescription,
    source: presentation.source,
    order: presentation.groupOrder
  };
}

function formatBulletLines(values, fallback) {
  return values.length > 0 ? values.map((value) => `- ${value}`).join("\n") : `- ${fallback}`;
}

export function buildBuiltinToolRuntimeSummary(definition) {
  const guidance = normalizeModelGuidance(definition.modelGuidance);
  const requiredInputs = Array.isArray(definition.requiredInputs) && definition.requiredInputs.length > 0
    ? [...definition.requiredInputs]
    : inferInputNames(definition.inputSchema, true);
  const optionalInputs = Array.isArray(definition.optionalInputs) && definition.optionalInputs.length > 0
    ? [...definition.optionalInputs]
    : inferInputNames(definition.inputSchema, false);
  const contract = createRuntimeToolContract(definition.runtimeContract);
  const intent = buildDefinitionRuntimeIntent(definition, guidance, contract);
  const inputTypeSignatures = buildSchemaTypeSignatures(definition.inputSchema, {
    aliasName: "Input"
  });

  return {
    name: definition.name,
    title: definition.title,
    description: definition.description,
    keywords: Array.isArray(definition.keywords) ? [...definition.keywords] : [],
    groupId: definition.groupId ?? "runtime_tools",
    groupTitle: definition.groupTitle ?? "Runtime Tools",
    groupDescription: definition.groupDescription ?? "Built-in tools exposed directly by the runtime.",
    groupOrder: definition.groupOrder ?? 100,
    runtime: "builtin",
    contract,
    intent: {
      ...intent,
      summary: buildRuntimeIntentSummary(intent),
      lines: buildRuntimeIntentLines(intent)
    },
    inputTypeSignature: inputTypeSignatures.detailed,
    inputTypeSummary: inputTypeSignatures.compact,
    requiredInputs,
    optionalInputs,
    whenToUse: guidance.whenToUse,
    whenNotToUse: guidance.whenNotToUse,
    successCriteria: guidance.successCriteria.length > 0
      ? guidance.successCriteria
      : ["Returns schema-valid outputs and keeps shared scene memory consistent."],
    artifacts: {
      enabled: false,
      allowedKinds: [],
      maxCount: null,
      summary: "No artifacts."
    }
  };
}

function buildDefinitionRuntimeIntent(definition, guidance, contract) {
  return mergeRuntimeIntentProfiles(
    createRuntimeIntentProfile({
      labels: [definition.name, definition.title],
      subjects: Array.isArray(definition.keywords) ? definition.keywords : [],
      domains: [definition.groupTitle, contract.domain, contract.category],
      scenarios: [definition.description, ...guidance.whenToUse],
      operations: [contract.category],
      stateScopes: [contract.domain]
    }),
    definition.runtimeIntent
  );
}

export function buildBuiltinToolSkillPromptContext(definition) {
  const summary = buildBuiltinToolRuntimeSummary(definition);
  const guidance = normalizeModelGuidance(definition.modelGuidance);
  const inputFieldMap = new Map(
    buildSchemaFieldSummaries(definition.inputSchema, guidance.argumentNotes)
      .map((field) => [field.name, field])
  );
  const inputTypeSignatures = buildSchemaTypeSignatures(definition.inputSchema, {
    aliasName: "Input"
  });
  const requiredInputs = summary.requiredInputs.map((name) => {
    return formatNamedInputSummary(name, inputFieldMap.get(name), guidance.argumentNotes[name]);
  });
  const optionalInputs = summary.optionalInputs.map((name) => {
    return formatNamedInputSummary(name, inputFieldMap.get(name), guidance.argumentNotes[name]);
  });

  return {
    name: definition.name,
    title: definition.title,
    description: definition.description,
    source: "builtin",
    groupId: summary.groupId,
    groupTitle: summary.groupTitle,
    groupDescription: summary.groupDescription,
    groupOrder: summary.groupOrder,
    inputTypeSignature: inputTypeSignatures.detailed,
    inputTypeSummary: summary.inputTypeSummary,
    sections: [
      {
        title: "Input Signature",
        format: "code",
        language: "ts",
        content: inputTypeSignatures.detailed
      },
      {
        title: "When To Use",
        items: summary.whenToUse.length > 0
          ? summary.whenToUse
          : ["Use this tool when its description directly matches the user's spatial-memory task."]
      },
      {
        title: "Avoid When",
        items: summary.whenNotToUse.length > 0
          ? summary.whenNotToUse
          : ["Avoid this tool when a more direct tool already provides the required data or mutation."]
      },
      {
        title: "Required Inputs",
        items: requiredInputs.length > 0 ? requiredInputs : ["No required inputs."]
      },
      {
        title: "Optional Inputs",
        items: optionalInputs.length > 0 ? optionalInputs : ["No optional inputs."]
      },
      {
        title: "Execution Contract",
        items: buildRuntimeToolContractLines(summary.contract)
      },
      {
        title: "Intent Profile",
        items: summary.intent.lines
      },
      {
        title: "Success Criteria",
        items: summary.successCriteria.length > 0 ? summary.successCriteria : ["Return schema-valid outputs."]
      },
      ...(guidance.caveats.length > 0
        ? [
            {
              title: "Caveats",
              items: guidance.caveats
            }
          ]
        : [])
    ]
  };
}

export function buildBuiltinToolSkillMarkdown(definition) {
  const context = buildBuiltinToolSkillPromptContext(definition);

  return [
    `# Skill: ${context.name}`,
    "",
    context.description,
    "",
    ...context.sections.flatMap((section) => formatSectionMarkdown(section)).slice(0, -1)
  ].join("\n");
}

function formatSectionMarkdown(section) {
  if (section?.format === "code" && typeof section.content === "string" && section.content.trim().length > 0) {
    return [
      `## ${section.title}`,
      "```ts",
      section.content,
      "```",
      ""
    ];
  }

  return [
    `## ${section.title}`,
    formatBulletLines(Array.isArray(section?.items) ? section.items : [], "No details."),
    ""
  ];
}

function formatNamedInputSummary(name, field, fallbackNote) {
  const parts = [name];
  if (field?.type) {
    parts.push(field.type);
  }
  if (field?.defaultValue) {
    parts.push(`default ${field.defaultValue}`);
  }
  if (field?.note ?? fallbackNote) {
    parts.push(field?.note ?? fallbackNote);
  }

  return parts.length > 1 ? `${parts[0]}: ${parts.slice(1).join("; ")}` : parts[0];
}

export function buildRuntimeToolGroups(tools) {
  const grouped = new Map();

  for (const tool of Array.isArray(tools) ? tools : []) {
    const group = resolveToolGroup(tool);
    if (!grouped.has(group.id)) {
      grouped.set(group.id, {
        id: group.id,
        title: group.title,
        description: group.description,
        source: group.source,
        order: group.order,
        tools: []
      });
    }

    grouped.get(group.id).tools.push(tool);
  }

  return [...grouped.values()]
    .map((group) => ({
      ...group,
      tools: group.tools.sort((left, right) => left.name.localeCompare(right.name))
    }))
    .sort((left, right) => left.order - right.order || left.title.localeCompare(right.title));
}

export function buildRuntimeSkillGroups(candidateToolSkills) {
  const grouped = new Map();

  for (const skill of Array.isArray(candidateToolSkills) ? candidateToolSkills : []) {
    const group = resolveToolGroup(skill);
    if (!grouped.has(group.id)) {
      grouped.set(group.id, {
        id: group.id,
        title: group.title,
        description: group.description,
        source: group.source,
        order: group.order,
        skills: []
      });
    }

    grouped.get(group.id).skills.push(skill);
  }

  return [...grouped.values()]
    .map((group) => ({
      ...group,
      skills: group.skills.sort((left, right) => left.name.localeCompare(right.name))
    }))
    .sort((left, right) => left.order - right.order || left.title.localeCompare(right.title));
}
