import {
  XML_ATTRIBUTE_PREFIX,
  XML_TEXT_NODE_NAME
} from "./XmlBaselineConstants.js";
import { escapeJsonPointer } from "./XmlValueUtilities.js";

export function normalizeXmlNode(node, elementPath, locations) {
  const pointerMap = {};
  const value = normalizeNode(node, elementPath, "", locations, pointerMap);
  pointerMap[""] = lookupLocation(locations, elementPath);

  return {
    value,
    pointerMap
  };
}

function normalizeNode(node, elementPath, pointer, locations, pointerMap) {
  if (typeof node === "string" || typeof node === "number" || typeof node === "boolean") {
    pointerMap[pointer] = lookupLocation(locations, elementPath);
    return node;
  }

  if (node === null || node === undefined) {
    pointerMap[pointer] = lookupLocation(locations, elementPath);
    return "";
  }

  if (Array.isArray(node)) {
    pointerMap[pointer] = lookupLocation(locations, elementPath);
    return node.map((item, index) =>
      normalizeNode(item, `${elementPath}[${index}]`, `${pointer}/${index}`, locations, pointerMap)
    );
  }

  const record = node;
  const childKeys = Object.keys(record).filter(
    (key) => !key.startsWith(XML_ATTRIBUTE_PREFIX) && key !== XML_TEXT_NODE_NAME
  );
  const textValue = record[XML_TEXT_NODE_NAME];

  if (childKeys.length === 0) {
    pointerMap[pointer] = lookupLocation(locations, elementPath);
    if (typeof textValue === "string" || typeof textValue === "number" || typeof textValue === "boolean") {
      return textValue;
    }
    return "";
  }

  if (childKeys.length === 1 && childKeys[0] === "item") {
    const items = Array.isArray(record.item) ? record.item : [record.item];
    pointerMap[pointer] = lookupLocation(locations, elementPath);
    return items.map((item, index) =>
      normalizeNode(item, `${elementPath}/item[${index}]`, `${pointer}/${index}`, locations, pointerMap)
    );
  }

  const output = {};
  pointerMap[pointer] = lookupLocation(locations, elementPath);

  for (const key of childKeys) {
    const child = record[key];
    const nextPointer = `${pointer}/${escapeJsonPointer(key)}`;
    if (Array.isArray(child)) {
      output[key] = child.map((item, index) =>
        normalizeNode(
          item,
          `${elementPath}/${key}[${index}]`,
          `${nextPointer}/${index}`,
          locations,
          pointerMap
        )
      );
      continue;
    }

    output[key] = normalizeNode(child, `${elementPath}/${key}[0]`, nextPointer, locations, pointerMap);
  }

  return output;
}

function lookupLocation(locations, path) {
  return (
    locations[path] ?? {
      path,
      line: null,
      column: null
    }
  );
}
