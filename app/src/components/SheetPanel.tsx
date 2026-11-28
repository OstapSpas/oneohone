import { useEffect, useRef, type ReactNode } from "react";
import { Animated, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { EASE_BOUNCE, USE_NATIVE_DRIVER } from "@/animation";

interface SheetPanelProps {
  children: ReactNode;
  className?: string;
}

export function SheetPanel({ children, className = "" }: SheetPanelProps) {
  const insets = useSafeAreaInsets();
  const progress = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.timing(progress, {
      toValue: 1,
      duration: 450,
      easing: EASE_BOUNCE,
      useNativeDriver: USE_NATIVE_DRIVER,
    }).start();
  }, [progress]);

  const translateY = progress.interpolate({ inputRange: [0, 1], outputRange: [600, 0] });

  return (
    <Animated.View
      className={`absolute bottom-0 left-0 right-0 rounded-t-[30px] bg-bg px-5 pt-3 ${className}`}
      style={{ paddingBottom: insets.bottom + 28, transform: [{ translateY }] }}
    >
      <View className="mb-2 h-[5px] w-11 self-center rounded-full bg-handle" />
      {children}
    </Animated.View>
  );
}
