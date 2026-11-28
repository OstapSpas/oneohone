import { ActivityIndicator, Text, View } from "react-native";

interface MapStatusProps {
  failed: boolean;
}

export function MapStatus({ failed }: MapStatusProps) {
  return (
    <View className="absolute inset-0 items-center justify-center gap-2 bg-map-bg px-6">
      {failed ? null : <ActivityIndicator />}
      <Text className="font-inter-semibold text-[15px] text-ink">{failed ? "Map is not available" : "Loading map…"}</Text>
      {failed ? (
        <Text className="text-center font-inter text-[13px] text-muted">Check that the backend is running and try again.</Text>
      ) : null}
    </View>
  );
}
