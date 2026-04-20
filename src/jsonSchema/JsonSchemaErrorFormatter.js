export function formatJsonSchemaErrors(errors) {
  if (errors.length === 0) {
    return "";
  }

  return errors
    .map((error) => {
      const path = error.instancePath || "/";
      const message = error.message ?? "schema validation failed";
      return `${path} ${message}`;
    })
    .join("; ");
}
