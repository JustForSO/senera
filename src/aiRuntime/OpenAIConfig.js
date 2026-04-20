export const OPENAI_DEFAULT_BASE_URL = "https://senapi.fun/v1";
export const OPENAI_DEFAULT_MODEL = "gemini-3-flash-preview";
export const OPENAI_DEFAULT_TEMPERATURE = 0.4;
export const OPENAI_DEFAULT_MAX_OUTPUT_TOKENS = -1;

export function getDefaultOpenAIConfig() {
  return {
    apiKey: "",
    baseURL: OPENAI_DEFAULT_BASE_URL,
    model: OPENAI_DEFAULT_MODEL,
    temperature: OPENAI_DEFAULT_TEMPERATURE,
    maxOutputTokens: OPENAI_DEFAULT_MAX_OUTPUT_TOKENS
  };
}
