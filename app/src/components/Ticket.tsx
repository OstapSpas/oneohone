import type { ReactNode } from "react";
import { Pressable, Text, View } from "react-native";

import { DashedLine } from "@/components/DashedLine";
import { Icon } from "@/components/Icon";
import { MonoLabel } from "@/components/MonoLabel";
import { Ping } from "@/components/Ping";
import { useT } from "@/i18n/useT";

function TicketDivider() {
  return (
    <View className="relative mx-[18px] h-[2px]">
      <DashedLine />
      <View className="absolute -left-8 -top-[12px] h-6 w-6 rounded-full border-r border-line bg-bg" />
      <View className="absolute -right-8 -top-[12px] h-6 w-6 rounded-full border-l border-line bg-bg" />
    </View>
  );
}

interface TicketProps {
  top: ReactNode;
  bottom: ReactNode;
}

export function Ticket({ top, bottom }: TicketProps) {
  return (
    <View className="rounded-card border border-line bg-card">
      <View className="px-5 py-4">{top}</View>
      <TicketDivider />
      {bottom}
    </View>
  );
}

interface TicketHeaderRowProps {
  left: string;
  right: string;
}

export function TicketHeaderRow({ left, right }: TicketHeaderRowProps) {
  return (
    <View className="flex-row justify-between">
      <MonoLabel sizeClass="text-[11px] tracking-[1.2px]">{left}</MonoLabel>
      <MonoLabel sizeClass="text-[11px] tracking-[1.2px]">{right}</MonoLabel>
    </View>
  );
}

interface AirportCodeProps {
  code: string;
  size?: number;
}

export function AirportCode({ code, size = 42 }: AirportCodeProps) {
  return (
    <Text className="font-inter-extrabold text-ink" style={{ fontSize: size, lineHeight: size * 1.05, letterSpacing: -1.5 }}>
      {code || "—"}
    </Text>
  );
}

interface TicketFieldLabelProps {
  title: string;
}

export function TicketFieldLabel({ title }: TicketFieldLabelProps) {
  return <MonoLabel sizeClass="text-[10px] tracking-[1.2px]">{title}</MonoLabel>;
}

function GateRing() {
  return (
    <View pointerEvents="none" className="absolute -inset-1">
      <Ping className="border-[3px] border-gate" maxScale={1.25} startOpacity={0.9} duration={1600} radius={14} />
    </View>
  );
}

interface GateBoxProps {
  gate: string;
  large?: boolean;
  pulse?: boolean;
  onPress?: () => void;
}

export function GateBox({ gate, large = false, pulse = false, onPress }: GateBoxProps) {
  const t = useT();
  const boxClass = large ? "mt-1 h-[42px] px-3.5" : "mt-1 py-0.5 px-2.5";
  const textClass = large ? "text-[26px]" : "text-[22px]";
  if (onPress) {
    const pressableBoxClass = large ? "mt-1 h-[42px] pl-3.5 pr-2.5" : "mt-1 py-0.5 pl-2.5 pr-1.5";
    return (
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={t("routeToGate", { gate })}
        className={`flex-row items-center gap-1.5 self-start rounded-[10px] bg-gate active:opacity-80 ${pressableBoxClass}`}
      >
        {pulse ? <GateRing /> : null}
        <Text className={`font-inter-extrabold tracking-[-0.5px] text-ink ${textClass}`}>{gate}</Text>
        <Icon name="chevronRight" color="ink" size={14} strokeWidth={3} />
      </Pressable>
    );
  }
  return (
    <View className={`flex-row items-center self-start rounded-[10px] bg-gate ${boxClass}`}>
      {pulse ? <GateRing /> : null}
      <Text className={`font-inter-extrabold tracking-[-0.5px] text-ink ${textClass}`}>{gate}</Text>
    </View>
  );
}
