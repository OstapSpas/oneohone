import { useEffect, useRef } from "react";
import { Animated, Easing, View } from "react-native";

import { USE_NATIVE_DRIVER } from "@/animation";
import { Icon } from "@/components/Icon";
import { Ping } from "@/components/Ping";

interface LogoBadgeProps {
  size: number;
  radius: number;
  depth: number;
  iconSize: number;
}

function FloatingPlane({ iconSize }: { iconSize: number }) {
  const progress = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const animation = Animated.loop(
      Animated.sequence([
        Animated.timing(progress, { toValue: 1, duration: 1800, easing: Easing.inOut(Easing.ease), useNativeDriver: USE_NATIVE_DRIVER }),
        Animated.timing(progress, { toValue: 0, duration: 1800, easing: Easing.inOut(Easing.ease), useNativeDriver: USE_NATIVE_DRIVER }),
      ]),
    );
    animation.start();
    return () => animation.stop();
  }, [progress]);

  const translateY = progress.interpolate({ inputRange: [0, 1], outputRange: [0, -7] });
  const rotate = progress.interpolate({ inputRange: [0, 1], outputRange: ["-4deg", "2deg"] });

  return (
    <Animated.View style={{ transform: [{ translateY }, { rotate }] }}>
      <Icon name="plane" color="white" size={iconSize} strokeWidth={1.8} />
    </Animated.View>
  );
}

export function LogoBadge({ size, radius, depth, iconSize }: LogoBadgeProps) {
  return (
    <View style={{ width: size, height: size }}>
      <Ping className="bg-blue-light" radius={radius} maxScale={1.85} startOpacity={0.5} duration={2400} />
      <View className="absolute inset-0 bg-blue-dark" style={{ borderRadius: radius, transform: [{ translateY: depth }] }} />
      <View className="absolute inset-0 items-center justify-center bg-blue" style={{ borderRadius: radius }}>
        <FloatingPlane iconSize={iconSize} />
      </View>
    </View>
  );
}
