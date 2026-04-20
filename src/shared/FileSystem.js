import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

import parseJson from "json-parse-even-better-errors";

export async function readRequiredText(filePath) {
  return readFile(filePath, "utf8");
}

export async function readOptionalText(filePath) {
  try {
    return await readRequiredText(filePath);
  } catch (error) {
    if (isMissingFileError(error)) {
      return null;
    }
    throw error;
  }
}

export async function readRequiredJson(filePath) {
  return parseJson(await readRequiredText(filePath));
}

export async function readOptionalJson(filePath) {
  const content = await readOptionalText(filePath);
  return content ? parseJson(content) : null;
}

export async function writeJsonFile(filePath, value) {
  await mkdir(dirname(filePath), { recursive: true });
  await writeFile(filePath, `${JSON.stringify(value, null, 2)}\n`, "utf8");
}

export function isMissingFileError(error) {
  return !!error && typeof error === "object" && error.code === "ENOENT";
}
