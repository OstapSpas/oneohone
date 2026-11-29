import { useEffect, useMemo, useRef, type ReactNode } from "react";
import { Animated, PanResponder, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { EASE_BOUNCE, USE_NATIVE_DRIVER } from "@/animation";

const SWIPE_START_DISTANCE = 8;
const SWIPE_CLOSE_DISTANCE = 100;

interface SheetPanelProps {
  children: ReactNode;
  className?: string;
  onSwipeDown?: () => void;
}

export function SheetPanel({ children, className = "", onSwipeDown }: SheetPanelProps) {
  const insets = useSafeAreaInsets();
  const progress = useRef(new Animated.Value(0)).current;
  const dragY = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.timing(progress, {
      toValue: 1,
      duration: 450,
      easing: EASE_BOUNCE,
      useNativeDriver: USE_NATIVE_DRIVER,
    }).start();
  }, [progress]);

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_event, gesture) => {
          const isDown = gesture.dy > SWIPE_START_DISTANCE;
          const isVertical = Math.abs(gesture.dy) > Math.abs(gesture.dx);
          return onSwipeDown !== undefined && isDown && isVertical;
        },
        onPanResponderMove: (_event, gesture) => {
          dragY.setValue(Math.max(0, gesture.dy));
        },
        onPanResponderRelease: (_event, gesture) => {
          if (onSwipeDown && gesture.dy > SWIPE_CLOSE_DISTANCE) {
            onSwipeDown();
            return;
          }
          Animated.spring(dragY, { toValue: 0, useNativeDriver: USE_NATIVE_DRIVER }).start();
        },
        onPanResponderTerminate: () => {
          Animated.spring(dragY, { toValue: 0, useNativeDriver: USE_NATIVE_DRIVER }).start();
        },
      }),
    [onSwipeDown, dragY],
  );

  const openY = progress.interpolate({ inputRange: [0, 1], outputRange: [600, 0] });
  const translateY = Animated.add(openY, dragY);

  return (
    <Animated.View
      className={`absolute bottom-0 left-0 right-0 rounded-t-[30px] bg-bg px-5 pt-3 ${className}`}
      style={{ paddingBottom: insets.bottom + 28, transform: [{ translateY }] }}
      {...panResponder.panHandlers}
    >
      <View className="mb-2 h-[5px] w-11 self-center rounded-full bg-handle" />
      {children}
    </Animated.View>
  );
}
