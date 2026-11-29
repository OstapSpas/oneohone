import { Image } from "expo-image";
import { cssInterop } from "nativewind";
import { useState } from "react";

cssInterop(Image, { className: "style" });

interface PlacePhotoProps {
  uri: string | null | undefined;
}

export function PlacePhoto({ uri }: PlacePhotoProps) {
  const [failed, setFailed] = useState(false);
  if (!uri || failed) {
    return null;
  }
  return (
    <Image
      source={{ uri }}
      contentFit="cover"
      transition={200}
      className="absolute inset-0"
      onError={() => setFailed(true)}
      accessibilityIgnoresInvertColors
    />
  );
}
