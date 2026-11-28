import { useEffect, useRef, type ReactNode } from "react";
import { Animated } from "react-native";

import { EASE_OUT, USE_NATIVE_DRIVER } from "@/animation";

const STEP_DELAY_MS = 100;

interface FadeInUpProps {
  index?: number;
  children: ReactNode;
  className?: string;
  distance?: number;
}

export function FadeInUp({ index = 0, children, className = "", distance = 16 }: FadeInUpProps) {
  const progress = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.timing(progress, {
      toValue: 1,
      duration: 600,
      delay: index * STEP_DELAY_MS,
      easing: EASE_OUT,
      useNativeDriver: USE_NATIVE_DRIVER,
    }).start();
  }, [progress, index]);

  const translateY = progress.interpolate({ inputRange: [0, 1], outputRange: [distance, 0] });

  return (
    <Animated.View className={className} style={{ opacity: progress, transform: [{ translateY }] }}>
      {children}
    </Animated.View>
  );
}
