export function estimateTextTokens(value) {
  const text = String(value ?? "").trim();
  if (text.length === 0) {
    return 0;
  }

  return Math.max(1, Math.ceil(text.length / 4));
}

export function estimateStructuredTokens(value) {
  if (typeof value === "string") {
    return estimateTextTokens(value);
  }

  if (value === undefined || value === null) {
    return 0;
  }

  return estimateTextTokens(JSON.stringify(value));
}

export function estimateToolSummaryTokens(tool) {
  return estimateStructuredTokens({
    name: tool?.name,
    title: tool?.title,
    description: tool?.description,
    keywords: tool?.keywords,
    inputTypeSummary: tool?.inputTypeSummary,
    whenToUse: tool?.whenToUse,
    whenNotToUse: tool?.whenNotToUse,
    requiredInputs: tool?.requiredInputs,
    optionalInputs: tool?.optionalInputs
  });
}

export function estimateToolSkillTokens(skill) {
  const sectionText = Array.isArray(skill?.sections)
    ? skill.sections.flatMap((section) => [
      section?.title,
      section?.content,
      ...(Array.isArray(section?.items) ? section.items : [])
    ]).join(" ")
    : "";

  return estimateTextTokens([
    skill?.name,
    skill?.title,
    skill?.description,
    sectionText,
    skill?.skillMarkdown
  ].filter((value) => typeof value === "string" && value.trim().length > 0).join(" "));
}

export function budgetRankedItems(items, budget, estimateCost) {
  const selected = [];
  let totalCost = 0;

  for (const item of Array.isArray(items) ? items : []) {
    const cost = Math.max(1, Number(estimateCost(item)) || 0);
    if (selected.length > 0 && totalCost + cost > budget) {
      continue;
    }

    selected.push(item);
    totalCost += cost;
  }

  return {
    items: selected,
    totalCost
  };
}
