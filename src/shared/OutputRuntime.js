export const DEFAULT_OUTPUT_RUNTIME = Object.freeze({
  outputsDir: ".outputs",
  serverHost: "127.0.0.1",
  serverPort: 4310,
  artifactRoutePath: "/artifacts"
});

export const OUTPUT_DIRECTORY_NAMES = Object.freeze({
  artifacts: "artifacts",
  records: "records"
});

export const OUTPUT_SERVER_PATHS = Object.freeze({
  health: "/healthz"
});

const SIZE_PRECISION_DIGITS = 6;

export function resolveOutputServerConfig(options = {}) {
  const host = options.host ?? DEFAULT_OUTPUT_RUNTIME.serverHost;
  const port = options.port ?? DEFAULT_OUTPUT_RUNTIME.serverPort;
  const routePath = normalizeRoutePath(options.routePath ?? DEFAULT_OUTPUT_RUNTIME.artifactRoutePath);
  const origin = options.origin ?? buildOutputServerOrigin({ host, port });

  return {
    host,
    port,
    origin,
    routePath
  };
}

export function buildOutputServerOrigin({ host, port }) {
  return `http://${host}:${port}`;
}

export function buildArtifactUrl(serverConfig, artifactId, extension) {
  const origin = removeTrailingSlash(serverConfig.origin);
  const routePath = normalizeRoutePath(serverConfig.routePath);
  return `${origin}${routePath}/${encodeURIComponent(artifactId)}.${sanitizeUrlExtension(extension)}`;
}

export function parseArtifactFileToken(fileToken) {
  const match = /^(.+)\.([a-zA-Z0-9]+)$/.exec(fileToken);
  if (!match) {
    return null;
  }

  return {
    artifactId: decodeURIComponent(match[1]),
    extension: match[2].toLowerCase()
  };
}

export function formatSizeMB(sizeBytes) {
  return Number((sizeBytes / (1024 * 1024)).toFixed(SIZE_PRECISION_DIGITS));
}

export function normalizeRoutePath(value) {
  const trimmed = trimSlashes(value);
  return trimmed ? `/${trimmed}` : DEFAULT_OUTPUT_RUNTIME.artifactRoutePath;
}

export function splitPathSegments(pathname) {
  const trimmed = trimSlashes(pathname);
  return trimmed ? trimmed.split("/") : [];
}

export function startsWithPathSegments(pathSegments, prefixSegments) {
  if (pathSegments.length < prefixSegments.length) {
    return false;
  }

  return prefixSegments.every((segment, index) => pathSegments[index] === segment);
}

function sanitizeUrlExtension(value) {
  return String(value).replace(/[^a-zA-Z0-9]/g, "").toLowerCase() || "dat";
}

function trimSlashes(value) {
  return String(value).replace(/^\/+|\/+$/g, "");
}

function removeTrailingSlash(value) {
  return String(value).replace(/\/+$/g, "");
}
