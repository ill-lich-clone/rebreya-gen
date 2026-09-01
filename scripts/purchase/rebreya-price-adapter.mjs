const REBREYA_MAIN_ID = "rebreya-main";

const DENOMINATION_BY_LABEL = Object.freeze({
  пм: "pp",
  pp: "pp",
  эм: "ep",
  ep: "ep",
  зм: "gp",
  gp: "gp",
  см: "sp",
  sp: "sp",
  мм: "cp",
  cp: "cp"
});

export const REBREYA_DENOMINATION_LABELS = Object.freeze({
  pp: "пм",
  gp: "зм",
  ep: "эм",
  sp: "см",
  cp: "мм"
});

function cleanText(value) {
  return typeof value === "string" ? value.trim() : "";
}

function decodePriceText(value) {
  return cleanText(value)
    .replaceAll("&nbsp;", " ")
    .replaceAll("&#160;", " ")
    .replaceAll("&times;", "*")
    .replaceAll("×", "*")
    .replace(/\s+/gu, " ")
    .trim();
}

function readSignature(flags) {
  try {
    const parsed = JSON.parse(cleanText(flags?.signature));
    return parsed && typeof parsed === "object" ? parsed : {};
  }
  catch {
    return {};
  }
}

function readDescriptionPrice(item) {
  const html = cleanText(item?.system?.description?.value);
  if (!html) return "";
  const match = /<strong[^>]*>\s*Цена\s*:\s*<\/strong>\s*([^<]+)/iu.exec(html);
  return decodePriceText(match?.[1]);
}

export function isRebreyaMagicItem(item) {
  const flags = item?.flags?.[REBREYA_MAIN_ID] ?? {};
  const sourceType = cleanText(flags.sourceType).toLowerCase().replace(/[\s_-]+/gu, "");
  return sourceType === "magicitem" && Boolean(cleanText(flags.magicItemId));
}

export function readRebreyaMagicCostText(item) {
  if (!isRebreyaMagicItem(item)) return "";
  const flags = item?.flags?.[REBREYA_MAIN_ID] ?? {};
  return readDescriptionPrice(item)
    || decodePriceText(flags.costText)
    || decodePriceText(readSignature(flags).costText);
}

export function isSafePurchasePriceFormula(value) {
  const formula = cleanText(value).replace(/\s+/gu, "");
  if (!formula || !/\d*d\d+/iu.test(formula)) return false;
  if (!/^[\d.dkhli()+\-*/]+$/iu.test(formula)) return false;
  const withoutDice = formula.replace(/\d*d\d+(?:k[hl]\d+)?/giu, "1");
  return !/[a-zа-я]/iu.test(withoutDice);
}

export function parseRebreyaMagicPrice(item) {
  const sourceText = readRebreyaMagicCostText(item);
  const match = /^(.+?)\s*(пм|pp|эм|ep|зм|gp|см|sp|мм|cp)$/iu.exec(sourceText);
  if (!match) return null;

  const denomination = DENOMINATION_BY_LABEL[match[2].toLowerCase()];
  const expression = match[1].trim();
  if (isSafePurchasePriceFormula(expression)) {
    return { kind: "formula", formula: expression.replace(/\s+/gu, ""), denomination, sourceText };
  }

  const numericText = expression.replace(/[\s ]/gu, "").replace(",", ".");
  if (!/^\d+(?:\.\d+)?$/u.test(numericText)) return null;
  const value = Number(numericText);
  return Number.isFinite(value) && value >= 0
    ? { kind: "fixed", value, denomination, sourceText }
    : null;
}

export function formatRebreyaPrice(value, denomination) {
  return `${value} ${REBREYA_DENOMINATION_LABELS[denomination] ?? denomination}`;
}
