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
const style = envelope.input.style ?? "identity";
const renderedCore = renderText(envelope.input.text, style);
const renderedText = `${envelope.config.PREFIX}${renderedCore}${envelope.config.SUFFIX}`;

process.stdout.write(
  JSON.stringify({
    summary: `Echoed text with ${style} style.`,
    outputs: {
      renderedText,
      style,
      length: renderedText.length
    },
    artifactDrafts: []
  })
);

function renderText(text, style) {
  switch (style) {
    case "upper":
      return text.toUpperCase();
    case "lower":
      return text.toLowerCase();
    default:
      return text;
  }
}
