import { create } from "xmlbuilder2";

import {
  buildExecutionStrategyContextXml,
  buildMcpContextXml,
  buildMemoryRoutingContextXml,
  buildToolExposureContextXml
} from "../renderers/RuntimeContextXmlRenderer.js";

export function buildPlanPrefillRequestXml(input = {}) {
  const root = create().ele("plan_prefill_request");

  root.ele("original_user_request").txt(String(input.userInput ?? "")).up();
  importXmlDocument(root, buildExecutionStrategyContextXml(input.executionStrategy ?? {}));
  importXmlDocument(root, buildToolExposureContextXml(input.toolExposure ?? {}));
  importXmlDocument(root, buildMemoryRoutingContextXml(input.memoryRouting ?? {}));
  importXmlDocument(root, buildMcpContextXml(input.mcpContext ?? {}));

  return root.end({ prettyPrint: true, headless: true });
}

function importXmlDocument(parent, xml) {
  if (typeof xml !== "string" || xml.trim().length === 0) {
    return;
  }

  parent.import(create(xml.trim()).root());
}
