import { z } from "zod";

export const WordSchema = z.string().brand<"Word">();
export type Word = z.infer<typeof WordSchema>;

export const AppLanguageCodeSchema = z.enum([
  "da",
  "de",
  "en",
  "es",
  "fr",
  "it",
  "nl",
  "nb",
  "pt",
  "sv",
  "fi",
  "zh-Hans",
  "zh-Hant",
  "ja",
  "ko",
]);
export type AppLanguageCode = z.infer<typeof AppLanguageCodeSchema>;

type Rule = (word: Word) => Word | null;

function rule(pattern: string, replacement: string): Rule {
  const source = pattern.endsWith("$") ? `${pattern.slice(0, -1)}(?=\\n?$)` : pattern;
  const test = new RegExp(source, "iu");
  const replaceAll = new RegExp(source, "giu");
  return (word) =>
    test.test(word) ? WordSchema.parse(word.replaceAll(replaceAll, replacement)) : null;
}

const GOOSE_PLURAL = rule("(g)oose$", "$1eese");
const GOOSE_SINGULAR = rule("(g)eese$", "$1oose");

const PLURALS: readonly Rule[] = [
  rule("$", "s"),
  rule("s$", "s"),
  rule("(octop|)us$", "$1i"),
  rule("(tomat|potat)o$", "$1oes"),
  rule("([dti])um$", "$1a"),
  rule("sis$", "ses"),
  rule("(?:([^f])fe|([lr])f)$", "$1$2ves"),
  rule("(hive)$", "$1s"),
  rule("([^aeiouy]|qu)y$", "$1ies"),
  rule("(x|ch|ss|sh)$", "$1es"),
  rule("(matr|vert|ind|d)ix|ex$", "$1ices"),
  rule("([m|l])ouse$", "$1ice"),
  rule("(hoo|lea|loa|thie)f$", "$1ves"),
  GOOSE_PLURAL,
];

const SINGULARS: readonly Rule[] = [
  rule("s$", ""),
  rule("(n)ews$", "$1ews"),
  rule("([dti])a$", "$1um"),
  rule("(oa)ses$", "$1sis"),
  rule("([^f])ves$", "$1fe"),
  rule("(hive)s$", "$1"),
  rule("(tive)s$", "$1"),
  rule("([lr]|hoo|lea|loa|thie)ves$", "$1f"),
  rule("(^zomb)?([^aeiouy]|qu)ies$", "$2y"),
  rule("(s)eries$", "$1eries"),
  rule("(x|ch|ss|sh)es$", "$1"),
  rule("([m|l])ice$", "$1ouse"),
  rule("(o)es$", "$1"),
  rule("(octop|fung)i$", "$1us"),
  GOOSE_SINGULAR,
];

const PLURALS_LAST_FIRST = PLURALS.toReversed();
const SINGULARS_LAST_FIRST = SINGULARS.toReversed();

const UNCOUNTABLES: ReadonlySet<string> = new Set([
  "rice",
  "fish",
  "tsp",
  "tbsp",
  "ml",
  "l",
  "water",
  "waters",
  "grass",
  "salmon",
  "shrimp",
  "trout",
  "tuna",
]);

function applyRules(rulesLastFirst: readonly Rule[], word: Word | null): Word | null {
  if (word === null) return null;
  if (UNCOUNTABLES.has(word.toLowerCase())) return word;
  for (const apply of rulesLastFirst) {
    const result = apply(word);
    if (result !== null) return result;
  }
  return null;
}

export function pluralize(word: Word, language: AppLanguageCode): Word {
  if (language !== "en") return word;
  const plural = applyRules(PLURALS_LAST_FIRST, word) ?? word;
  const singular = applyRules(SINGULARS_LAST_FIRST, word);
  const pluralOfSingular = applyRules(PLURALS_LAST_FIRST, singular);
  if (
    singular !== null &&
    singular !== word &&
    `${singular}s` !== word &&
    pluralOfSingular === word &&
    plural !== word
  ) {
    return word;
  }
  return plural;
}
