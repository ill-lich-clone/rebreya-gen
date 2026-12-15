/** Read a TableResult without touching the deprecated v14 text/getChatText shims. */
export function extractTableResultText(result) {
  if (!result) return "";
  if (typeof result === "string") return result;
  const name = String(result.name ?? "").trim();
  if (result.type === "document" && result.documentUuid) {
    return `@UUID[${result.documentUuid}]${name ? `{${name}}` : ""}`;
  }
  const description = String(result.description ?? "").trim();
  if (description || name) return description || name;
  if (result.description != null) {
    const stored = Object.getOwnPropertyDescriptor(result, "text")?.value
      ?? Object.getOwnPropertyDescriptor(result._source ?? {}, "text")?.value;
    return String(stored ?? "");
  }
  if (typeof result.getChatText === "function") return String(result.getChatText() ?? "");
  return String(result.text ?? result._source?.text ?? "");
}
