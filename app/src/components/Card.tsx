import type { ReactNode } from "react";
import { View } from "react-native";

interface CardProps {
  children: ReactNode;
  className?: string;
}

export function Card({ children, className = "" }: CardProps) {
  return <View className={`rounded-card bg-card p-5 shadow-sm ${className}`}>{children}</View>;
}
