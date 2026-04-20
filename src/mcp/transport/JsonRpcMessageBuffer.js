export class JsonRpcMessageBuffer {
  constructor() {
    this.buffer = Buffer.alloc(0);
  }

  push(chunk) {
    if (!chunk || chunk.length === 0) {
      return [];
    }

    this.buffer = Buffer.concat([this.buffer, chunk]);
    const messages = [];

    while (true) {
      const headerEndIndex = this.buffer.indexOf("\r\n\r\n");
      if (headerEndIndex === -1) {
        break;
      }

      const headerText = this.buffer.slice(0, headerEndIndex).toString("utf8");
      const contentLength = parseContentLength(headerText);
      if (!Number.isInteger(contentLength) || contentLength < 0) {
        throw new Error("Invalid MCP Content-Length header.");
      }

      const messageStart = headerEndIndex + 4;
      const messageEnd = messageStart + contentLength;
      if (this.buffer.length < messageEnd) {
        break;
      }

      const payload = this.buffer.slice(messageStart, messageEnd).toString("utf8");
      messages.push(JSON.parse(payload));
      this.buffer = this.buffer.slice(messageEnd);
    }

    return messages;
  }
}

export function encodeJsonRpcMessage(message) {
  const payload = Buffer.from(JSON.stringify(message), "utf8");
  const header = Buffer.from(`Content-Length: ${payload.byteLength}\r\n\r\n`, "utf8");
  return Buffer.concat([header, payload]);
}

function parseContentLength(headerText) {
  const lines = headerText.split("\r\n");
  for (const line of lines) {
    const [name, value] = line.split(":");
    if (typeof name === "string" && name.trim().toLowerCase() === "content-length") {
      return Number.parseInt(String(value ?? "").trim(), 10);
    }
  }

  return null;
}
