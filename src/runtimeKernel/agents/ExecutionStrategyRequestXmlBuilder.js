import { create } from "xmlbuilder2";

import {
  buildMcpContextXml,
  buildMemoryRoutingContextXml,
  buildToolExposureContextXml
} from "../renderers/RuntimeContextXmlRenderer.js";

export function buildExecutionStrategyRequestXml(input = {}) {
  const root = create().ele("execution_strategy_request");

  root.ele("original_user_request").txt(String(input.userInput ?? "")).up();

  const inventory = root.ele("tool_inventory");
  inventory.ele("total_tool_count").txt(String(resolveToolCount(input.tools))).up();
  inventory.ele("prioritized_tool_count").txt(String(resolvePrioritizedToolCount(input.toolExposure))).up();
  inventory.up();

  importXmlDocument(root, buildToolExposureContextXml(input.toolExposure ?? {}));
  importXmlDocument(root, buildMemoryRoutingContextXml(input.memoryRouting ?? {}));
  importXmlDocument(root, buildMcpContextXml(input.mcpContext ?? {}));

  return root.end({ prettyPrint: true, headless: true });
}

function resolveToolCount(tools) {
  return Array.isArray(tools) ? tools.length : 0;
}

function resolvePrioritizedToolCount(toolExposure) {
  return Array.isArray(toolExposure?.prioritizedToolNames)
    ? toolExposure.prioritizedToolNames.length
    : 0;
}

function importXmlDocument(parent, xml) {
  if (typeof xml !== "string" || xml.trim().length === 0) {
    return;
  }

  parent.import(create(xml.trim()).root());
}
