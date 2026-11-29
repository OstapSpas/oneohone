import { Text, View } from "react-native";

interface ToastProps {
  text: string | null;
}

export function Toast({ text }: ToastProps) {
  if (!text) {
    return null;
  }
  return (
    <View pointerEvents="none" className="absolute left-0 right-0 top-3 items-center">
      <View className="rounded-full bg-ink px-4 py-2.5">
        <Text className="font-inter-semibold text-[14px] text-white">{text}</Text>
      </View>
    </View>
  );
}
