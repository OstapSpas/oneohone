import { Pressable, Text, View } from "react-native";

import { Icon } from "@/components/Icon";
import { useT } from "@/i18n/useT";

interface ServerErrorProps {
  onRetry: () => void;
}

export function ServerError({ onRetry }: ServerErrorProps) {
  const t = useT();
  return (
    <View className="flex-row items-center gap-2 self-center rounded-full border border-line bg-card py-1.5 pl-3 pr-1.5">
      <Icon name="warning" color="orange" size={15} />
      <Text className="font-inter-medium text-[13.5px] text-text2">{t("cantReachServer")}</Text>
      <Pressable onPress={onRetry} accessibilityRole="button" className="rounded-full bg-field px-3 py-1 active:bg-line">
        <Text className="font-inter-bold text-[13.5px] text-blue">{t("retry")}</Text>
      </Pressable>
    </View>
  );
}
