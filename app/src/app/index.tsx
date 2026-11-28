import { Text, View } from "react-native";

export default function Index() {
  return (
    <View className="flex-1 items-center justify-center bg-bg px-6">
      <View className="w-full rounded-card bg-white p-5">
        <Text className="text-2xl font-bold text-ink">BUD Buddy</Text>
        <Text className="mt-1 text-muted">NativeWind is working ✓</Text>
        <View className="mt-4 h-12 items-center justify-center rounded-btn bg-primary">
          <Text className="font-semibold text-white">Button</Text>
        </View>
      </View>
    </View>
  );
}