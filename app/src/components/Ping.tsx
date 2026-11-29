import { useEffect, useRef } from "react";
import { Animated, Easing } from "react-native";

import { USE_NATIVE_DRIVER } from "@/animation";

interface PingProps {
  className: string;
  maxScale?: number;
  startOpacity?: number;
  duration?: number;
  radius?: number;
}

export function Ping({ className, maxScale = 2.2, startOpacity = 0.55, duration = 1800, radius = 9999 }: PingProps) {
  const progress = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const animation = Animated.loop(
      Animated.timing(progress, {
        toValue: 1,
        duration,
        easing: Easing.out(Easing.ease),
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
    );
    animation.start();
    return () => animation.stop();
  }, [progress, duration]);

  const scale = progress.interpolate({ inputRange: [0, 1], outputRange: [1, maxScale] });
  const opacity = progress.interpolate({ inputRange: [0, 1], outputRange: [startOpacity, 0] });

  return (
    <Animated.View
      pointerEvents="none"
      className={`absolute inset-0 ${className}`}
      style={{ opacity, borderRadius: radius, transform: [{ scale }] }}
    />
  );
}
