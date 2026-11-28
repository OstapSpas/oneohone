import { Pressable, Text, View } from "react-native";

interface MiniMapCardProps {
  locationName: string;
  onPress?: () => void;
}

export function MiniMapCard({ locationName, onPress }: MiniMapCardProps) {
  return (
    <Pressable onPress={onPress} className="h-36 w-3/4 overflow-hidden rounded-card bg-primary-soft p-4 active:opacity-80">
      <View className="absolute left-6 top-4 h-6 w-20 rounded-lg bg-primary/20" />
      <View className="absolute left-28 top-12 h-14 w-24 items-center justify-center rounded-lg bg-primary/20">
        <View className="h-4 w-4 rounded-full border-2 border-bg bg-primary" />
      </View>
      <View className="absolute right-4 top-14 h-6 w-16 rounded-lg bg-primary/20" />
      <View className="flex-1 justify-end">
        <Text className="text-sm font-semibold text-primary">Map · you are at {locationName}</Text>
      </View>
    </Pressable>
  );
}
