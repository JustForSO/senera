export const DEFAULT_TIME_ZONE = "Asia/Shanghai";

const zonedFormatters = new Map();

export function formatZonedTimestamp(value, timeZone = DEFAULT_TIME_ZONE) {
  const date = value instanceof Date ? value : new Date(value);
  const formatter = getZonedFormatter(timeZone);
  const parts = formatter.formatToParts(date);
  const mappedParts = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  const offset = normalizeOffset(mappedParts.timeZoneName);

  return `${mappedParts.year}-${mappedParts.month}-${mappedParts.day}T${mappedParts.hour}:${mappedParts.minute}:${mappedParts.second}.${mappedParts.fractionalSecond}${offset}`;
}

export function formatZonedTimestampToken(value, timeZone = DEFAULT_TIME_ZONE) {
  const date = value instanceof Date ? value : new Date(value);
  const formatter = getZonedFormatter(timeZone);
  const parts = formatter.formatToParts(date);
  const mappedParts = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  const offsetToken = formatOffsetToken(mappedParts.timeZoneName);

  return [
    `${mappedParts.year}_${mappedParts.month}_${mappedParts.day}`,
    `T${mappedParts.hour}_${mappedParts.minute}_${mappedParts.second}_${mappedParts.fractionalSecond}`,
    offsetToken
  ].join("_");
}

function getZonedFormatter(timeZone) {
  const cacheKey = timeZone;
  if (!zonedFormatters.has(cacheKey)) {
    zonedFormatters.set(
      cacheKey,
      new Intl.DateTimeFormat("en-CA", {
        timeZone,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        fractionalSecondDigits: 3,
        hour12: false,
        timeZoneName: "longOffset"
      })
    );
  }

  return zonedFormatters.get(cacheKey);
}

function normalizeOffset(value) {
  if (!value || value === "GMT") {
    return "+00:00";
  }

  return value.replace("GMT", "");
}

function formatOffsetToken(value) {
  const offset = normalizeOffset(value);
  const sign = offset.startsWith("-") ? "minus" : "plus";
  const normalized = offset.slice(1).split(":");
  const [hours = "00", minutes = "00"] = normalized;
  return `utc_${sign}_${hours}_${minutes}`;
}
