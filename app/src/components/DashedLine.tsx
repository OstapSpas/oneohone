import { View } from "react-native";

const DASH_COUNT = 60;

interface DashedLineProps {
  colorClass?: string;
}

export function DashedLine({ colorClass = "bg-line" }: DashedLineProps) {
  const dashes: number[] = [];
  for (let index = 0; index < DASH_COUNT; index++) {
    dashes.push(index);
  }
  return (
    <View className="h-[2px] flex-row gap-[5px] overflow-hidden">
      {dashes.map((index) => (
        <View key={index} className={`h-[2px] w-[6px] ${colorClass}`} />
      ))}
    </View>
  );
}
