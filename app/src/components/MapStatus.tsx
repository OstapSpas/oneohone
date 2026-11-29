import { ActivityIndicator, Text, View } from "react-native";
import { useT } from "@/i18n/useT";

interface MapStatusProps {
  failed: boolean;
}

export function MapStatus({ failed }: MapStatusProps) {
  const t = useT();
  return (
    <View className="absolute inset-0 items-center justify-center gap-2 bg-map-bg px-6">
      {failed ? null : <ActivityIndicator />}
      <Text className="font-inter-semibold text-[15px] text-ink">{failed ? t("mapNotAvailable") : t("loadingMap")}</Text>
      {failed ? (
        <Text className="text-center font-inter text-[13px] text-muted">{t("mapNotAvailableHint")}</Text>
      ) : null}
    </View>
  );
}
