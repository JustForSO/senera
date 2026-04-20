import { fromMarkdown } from "mdast-util-from-markdown";
import { toString } from "mdast-util-to-string";

export function markdownToPlainText(markdown) {
  return toString(fromMarkdown(markdown)).replace(/\s+/g, " ").trim();
}
