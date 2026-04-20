import { create } from "xmlbuilder2";

import { buildToolResultsXml } from "../../xmlBaseline/index.js";

export function buildTurnDirectiveRequestXml(input = {}) {
  const root = create().ele("turn_directive_request");
  root.ele("original_user_request").txt(String(input.userInput ?? "")).up();

  const stage = input.stage ?? {};
  const stageElement = root.ele("decision_stage");
  stageElement.ele("name").txt(String(stage.name ?? "decision")).up();
  const allowed = stageElement.ele("stage_allowed_kinds");
  for (const kind of Array.isArray(stage.allowedKinds) ? stage.allowedKinds : []) {
    allowed.ele("item").txt(String(kind)).up();
  }
  allowed.up();
  stageElement.up();

  if (typeof input.latestPlanXml === "string" && input.latestPlanXml.trim().length > 0) {
    importXmlDocument(root, input.latestPlanXml.trim());
  }

  if (Array.isArray(input.latestToolResults) && input.latestToolResults.length > 0) {
    importXmlDocument(root, buildToolResultsXml(input.latestToolResults));
  }

  if (typeof input.sharedContextXml === "string" && input.sharedContextXml.trim().length > 0) {
    importXmlDocument(root, input.sharedContextXml.trim());
  }

  return root.end({ prettyPrint: true, headless: true });
}

function importXmlDocument(parent, xml) {
  if (typeof xml !== "string" || xml.trim().length === 0) {
    return;
  }

  parent.import(create(xml.trim()).root());
}

