import { validateJsonSchemaValue } from "../../jsonSchema/index.js";
import { randomUUID } from "node:crypto";

import {
  createRuntimeToolCall
} from "../contracts/RuntimeDecisionEnvelope.js";
import {
  extractToolCallBlock,
  coerceXmlValueForJsonSchema,
  normalizeXmlNode,
  parseXmlDocument
} from "../../xmlBaseline/index.js";
import { buildToolDecisionEnvelopeXml } from "../adapters/XmlDecisionAdapter.js";
import {
  getToolCallElementPath,
  TOOL_CALLS_ROOT_ELEMENT_NAME
} from "../../xmlBaseline/XmlBaselineConstants.js";
import {
  buildToolCallArgumentsPointer,
  buildToolCallPointer,
  createContractIssue,
  getToolCallLabel
} from "./XmlDecisionValidationUtils.js";
import { serializeRuntimeRepairToolReference } from "../policies/RuntimeRepairPolicy.js";

export class XmlToolCallDecisionValidator {
  constructor(options = {}) {
    this.projectRoot = options.projectRoot;
    this.toolCatalog = options.toolCatalog;
  }

  validate(rawXml, options = {}) {
    const parsed = parseXmlDocument(rawXml, {
      projectRoot: this.projectRoot
    });
    if (!parsed.ok) {
      return {
        ok: false,
        failureKind: "parse_failure",
        errorMessage: `Model XML parsing failed: ${parsed.issue.message}`,
        issues: [parsed.issue]
      };
    }

    let block;
    try {
      block = extractToolCallBlock(parsed.value.document, {
        projectRoot: this.projectRoot
      });
    } catch (error) {
      return {
        ok: false,
        failureKind: "contract_failure",
        errorMessage: error.message,
        issues: [createContractIssue(error.message, `/${TOOL_CALLS_ROOT_ELEMENT_NAME}`)]
      };
    }

    const issues = [];
    const toolCalls = [];
    const repairToolReferences = new Map();
    const usedToolCallIds = options.usedToolCallIds instanceof Set ? options.usedToolCallIds : new Set();
    const assignedToolCallIds = new Set(usedToolCallIds);
    const toolOptions = options.toolOptions ?? {};

    for (const [index, envelope] of block.toolCalls.entries()) {
      const effectiveCallId = allocateToolCallId(envelope.callId, assignedToolCallIds, index);
      const callLabel = getToolCallLabel(effectiveCallId, index);
      const callLocation = parsed.value.locations[getToolCallElementPath(index)] ?? null;
      let toolDefinition = null;
      let hasIssues = false;

      try {
        toolDefinition = this.toolCatalog.get(envelope.tool, toolOptions);
        const repairToolReference = serializeRuntimeRepairToolReference(toolDefinition);
        if (repairToolReference) {
          repairToolReferences.set(repairToolReference.name, repairToolReference);
        }
      } catch (error) {
        const availableTools = this.toolCatalog.list(toolOptions).map((item) => item.name).join(", ");
        issues.push(createContractIssue(
          `${error.message} Registered tools: ${availableTools || "none"}.`,
          buildToolCallPointer(callLabel, "/tool"),
          callLocation
        ));
        hasIssues = true;
      }

      const normalized = normalizeXmlNode(
        envelope.argumentsNode,
        envelope.argumentsElementPath,
        parsed.value.locations
      );

      if (toolDefinition) {
        const coercedArguments = coerceXmlValueForJsonSchema(normalized.value, toolDefinition.inputSchema);
        const validated = validateJsonSchemaValue(
          coercedArguments,
          toolDefinition.inputSchema,
          normalized.pointerMap
        );

        if (!validated.ok) {
          issues.push(...validated.issues.map((issue) => ({
            ...issue,
            pointer: buildToolCallArgumentsPointer(callLabel, issue.pointer)
          })));
          hasIssues = true;
        } else if (!hasIssues) {
          toolCalls.push(createRuntimeToolCall({
            tool: envelope.tool,
            callId: effectiveCallId,
            input: validated.data
          }));
        }
      }
    }

    if (issues.length > 0) {
      return {
        ok: false,
        failureKind: "schema_failure",
        errorMessage: "Model XML tool calls failed contract or schema validation.",
        issues,
        repairContext: {
          toolReferences: [...repairToolReferences.values()]
        }
      };
    }

    return {
      ok: true,
      rawXml: buildToolDecisionEnvelopeXml({ toolCalls }),
      toolCalls
    };
  }
}

function allocateToolCallId(callId, assignedIds, index) {
  const normalized = typeof callId === "string" ? callId.trim() : "";

  if (normalized.length > 0 && !assignedIds.has(normalized)) {
    assignedIds.add(normalized);
    return normalized;
  }

  // Host-side allocation: the ID is only used for mapping tool_results back to
  // tool_calls. Do not enforce a model-facing pattern; ensure only uniqueness.
  let generated = `call_${index + 1}_${randomUUID()}`;
  while (assignedIds.has(generated)) {
    generated = `call_${index + 1}_${randomUUID()}`;
  }
  assignedIds.add(generated);
  return generated;
}
