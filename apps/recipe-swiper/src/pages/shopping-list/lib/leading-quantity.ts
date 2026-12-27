import { z } from "zod";
import {
  CategoryItemNameSchema,
  type CategoryItemName,
  type ShoppingListItemName,
} from "@/shared/api";

const TokenLengthSchema = z.number().int().nonnegative().brand<"TokenLength">();
type TokenLength = z.infer<typeof TokenLengthSchema>;

const NumberValueSchema = z.number().brand<"NumberValue">();
type NumberValue = z.infer<typeof NumberValueSchema>;

const UnitSchema = z.enum([
  "Pound",
  "Ounce",
  "Kilogram",
  "Gramme",
  "Cup",
  "TableSpoon",
  "DessertSpoon",
  "Teaspoon",
  "Litre",
  "Millilitre",
  "Gallon",
  "Quart",
  "Pint",
  "FluidOunce",
  "NonScalableUnit",
]);
type Unit = z.infer<typeof UnitSchema>;

type NumberToken = { length: TokenLength; value: NumberValue };
type UnitToken = { length: TokenLength; unit: Unit };
type TokenKind = "WhiteSpace" | "QuantityRange" | "NumberRange" | "Quantity" | "Number" | "Generic";
type Token = { kind: TokenKind; length: TokenLength };

const ALL_UNIT_FORMATS: readonly (readonly [Unit, readonly string[]])[] = [
  ["Pound", ["pound", "pounds", "lb.", "lb", "lbs.", "lbs"]],
  ["Ounce", ["ounce", "oz.", "oz", "ounces", "ozs.", "ozs"]],
  ["Kilogram", ["kg", "kilograms", "kilogram", "kilos", "kilo"]],
  ["Gramme", ["g", "grams", "gram", "g.", "gr."]],
  ["Cup", ["cup", "cups", "c.", "c", "cp"]],
  [
    "TableSpoon",
    ["tablespoon", "tablespoons", "tbsp.", "tbsp", "tbsps.", "tbsps", "tbs.", "tbs", "tb.", "tb"],
  ],
  ["DessertSpoon", ["dessertspoon", "dessertspoons"]],
  ["Teaspoon", ["teaspoon", "teaspoons", "tsps.", "tsps", "tsp.", "tsp", "ts.", "ts"]],
  ["Litre", ["litre", "litres", "l.", "l", "ltr.", "ltr"]],
  ["Millilitre", ["ml", "millilitre", "millilitres", "ml."]],
  ["Gallon", ["gallon", "gallons"]],
  ["Quart", ["quart", "quarts"]],
  ["Pint", ["pint", "pints", "pt.", "pt", "pts.", "pts"]],
  [
    "FluidOunce",
    [
      "fluid ounce",
      "fluid ounces",
      "fl. oz.",
      "fl. oz",
      "fl-oz",
      "floz.",
      "floz",
      "fl oz.",
      "fl oz",
    ],
  ],
  [
    "NonScalableUnit",
    [
      "in",
      "inch",
      "inches",
      '"',
      "”",
      "“",
      "percent",
      "%",
      "cm",
      "mm",
      "days",
      "day",
      "hours",
      "hour",
      "minutes",
      "minute",
      "seconds",
      "second",
      "degrees",
      "°",
      "round",
      "th",
      "ths",
    ],
  ],
];

const NUMBERS_AS_WORDS: readonly (readonly [string, number])[] = [
  ["zero", 0],
  ["one", 1],
  ["two", 2],
  ["three", 3],
  ["four", 4],
  ["five", 5],
  ["six", 6],
  ["seven", 7],
  ["eight", 8],
  ["nine", 9],
  ["ten", 10],
  ["eleven", 11],
  ["twelve", 12],
];

const VULGAR_FRACTIONS: ReadonlyMap<string, readonly [string, string]> = new Map([
  ["¼", ["1", "4"]],
  ["½", ["1", "2"]],
  ["¾", ["3", "4"]],
  ["⅓", ["1", "3"]],
  ["⅔", ["2", "3"]],
  ["⅕", ["1", "5"]],
  ["⅖", ["2", "5"]],
  ["⅗", ["3", "5"]],
  ["⅘", ["4", "5"]],
  ["⅙", ["1", "6"]],
  ["⅚", ["5", "6"]],
  ["⅐", ["1", "7"]],
  ["⅛", ["1", "8"]],
  ["⅜", ["3", "8"]],
  ["⅝", ["5", "8"]],
  ["⅞", ["7", "8"]],
  ["⅑", ["1", "9"]],
  ["⅒", ["1", "10"]],
]);

const WS = String.raw`[\f\n\r\t\v\x85\p{Z}]`;
const D = String.raw`(?:(?![\u{10000}-\u{10FFFF}])\p{Nd})`;

function dotnetRegex(source: string): RegExp {
  return new RegExp(source, "iu");
}

const WHITESPACE = dotnetRegex(`^${WS}+`);
const QUANTITY_SEPARATOR = dotnetRegex(`^${WS}*(and|&)?${WS}*`);
const NUMBER_UNIT_SEPARATOR = dotnetRegex(`^(${WS}+|-)`);
const RANGE_SEPARATOR_DASH = dotnetRegex(`^${WS}*-${WS}*`);
const RANGE_SEPARATOR_TO = dotnetRegex(`^${WS}*to${WS}*`);
const GENERIC = dotnetRegex(`(?:(?!${WS})(?!${D})[^])+`);
const FRACTION = dotnetRegex(`^((${D}+)${WS}*(${WS}+|-|&|and|and a)${WS}*)?((${D}+)[/⁄](${D}+))`);
const VULGAR_FRACTION = dotnetRegex(
  `^((${D}+)${WS}*(${WS}*|-|&|and|and a)${WS}*)?(¼|½|¾|⅓|⅔|⅕|⅖|⅗|⅘|⅙|⅚|⅐|⅛|⅜|⅝|⅞|⅑|⅒)`,
);
const DECIMAL = dotnetRegex(`^${D}*[.|,]?${D}+`);
const TRIM = new RegExp(`^${WS}+|${WS}+$`, "gu");

const IS_DIGIT = /^\p{Nd}$/u;
const IS_LETTER = /^\p{L}$/u;
const ASCII_UPPER = /[A-Z]/gu;
const ASCII_DIGITS = /^[0-9]+$/u;
const INVARIANT_FLOAT = /^[0-9]*\.?[0-9]+$/u;
const INT32_MAX = 2_147_483_647;

function length(value: number): TokenLength {
  return TokenLengthSchema.parse(value);
}

function single(value: number): NumberValue {
  return NumberValueSchema.parse(Math.fround(value));
}

function startsWithWord(s: string, word: string): boolean {
  if (s.length < word.length) return false;
  const head = s.slice(0, word.length).replaceAll(ASCII_UPPER, (c) => c.toLowerCase());
  if (head !== word) return false;
  const next = s.charAt(word.length);
  return next === "" || !IS_LETTER.test(next);
}

function tryParseInt(digits: string): number {
  if (!ASCII_DIGITS.test(digits)) return 0;
  const value = Number(digits);
  return value > INT32_MAX ? 0 : value;
}

function parseNumber(s: string): NumberToken | null {
  for (const [word, value] of NUMBERS_AS_WORDS) {
    if (startsWithWord(s, word)) return { length: length(word.length), value: single(value) };
  }
  let whole = "";
  let numerator = "";
  let denominator = "";
  let match = FRACTION.exec(s);
  if (match === null) {
    match = VULGAR_FRACTION.exec(s);
    if (match !== null) {
      whole = match[2] ?? "";
      const fraction = VULGAR_FRACTIONS.get(match[4] ?? "");
      if (fraction !== undefined) [numerator, denominator] = fraction;
    }
  } else {
    whole = match[2] ?? "";
    numerator = match[5] ?? "";
    denominator = match[6] ?? "";
  }
  if (match !== null && (whole !== "" || numerator !== "")) {
    const wholeValue = whole === "" ? 0 : tryParseInt(whole);
    const denominatorValue = tryParseInt(denominator);
    if (denominatorValue > 0) {
      const improper = Number(
        BigInt.asIntN(32, BigInt(tryParseInt(numerator) + Math.imul(wholeValue, denominatorValue))),
      );
      return {
        length: length(match[0].length),
        value: single(Math.fround(improper) / Math.fround(denominatorValue)),
      };
    }
  }
  const decimal = DECIMAL.exec(s);
  if (decimal === null) return null;
  const normalized = decimal[0].replaceAll(",", ".");
  if (!INVARIANT_FLOAT.test(normalized)) return null;
  return { length: length(decimal[0].length), value: single(Number(normalized)) };
}

function parseUnit(s: string): UnitToken | null {
  for (const [unit, formats] of ALL_UNIT_FORMATS) {
    const format = formats.find((f) => startsWithWord(s, f));
    if (format !== undefined) return { length: length(format.length), unit };
  }
  return null;
}

function matchedLength(regex: RegExp, s: string): number {
  return regex.exec(s)?.[0].length ?? 0;
}

function parseRangeSeparator(s: string): number | null {
  const match = RANGE_SEPARATOR_DASH.exec(s) ?? RANGE_SEPARATOR_TO.exec(s);
  return match === null ? null : match[0].length;
}

function parseQuantity(s: string): number | null {
  const number = parseNumber(s);
  if (number === null) return null;
  let rest = s.slice(number.length);
  const separator = matchedLength(NUMBER_UNIT_SEPARATOR, rest);
  rest = rest.slice(separator);
  const unit = parseUnit(rest);
  if (unit === null) return null;
  const first = number.length + separator + unit.length;
  rest = rest.slice(unit.length);
  const quantitySeparator = matchedLength(QUANTITY_SEPARATOR, rest);
  rest = rest.slice(quantitySeparator);
  const number2 = parseNumber(rest);
  if (number2 === null) return first;
  rest = rest.slice(number2.length);
  const separator2 = matchedLength(NUMBER_UNIT_SEPARATOR, rest);
  rest = rest.slice(separator2);
  const unit2 = parseUnit(rest);
  if (unit2 === null) return first;
  const combines =
    (unit.unit === "Pound" && unit2.unit === "Ounce") ||
    (unit.unit === "Cup" && unit2.unit === "TableSpoon");
  if (!combines) return first;
  return first + quantitySeparator + number2.length + separator2 + unit2.length;
}

function parseQuantityRange(s: string): number | null {
  const number = parseNumber(s);
  if (number === null) return null;
  const separator = parseRangeSeparator(s.slice(number.length));
  if (separator === null) return null;
  const quantity = parseQuantity(s.slice(number.length + separator));
  if (quantity === null) return null;
  return number.length + separator + quantity;
}

function parseNumberRange(s: string): number | null {
  const number = parseNumber(s);
  if (number === null) return null;
  const separator = parseRangeSeparator(s.slice(number.length));
  if (separator === null) return null;
  const number2 = parseNumber(s.slice(number.length + separator));
  if (number2 === null || number2.value < number.value) return null;
  return number.length + separator + number2.length;
}

function token(kind: TokenKind, tokenLength: number | null): Token | null {
  return tokenLength === null ? null : { kind, length: length(tokenLength) };
}

function getToken(s: string): Token | null {
  return (
    token("WhiteSpace", WHITESPACE.exec(s)?.[0].length ?? null) ??
    token("QuantityRange", parseQuantityRange(s)) ??
    token("NumberRange", parseNumberRange(s)) ??
    token("Quantity", parseQuantity(s)) ??
    token("Number", parseNumber(s)?.length ?? null) ??
    token("Generic", GENERIC.exec(s)?.[0].length ?? null)
  );
}

const NUMERIC_KINDS: ReadonlySet<TokenKind> = new Set([
  "QuantityRange",
  "Quantity",
  "NumberRange",
  "Number",
]);

function ingredientWithFirstNumericTokenRemoved(s: string): string | null {
  if (s.length > 0 && !IS_DIGIT.test(s.charAt(0))) return s;
  let pos = 0;
  while (pos <= s.length) {
    const next = getToken(s.slice(pos));
    if (next === null) break;
    if (NUMERIC_KINDS.has(next.kind)) {
      return s.slice(pos + next.length).replaceAll(TRIM, "");
    }
    if (next.kind !== "WhiteSpace") return s;
    pos += next.length;
  }
  return null;
}

export function withoutLeadingQuantity(name: ShoppingListItemName): CategoryItemName {
  const rest = ingredientWithFirstNumericTokenRemoved(name);
  return CategoryItemNameSchema.parse(rest === null || rest === "" ? name : rest);
}
