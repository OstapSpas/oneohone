import { translate, type Lang, type TextKey, type TextParams } from "@/i18n/translate";
import { useStore } from "@/store";

export type TFunction = (key: TextKey, params?: TextParams) => string;

export function useLang(): Lang {
  return useStore((state) => state.lang);
}

export function useT(): TFunction {
  const lang = useStore((state) => state.lang);
  return (key, params) => translate(lang, key, params);
}
