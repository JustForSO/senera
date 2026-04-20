export function asRecord(value, message) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error(message);
  }

  return value;
}

export function asString(value, message) {
  if (typeof value !== "string" || value.length === 0) {
    throw new Error(message);
  }

  return value;
}

export function asOptionalString(value) {
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

export function escapeJsonPointer(segment) {
  return segment.replaceAll("~", "~0").replaceAll("/", "~1");
}

export function normalizePosition(value) {
  if (typeof value !== "number" || Number.isNaN(value)) {
    return null;
  }

  return value + 1;
}
