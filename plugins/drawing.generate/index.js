import parseJson from "json-parse-even-better-errors";

async function readStdin() {
  const chunks = [];
  for await (const chunk of process.stdin) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
  }
  return Buffer.concat(chunks).toString("utf8");
}

const rawEnvelope = await readStdin();
const envelope = parseJson(rawEnvelope);
const width = envelope.input.width ?? envelope.config.DEFAULT_WIDTH;
const height = envelope.input.height ?? envelope.config.DEFAULT_HEIGHT;
const background = envelope.input.background ?? envelope.config.BACKGROUND;
const accent = envelope.input.accent ?? envelope.config.ACCENT;
const prompt = envelope.input.prompt;

const svg = [
  `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`,
  `  <rect width="100%" height="100%" fill="${background}" rx="24" />`,
  `  <circle cx="${Math.round(width * 0.78)}" cy="${Math.round(height * 0.22)}" r="${Math.round(Math.min(width, height) * 0.12)}" fill="${accent}" opacity="0.85" />`,
  `  <text x="48" y="${Math.round(height / 2)}" fill="#111827" font-size="36" font-family="Segoe UI, sans-serif">${escapeXml(prompt)}</text>`,
  `  <text x="48" y="${Math.round(height / 2) + 52}" fill="#475569" font-size="20" font-family="Segoe UI, sans-serif">Generated locally by drawing.generate</text>`,
  `</svg>`
].join("\n");

process.stdout.write(
  JSON.stringify({
    summary: `Generated 1 SVG image for prompt \"${prompt}\".`,
    outputs: {
      prompt,
      width,
      height,
      background,
      accent
    },
    artifactDrafts: [
      {
        kind: "image",
        extension: "svg",
        label: prompt,
        text: svg,
        metadata: {
          prompt,
          width,
          height,
          background,
          accent
        }
      }
    ]
  })
);

function escapeXml(value) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}
