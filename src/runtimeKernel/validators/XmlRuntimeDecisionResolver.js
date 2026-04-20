import {
  buildRuntimeDecisionAllowedOutputsSummary,
  createRuntimeDecisionStageCatalog,
  isRuntimeDecisionOutputAllowed,
  resolveRuntimeDecisionStage
} from "../contracts/RuntimeDecisionStage.js";
import { inspectRuntimeXmlResponse } from "../adapters/XmlDecisionAdapter.js";
import { buildRepairXml } from "../../xmlBaseline/index.js";
import { createContractIssue } from "./XmlDecisionValidationUtils.js";
import {
  buildRuntimeRepairHintMarkdown,
  buildRuntimeRepairSummary,
  createRuntimeRepairExpectedOutput
} from "../policies/RuntimeRepairPolicy.js";
import { XmlRuntimeDecisionModeRegistry } from "./XmlRuntimeDecisionModeRegistry.js";
import { createRuntimeDecisionModeCatalog } from "../contracts/RuntimeDecisionMode.js";

export const DEFAULT_MAX_REPAIR_ATTEMPTS = 2;

export class XmlRuntimeDecisionResolver {
  constructor(options = {}) {
    this.projectRoot = options.projectRoot;
    this.toolCatalog = options.toolCatalog;
    this.defaultMaxRepairAttempts = Number.isInteger(options.defaultMaxRepairAttempts)
      ? options.defaultMaxRepairAttempts
      : DEFAULT_MAX_REPAIR_ATTEMPTS;
    this.decisionStages = createRuntimeDecisionStageCatalog(options.decisionStages);
    this.decisionModes = createRuntimeDecisionModeCatalog(options.decisionModes);
    this.modeRegistry = options.modeRegistry ?? new XmlRuntimeDecisionModeRegistry({
      projectRoot: this.projectRoot,
      toolCatalog: this.toolCatalog,
      decisionModes: this.decisionModes,
      answerValidator: options.answerValidator,
      planValidator: options.planValidator,
      askUserValidator: options.askUserValidator,
      toolCallValidator: options.toolCallValidator
    });
  }

  async resolveDecision(input = {}) {
    if (typeof this.toolCatalog?.refresh === "function") {
      await this.toolCatalog.refresh(input.options ?? {});
    }

    const stage = resolveRuntimeDecisionStage(
      input.decisionStages ?? this.decisionStages,
      input.decisionStage
    );
    const maxRepairAttempts = input.maxRepairAttempts ?? this.defaultMaxRepairAttempts;
    const modelTurns = Array.isArray(input.modelTurns) ? input.modelTurns : null;
    let latestText = String(input.decisionTurn?.text ?? "");
    let repairMessages = [...(Array.isArray(input.baseMessages) ? input.baseMessages : [])];
    let repairAllowedKinds = null;

    for (let attempt = 0; attempt <= maxRepairAttempts; attempt += 1) {
      const validation = this.validateDecisionForStage(latestText, stage, {
        usedToolCallIds: input.usedToolCallIds,
        toolOptions: input.options ?? {},
        allowedKinds: repairAllowedKinds
      });

      if (validation.ok) {
        return validation.decision;
      }

      if (attempt === maxRepairAttempts || typeof validation.repairPrompt !== "string" || validation.repairPrompt.length === 0) {
        throw new Error(validation.errorMessage);
      }

      repairMessages = [
        ...repairMessages,
        {
          role: "assistant",
          content: latestText
        },
        {
          role: "user",
          content: validation.repairPrompt
        }
      ];
      const repairTurn = await input.generateModelTurn(`repair_${attempt + 1}`, repairMessages, input.options ?? {});
      modelTurns?.push(repairTurn);
      latestText = repairTurn.text;
      repairAllowedKinds = Array.isArray(validation.repairAllowedKinds)
        ? validation.repairAllowedKinds
        : repairAllowedKinds;
    }

    throw new Error("Failed to resolve the model decision after the configured repair attempts.");
  }

  validateDecisionForStage(text, stage, options = {}) {
    const inspection = inspectRuntimeXmlResponse(text);
    const effectiveStage = Array.isArray(options.allowedKinds) && options.allowedKinds.length > 0
      ? {
        ...stage,
        allowedKinds: options.allowedKinds
      }
      : stage;
    const allowedOutputs = buildRuntimeDecisionAllowedOutputsSummary(effectiveStage, this.decisionModes);

    if (inspection.roots.length === 0) {
      return this.createStageFailure(
        `No supported XML decision root was found in stage "${effectiveStage.name}". Return exactly one of: ${allowedOutputs}.`,
        "contract_failure",
        [createContractIssue(
          `No supported XML decision root was found. Emit exactly one XML root for this stage: ${allowedOutputs}.`,
          "/response"
        )],
        effectiveStage.allowedKinds,
        {
          stage: effectiveStage
        }
      );
    }

    if (effectiveStage?.xml?.requireSingleRoot !== false && inspection.roots.length !== 1) {
      const foundRoots = inspection.roots.map((root) => `<${root.kind}>`).join(", ");
      return this.createStageFailure(
        `Expected exactly one top-level XML root, but found ${inspection.roots.length}: ${foundRoots}.`,
        "contract_failure",
        [
          createContractIssue(
            `Emit exactly one XML root in stage "${effectiveStage.name}". Found ${inspection.roots.length}: ${foundRoots}.`,
            "/response"
          )
        ],
        effectiveStage.allowedKinds,
        {
          stage: effectiveStage
        }
      );
    }

    const root = inspection.roots[0];

    if (effectiveStage?.xml?.allowMixedText !== true && inspection.hasMixedText) {
      return this.createStageFailure(
        "XML output must not include surrounding prose, Markdown, or additional text.",
        "contract_failure",
        inspection.textSegments.map((segment, index) => createContractIssue(
          `Remove surrounding text segment ${index + 1}. Emit only the XML root for this turn.`,
          `/response/text_segment_${index}`
        )),
        root ? [root.kind] : effectiveStage.allowedKinds,
        {
          stage: effectiveStage
        }
      );
    }

    if (!isRuntimeDecisionOutputAllowed(effectiveStage, root.kind)) {
      return this.createStageFailure(
        `Stage "${effectiveStage.name}" does not allow <${root.kind}>. Allowed outputs: ${allowedOutputs}.`,
        "contract_failure",
        [createContractIssue(
          `The <${root.kind}> root is not allowed in stage "${effectiveStage.name}". Allowed outputs: ${allowedOutputs}.`,
          `/response/${root.kind}`
        )],
        effectiveStage.allowedKinds,
        {
          stage: effectiveStage
        }
      );
    }

    const modeHandler = this.modeRegistry.get(root.kind);
    if (modeHandler) {
      const validated = modeHandler.validate(root.payload, {
        usedToolCallIds: options.usedToolCallIds,
        toolOptions: options.toolOptions
      });
      if (!validated.ok) {
        return this.createStageFailure(
          validated.errorMessage,
          validated.failureKind,
          validated.issues,
          [modeHandler.kind],
          {
            stage: effectiveStage,
            ...(validated.repairContext ?? {})
          }
        );
      }

      return {
        ok: true,
        decision: modeHandler.createDecision(validated)
      };
    }

    return this.createStageFailure(
      `Unsupported XML decision root <${root.kind}>.`,
      "contract_failure",
      [createContractIssue(`Unsupported XML decision root <${root.kind}>.`, `/response/${root.kind}`)],
      effectiveStage.allowedKinds,
      {
        stage: effectiveStage
      }
    );
  }

  createStageFailure(errorMessage, failureKind, issues, repairAllowedKinds = null, repairContext = {}) {
    const expectedOutput = createRuntimeRepairExpectedOutput(
      repairContext.stage ?? {},
      repairAllowedKinds,
      this.decisionModes
    );
    const toolReferences = Array.isArray(repairContext.toolReferences)
      ? repairContext.toolReferences
      : [];
    return {
      ok: false,
      errorMessage,
      repairAllowedKinds,
      repairPrompt: buildRepairXml({
        summary: buildRuntimeRepairSummary(failureKind, { projectRoot: this.projectRoot }),
        issues,
        expectedOutput,
        toolReferences,
        repairHintMarkdown: buildRuntimeRepairHintMarkdown({
        expectedOutput,
        toolReferences,
        failureKind,
          modeCatalog: this.decisionModes,
          projectRoot: this.projectRoot
        })
      }, {
        projectRoot: this.projectRoot
      })
    };
  }
}
