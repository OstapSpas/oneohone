import { de } from "@/i18n/de";
import { en } from "@/i18n/en";
import { hu } from "@/i18n/hu";
import { uk } from "@/i18n/uk";

export type Lang = "en" | "uk" | "hu" | "de";
export type TextKey = keyof typeof en;
export type Dictionary = Record<TextKey, string>;
export type TextParams = Record<string, string | number>;

export const LANGUAGES: Lang[] = ["en", "uk", "hu", "de"];

export const LOCALES: Record<Lang, string> = {
  en: "en-GB",
  uk: "uk-UA",
  hu: "hu-HU",
  de: "de-DE",
};

const DICTIONARIES: Record<Lang, Dictionary> = { en, uk, hu, de };

export function translate(lang: Lang, key: TextKey, params?: TextParams): string {
  const dictionary = DICTIONARIES[lang] ?? en;
  let text = dictionary[key] ?? en[key];
  if (params) {
    for (const name of Object.keys(params)) {
      text = text.split(`{${name}}`).join(String(params[name]));
    }
  }
  return text;
}
