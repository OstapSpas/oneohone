import type { ReactNode } from "react";
import { View } from "react-native";

interface CardProps {
  children: ReactNode;
  className?: string;
}

export function Card({ children, className = "" }: CardProps) {
  return <View className={`rounded-card bg-bg p-5 shadow-sm ${className}`}>{children}</View>;
}
