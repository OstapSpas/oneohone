import { Image } from "expo-image";
import { cssInterop } from "nativewind";
import { useState } from "react";
import { Text, View } from "react-native";

cssInterop(Image, { className: "style" });

interface PlacePhotoProps {
  uri: string | null | undefined;
  credit?: string | null;
}

export function PlacePhoto({ uri, credit }: PlacePhotoProps) {
  const [failed, setFailed] = useState(false);
  if (!uri || failed) {
    return null;
  }
  return (
    <>
      <Image
        source={{ uri }}
        contentFit="cover"
        transition={200}
        className="absolute inset-0"
        onError={() => setFailed(true)}
        accessibilityIgnoresInvertColors
      />
      {credit ? (
        <View className="absolute bottom-1 left-1.5 max-w-[60%] rounded-[5px] bg-black/50 px-1 py-0.5">
          <Text className="font-inter text-[7px] leading-[9px] text-white" numberOfLines={2}>
            {credit}
          </Text>
        </View>
      ) : null}
    </>
  );
}
