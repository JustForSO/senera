import { create } from "xmlbuilder2";

import { buildToolResultsXml } from "../xmlBaseline/index.js";
import {
  buildRuntimePlanningInstructions,
  buildRuntimeFollowUpInstructions,
  buildSharedContextXmlEnvelope as buildRuntimeKernelSharedContextXmlEnvelope
} from "../runtimeKernel/index.js";

export function buildSharedContextXmlEnvelope(input = {}) {
  return buildRuntimeKernelSharedContextXmlEnvelope(input);
}

export function buildToolExecutionFollowUpXml(input = {}) {
  const root = create().ele("runtime_follow_up");
  const instructions = buildRuntimeFollowUpInstructions({
    projectRoot: input.projectRoot,
    xmlRuntime: input.xmlRuntime,
    memoryRouting: input.memoryRouting,
    executionStrategy: input.executionStrategy
  });

  const instructionsElement = root.ele("instructions");
  for (const instruction of instructions) {
    instructionsElement.ele("item").txt(instruction).up();
  }
  instructionsElement.up();

  root.ele("original_user_request").txt(String(input.originalUserRequest ?? "")).up();
  importXmlDocument(root, buildToolResultsXml(input.toolResults));
  importXmlDocument(root, input.sharedContextXml);

  return root.end({ prettyPrint: true, headless: true });
}

export function buildPlanningFollowUpXml(input = {}) {
  const root = create().ele("runtime_plan_follow_up");
  const instructions = buildRuntimePlanningInstructions({
    projectRoot: input.projectRoot,
    xmlRuntime: input.xmlRuntime,
    memoryRouting: input.memoryRouting,
    executionStrategy: input.executionStrategy
  });

  const instructionsElement = root.ele("instructions");
  for (const instruction of instructions) {
    instructionsElement.ele("item").txt(instruction).up();
  }
  instructionsElement.up();

  root.ele("original_user_request").txt(String(input.originalUserRequest ?? "")).up();
  importXmlDocument(root, input.planXml);
  importXmlDocument(root, input.sharedContextXml);

  return root.end({ prettyPrint: true, headless: true });
}

function importXmlDocument(parent, xml) {
  if (typeof xml !== "string" || xml.trim().length === 0) {
    return;
  }

  parent.import(create(xml.trim()).root());
}
