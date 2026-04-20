import {
  buildRuntimeToolContractLines,
  inferPluginRuntimeToolContract
} from "../runtimeKernel/contracts/RuntimeToolContract.js";
import {
  buildSchemaFieldSummaries,
  buildSchemaTypeSignatures
} from "../jsonSchema/index.js";
import {
  buildRuntimeIntentLines,
  buildRuntimeIntentSummary,
  createRuntimeIntentProfile,
  mergeRuntimeIntentProfiles
} from "../runtimeKernel/contracts/RuntimeIntentProfile.js";

export function buildPluginSkillPromptContext(manifest) {
  const modelGuidance = normalizeModelGuidance(manifest.modelGuidance);
  const inputFields = buildSchemaFieldSummaries(manifest.inputSchema, modelGuidance.argumentNotes);
  const outputFields = buildSchemaFieldSummaries(manifest.outputsSchema);
  const requiredInputFields = inputFields.filter((field) => field.required);
  const optionalInputFields = inputFields.filter((field) => !field.required);
  const successCriteria = buildSuccessCriteria(manifest, outputFields, modelGuidance.successCriteria);
  const contract = inferPluginRuntimeToolContract(manifest);
  const inputTypeSignatures = buildSchemaTypeSignatures(manifest.inputSchema, {
    aliasName: "Input"
  });

  return {
    plugin: {
      name: manifest.name,
      title: manifest.title,
      description: manifest.description,
      keywords: manifest.keywords,
      artifacts: manifest.artifacts,
      modelGuidance
    },
    contract,
    inputFields,
    requiredInputFields,
    optionalInputFields,
    outputFields,
    inputTypeSignature: inputTypeSignatures.detailed,
    inputTypeSummary: inputTypeSignatures.compact,
    whenToUse: modelGuidance.whenToUse,
    whenNotToUse: modelGuidance.whenNotToUse,
    successCriteria,
    caveats: modelGuidance.caveats,
    contractLines: buildRuntimeToolContractLines(contract),
    outputSummary: buildOutputSummary(outputFields),
    artifactSummary: buildArtifactSummary(manifest.artifacts)
  };
}

export function buildPluginRuntimeSummary(manifest) {
  const context = buildPluginSkillPromptContext(manifest);

  return {
    name: manifest.name,
    title: manifest.title,
    description: manifest.description,
    keywords: manifest.keywords,
    runtime: manifest.execution.runtime,
    contract: context.contract,
    intent: presentRuntimeIntent(buildPluginRuntimeIntent(manifest, context.contract, context.whenToUse)),
    inputTypeSignature: context.inputTypeSignature,
    inputTypeSummary: context.inputTypeSummary,
    requiredInputs: context.requiredInputFields.map((field) => field.name),
    optionalInputs: context.optionalInputFields.map((field) => field.name),
    whenToUse: context.whenToUse,
    whenNotToUse: context.whenNotToUse,
    successCriteria: context.successCriteria,
    artifacts: {
      enabled: manifest.artifacts.enabled,
      allowedKinds: manifest.artifacts.allowedKinds,
      maxCount: manifest.artifacts.maxCount ?? null,
      summary: context.artifactSummary
    }
  };
}

export function buildPluginSkillPromptSummary(plugin) {
  const context = buildPluginSkillPromptContext(plugin.manifest);

  return {
    name: plugin.name,
    title: plugin.title,
    description: plugin.description,
    sections: [
      {
        title: "When To Use",
        items: context.whenToUse.length > 0
          ? context.whenToUse
          : ["Use this plugin when its description directly matches the user's request."]
      },
      {
        title: "Avoid When",
        items: context.whenNotToUse.length > 0
          ? context.whenNotToUse
          : ["Avoid this plugin when a more direct runtime tool already fits the request."]
      },
      {
        title: "Input Signature",
        format: "code",
        language: "ts",
        content: context.inputTypeSignature
      },
      {
        title: "Required Inputs",
        items: context.requiredInputFields.length > 0
          ? context.requiredInputFields.map((field) => formatFieldPromptLine(field))
          : ["No required inputs."]
      },
      {
        title: "Optional Inputs",
        items: context.optionalInputFields.length > 0
          ? context.optionalInputFields.map((field) => formatFieldPromptLine(field))
          : ["No optional inputs."]
      },
      {
        title: "Execution Contract",
        items: buildRuntimeToolContractLines(context.contract)
      },
      {
        title: "Intent Profile",
        items: presentRuntimeIntent(buildPluginRuntimeIntent(plugin.manifest, context.contract, context.whenToUse)).lines
      },
      {
        title: "Success Criteria",
        items: context.successCriteria
      },
      ...(context.caveats.length > 0
        ? [
            {
              title: "Caveats",
              items: context.caveats
            }
          ]
        : [])
    ],
    inputTypeSignature: context.inputTypeSignature,
    inputTypeSummary: context.inputTypeSummary,
    contract: context.contract,
    skillMarkdown: plugin.skillMarkdown
  };
}

function normalizeModelGuidance(modelGuidance) {
  if (!isRecord(modelGuidance)) {
    return {
      whenToUse: [],
      whenNotToUse: [],
      successCriteria: [],
      caveats: [],
      argumentNotes: {}
    };
  }

  return {
    whenToUse: normalizeStringList(modelGuidance.whenToUse),
    whenNotToUse: normalizeStringList(modelGuidance.whenNotToUse),
    successCriteria: normalizeStringList(modelGuidance.successCriteria),
    caveats: normalizeStringList(modelGuidance.caveats),
    argumentNotes: normalizeStringMap(modelGuidance.argumentNotes)
  };
}

function normalizeStringList(value) {
  return Array.isArray(value)
    ? value.filter((item) => typeof item === "string" && item.trim().length > 0).map((item) => item.trim())
    : [];
}

function normalizeStringMap(value) {
  if (!isRecord(value)) {
    return {};
  }

  return Object.fromEntries(
    Object.entries(value)
      .filter(([, item]) => typeof item === "string" && item.trim().length > 0)
      .map(([key, item]) => [key, item.trim()])
  );
}

function buildSuccessCriteria(manifest, outputFields, customCriteria) {
  const criteria = [
    ...customCriteria,
    buildOutputSuccessCriterion(outputFields),
    buildArtifactSuccessCriterion(manifest.artifacts)
  ].filter(Boolean);

  return [...new Set(criteria)];
}

function buildOutputSuccessCriterion(outputFields) {
  if (outputFields.length === 0) {
    return null;
  }

  return `Returns schema-valid output fields: ${outputFields.map((field) => field.name).join(", ")}.`;
}

function buildArtifactSuccessCriterion(artifacts) {
  if (!artifacts.enabled) {
    return "Returns no artifacts.";
  }

  const countSummary = artifacts.maxCount === 1
    ? "exactly 1"
    : artifacts.maxCount != null
      ? `at most ${artifacts.maxCount}`
      : "artifact";
  const kindSummary = artifacts.allowedKinds.length > 0
    ? artifacts.allowedKinds.join(", ")
    : "artifact";

  return `Returns ${countSummary} ${kindSummary} artifact URL${artifacts.maxCount === 1 ? "" : "s"}.`;
}

function buildArtifactSummary(artifacts) {
  if (!artifacts.enabled) {
    return "No artifacts.";
  }

  const kinds = artifacts.allowedKinds.length > 0 ? artifacts.allowedKinds.join(", ") : "artifact";
  if (artifacts.maxCount === 1) {
    return `1 ${kinds} artifact URL.`;
  }
  if (artifacts.maxCount != null) {
    return `Up to ${artifacts.maxCount} ${kinds} artifact URLs.`;
  }
  return `${kinds} artifact URLs may be returned.`;
}

function buildOutputSummary(outputFields) {
  if (outputFields.length === 0) {
    return "No structured outputs.";
  }

  return outputFields.map((field) => field.name).join(", ");
}

function formatFieldPromptLine(field) {
  const parts = [`${field.name}: ${field.type}`];
  if (field.defaultValue) {
    parts.push(`default ${field.defaultValue}`);
  }
  if (field.note) {
    parts.push(field.note);
  }
  return parts.join("; ");
}

function buildPluginRuntimeIntent(manifest, contract, whenToUse) {
  return mergeRuntimeIntentProfiles(
    createRuntimeIntentProfile({
      labels: [manifest.name, manifest.title],
      subjects: manifest.keywords,
      domains: [contract.domain, contract.category, manifest.execution.runtime],
      scenarios: [manifest.description, ...whenToUse],
      operations: [contract.category],
      stateScopes: [contract.domain]
    }),
    manifest.runtimeIntent
  );
}

function presentRuntimeIntent(intent) {
  return {
    ...intent,
    summary: buildRuntimeIntentSummary(intent),
    lines: buildRuntimeIntentLines(intent)
  };
}

function isRecord(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}
