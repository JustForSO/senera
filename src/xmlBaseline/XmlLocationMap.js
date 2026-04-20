import { SaxesParser } from "saxes";

import { normalizePosition } from "./XmlValueUtilities.js";

export function buildXmlLocationMap(xml) {
  const saxes = new SaxesParser({ xmlns: false, position: true });
  const locations = {};
  const stack = [];

  saxes.on("opentag", (tag) => {
    const parent = stack.at(-1);
    const tagName = tag.name;
    let path = `/${tagName}[0]`;

    if (parent) {
      const index = parent.childCounts.get(tagName) ?? 0;
      parent.childCounts.set(tagName, index + 1);
      path = `${parent.path}/${tagName}[${index}]`;
    }

    locations[path] = {
      path,
      line: normalizePosition(saxes.line),
      column: normalizePosition(saxes.column)
    };

    stack.push({
      path,
      childCounts: new Map()
    });
  });

  saxes.on("closetag", () => {
    stack.pop();
  });

  saxes.write(xml).close();
  return locations;
}
