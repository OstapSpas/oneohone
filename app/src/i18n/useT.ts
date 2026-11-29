import { translate, type TextKey, type TextParams } from "@/i18n/translate";
import { useStore } from "@/store";

export type TFunction = (key: TextKey, params?: TextParams) => string;

export function useT(): TFunction {
  const lang = useStore((state) => state.lang);
  return (key, params) => translate(lang, key, params);
}
