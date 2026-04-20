import { create } from "xmlbuilder2";

import {
  createContextFragment,
  filterContextFragmentsByChannel,
  sortContextFragments
} from "../contracts/ContextFragments.js";

export function buildSharedContextXmlEnvelope(input = {}) {
  const root = create().ele("shared_context");
  const channel = typeof input.channel === "string" && input.channel.trim().length > 0
    ? input.channel.trim()
    : "follow_up";

  if (typeof input.summary === "string" && input.summary.trim().length > 0) {
    root.ele("summary").txt(input.summary.trim()).up();
  }

  for (const fragment of resolveContextFragments(input, channel)) {
    importXmlDocument(root, fragment.xml);
  }

  return root.end({ prettyPrint: true, headless: true });
}

export function buildMemoryRoutingContextXml(plan = {}) {
  const root = create().ele("memory_routing_context");
  root.ele("summary").txt(String(plan.summary ?? "No memory routing guidance is available.")).up();
  root.ele("request_focus").txt(String(plan.requestFocus ?? "general")).up();
  if (plan.activeBankId) {
    root.ele("active_bank_id").txt(plan.activeBankId).up();
  }
  if (plan.primaryBankId) {
    root.ele("primary_bank_id").txt(plan.primaryBankId).up();
  }
  if (plan.primaryBankTitle) {
    root.ele("primary_bank_title").txt(plan.primaryBankTitle).up();
  }

  const candidateIdsElement = root.ele("candidate_bank_ids");
  for (const bankId of Array.isArray(plan.candidateBankIds) ? plan.candidateBankIds : []) {
    candidateIdsElement.ele("item").txt(bankId).up();
  }
  candidateIdsElement.up();

  const scoredBanksElement = root.ele("scored_banks");
  for (const bank of limitRankedItems(plan.scoredBanks, plan.maxRenderedBankCount)) {
    const item = scoredBanksElement.ele("item", {
      bank_id: bank.bankId,
      score: String(bank.score),
      active: bank.isActive ? "true" : "false"
    });
    if (typeof bank.title === "string" && bank.title.length > 0) {
      item.ele("title").txt(bank.title).up();
    }
    if (typeof bank.intentSummary === "string" && bank.intentSummary.length > 0) {
      item.ele("intent_summary").txt(bank.intentSummary).up();
    }
    const reasons = item.ele("reasons");
    for (const reason of Array.isArray(bank.reasons) ? bank.reasons : []) {
      reasons.ele("item").txt(reason).up();
    }
    reasons.up();
    item.up();
  }
  scoredBanksElement.up();

  return root.end({ prettyPrint: true, headless: true });
}

export function buildToolExposureContextXml(plan = {}) {
  const root = create().ele("tool_exposure_context");
  root.ele("summary").txt(String(plan.summary ?? "No prioritized tool exposure is available.")).up();
  const toolsElement = root.ele("prioritized_tools");
  for (const toolName of Array.isArray(plan.prioritizedToolNames) ? plan.prioritizedToolNames : []) {
    toolsElement.ele("item").txt(toolName).up();
  }
  toolsElement.up();

  const rankingElement = root.ele("scored_tools");
  for (const tool of limitRankedItems(plan.scoredTools, plan.maxRenderedToolCount)) {
    const item = rankingElement.ele("item", {
      name: tool.name,
      score: String(tool.score),
      source: String(tool.source ?? "builtin")
    });
    if (typeof tool.title === "string" && tool.title.length > 0) {
      item.ele("title").txt(tool.title).up();
    }
    if (typeof tool.contractSummary === "string" && tool.contractSummary.length > 0) {
      item.ele("contract_summary").txt(tool.contractSummary).up();
    }
    if (typeof tool.intentSummary === "string" && tool.intentSummary.length > 0) {
      item.ele("intent_summary").txt(tool.intentSummary).up();
    }
    if (tool.provider && typeof tool.provider === "object" && !Array.isArray(tool.provider)) {
      const provider = item.ele("provider", buildProviderAttributes(tool.provider));
      if (typeof tool.provider.summary === "string" && tool.provider.summary.length > 0) {
        provider.ele("summary").txt(tool.provider.summary).up();
      }
      if (typeof tool.provider.sourceId === "string" && tool.provider.sourceId.length > 0) {
        provider.ele("source_id").txt(tool.provider.sourceId).up();
      }
      if (typeof tool.provider.runtime === "string" && tool.provider.runtime.length > 0) {
        provider.ele("runtime").txt(tool.provider.runtime).up();
      }
      if (typeof tool.provider.server === "string" && tool.provider.server.length > 0) {
        provider.ele("server").txt(tool.provider.server).up();
      }
      if (typeof tool.provider.remoteToolName === "string" && tool.provider.remoteToolName.length > 0) {
        provider.ele("remote_tool_name").txt(tool.provider.remoteToolName).up();
      }
      provider.up();
    }
    const reasons = item.ele("reasons");
    for (const reason of Array.isArray(tool.reasons) ? tool.reasons : []) {
      reasons.ele("item").txt(reason).up();
    }
    reasons.up();
    item.up();
  }
  rankingElement.up();

  return root.end({ prettyPrint: true, headless: true });
}

export function buildMcpContextXml(context = {}) {
  const root = create().ele("mcp_context");
  root.ele("summary").txt(String(context.summary ?? "No MCP context is available.")).up();
  root.ele("server_count").txt(String(context.serverCount ?? 0)).up();

  const serversElement = root.ele("servers");
  for (const server of Array.isArray(context.servers) ? context.servers : []) {
    const item = serversElement.ele("item", {
      server_id: String(server.serverId ?? ""),
      transport: String(server.transport ?? ""),
      title: String(server.title ?? server.serverId ?? "")
    });
    if (typeof server.serverInfo?.name === "string" && server.serverInfo.name.length > 0) {
      const serverInfo = item.ele("server_info");
      serverInfo.ele("name").txt(server.serverInfo.name).up();
      if (typeof server.serverInfo.version === "string" && server.serverInfo.version.length > 0) {
        serverInfo.ele("version").txt(server.serverInfo.version).up();
      }
      serverInfo.up();
    }
    const capabilities = item.ele("capabilities");
    capabilities.ele("tools").txt(server.capabilities?.tools ? "true" : "false").up();
    capabilities.ele("resources").txt(server.capabilities?.resources ? "true" : "false").up();
    capabilities.ele("prompts").txt(server.capabilities?.prompts ? "true" : "false").up();
    capabilities.ele("sampling").txt(server.capabilities?.sampling ? "true" : "false").up();
    capabilities.up();
    appendStringItems(item, "tool_names", Array.isArray(server.tools) ? server.tools.map((tool) => tool.name) : []);
    appendStringItems(item, "resource_uris", Array.isArray(server.resources) ? server.resources.map((resource) => resource.uri) : []);
    appendStringItems(item, "prompt_names", Array.isArray(server.prompts) ? server.prompts.map((prompt) => prompt.name) : []);
    item.up();
  }
  serversElement.up();

  return root.end({ prettyPrint: true, headless: true });
}

export function buildExecutionStrategyContextXml(strategy = {}) {
  const root = create().ele("execution_strategy_context");
  root.ele("summary").txt(String(strategy.summary ?? "No execution strategy guidance is available.")).up();
  root.ele("recommended_mode").txt(String(strategy.recommendedMode ?? "direct_tool_or_answer")).up();
  root.ele("complexity").txt(String(strategy.complexity ?? "low")).up();
  root.ele("risk_level").txt(String(strategy.riskLevel ?? "low")).up();
  if (typeof strategy.sourceKind === "string" && strategy.sourceKind.length > 0) {
    root.ele("source_kind").txt(strategy.sourceKind).up();
  }
  appendStringItems(root, "reasons", Array.isArray(strategy.reasons) ? strategy.reasons : []);
  return root.end({ prettyPrint: true, headless: true });
}

export function buildTurnDirectiveContextXml(directive = {}) {
  const root = create().ele("turn_directive_context");
  root.ele("summary").txt(String(directive.summary ?? "No turn directive is available.")).up();
  if (typeof directive.preferredKind === "string" && directive.preferredKind.length > 0) {
    root.ele("preferred_kind").txt(directive.preferredKind).up();
  }
  if (typeof directive.confidence === "string" && directive.confidence.length > 0) {
    root.ele("confidence").txt(directive.confidence).up();
  }
  appendStringItems(root, "allowed_kinds", Array.isArray(directive.allowedKinds) ? directive.allowedKinds : []);
  appendStringItems(root, "reasons", Array.isArray(directive.reasons) ? directive.reasons : []);
  return root.end({ prettyPrint: true, headless: true });
}

function resolveContextFragments(input, channel) {
  const fragments = Array.isArray(input.fragments) && input.fragments.length > 0
    ? input.fragments
    : [
      input.sceneContextXml
        ? createContextFragment({
          fragmentId: "scene_context",
          xml: input.sceneContextXml,
          priority: 100,
          channels: ["system", "follow_up"]
        })
        : null,
      input.memoryBankContextXml
        ? createContextFragment({
          fragmentId: "memory_bank_context",
          xml: input.memoryBankContextXml,
          priority: 120,
          channels: ["system", "follow_up"]
        })
        : null
    ].filter(Boolean);

  return sortContextFragments(filterContextFragmentsByChannel(fragments, channel));
}

function importXmlDocument(parent, xml) {
  if (typeof xml !== "string" || xml.trim().length === 0) {
    return;
  }

  parent.import(create(xml.trim()).root());
}

function buildProviderAttributes(provider) {
  const attributes = {};

  if (typeof provider.kind === "string" && provider.kind.length > 0) {
    attributes.kind = provider.kind;
  }
  if (typeof provider.transport === "string" && provider.transport.length > 0) {
    attributes.transport = provider.transport;
  }

  return attributes;
}

function limitRankedItems(items, maxCount) {
  const normalized = Array.isArray(items) ? items : [];
  if (!Number.isInteger(maxCount) || maxCount <= 0) {
    return normalized;
  }

  return normalized.slice(0, maxCount);
}

function appendStringItems(parent, elementName, values) {
  const container = parent.ele(elementName);
  for (const value of Array.isArray(values) ? values : []) {
    if (typeof value !== "string" || value.length === 0) {
      continue;
    }
    container.ele("item").txt(value).up();
  }
  container.up();
}
