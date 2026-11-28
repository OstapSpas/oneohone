import { useEffect, useRef, useState } from "react";
import { Animated, Text, View } from "react-native";

import { getRoute } from "@/api";
import { EASE_OUT } from "@/animation";
import { Icon, type IconName } from "@/components/Icon";
import { MonoLabel } from "@/components/MonoLabel";
import { Ping } from "@/components/Ping";
import { minutesUntil, shortDuration, timeOf } from "@/format";
import { useStore } from "@/store";
import type { FlightStatus } from "@/types";

const SECURITY_WAIT_MIN = 10;
const DEFAULT_START_NODE = "skycourt";

type StepState = "done" | "current" | "todo";

interface Step {
  label: string;
  detail: string;
  icon: IconName;
}

function stepStateFor(index: number, currentIndex: number): StepState {
  if (index < currentIndex) {
    return "done";
  }
  if (index === currentIndex) {
    return "current";
  }
  return "todo";
}

function StepCircle({ state, icon }: { state: StepState; icon: IconName }) {
  if (state === "done") {
    return (
      <View className="h-[34px] w-[34px] items-center justify-center rounded-full bg-blue">
        <Icon name="check" color="white" size={16} strokeWidth={3} />
      </View>
    );
  }
  if (state === "current") {
    return (
      <View className="h-[34px] w-[34px]">
        <Ping className="bg-blue-light" />
        <View className="h-[34px] w-[34px] items-center justify-center rounded-full border-[3px] border-blue bg-card">
          <Icon name={icon} color="blue" size={15} strokeWidth={2.4} />
        </View>
      </View>
    );
  }
  return (
    <View className="h-[34px] w-[34px] items-center justify-center rounded-full border-2 border-line bg-card">
      <Icon name={icon} color="muted" size={15} strokeWidth={2.2} />
    </View>
  );
}

function StepColumn({ step, state }: { step: Step; state: StepState }) {
  const labelClass = state === "current" ? "font-inter-bold text-blue" : "font-inter-semibold text-ink";
  const detailClass = state === "current" ? "text-blue" : "text-muted";
  return (
    <View className="flex-1 items-center gap-1.5">
      <StepCircle state={state} icon={step.icon} />
      <Text className={`text-[12px] ${labelClass}`}>{step.label}</Text>
      <Text className={`font-mono-medium text-[10px] uppercase ${detailClass}`}>{step.detail}</Text>
    </View>
  );
}

function boardingText(minutes: number | null): string {
  if (minutes === null) {
    return "Boarding time not set";
  }
  if (minutes <= 0) {
    return "Boarding now";
  }
  return `${shortDuration(minutes)} to boarding`;
}

interface WayToPlaneProps {
  flight: FlightStatus | null;
}

export function WayToPlane({ flight }: WayToPlaneProps) {
  const atAirport = useStore((state) => state.atAirport);
  const locationNode = useStore((state) => state.locationNode);
  const needs = useStore((state) => state.needs);
  const [minutesToGate, setMinutesToGate] = useState<number | null>(null);
  const fill = useRef(new Animated.Value(0)).current;

  const gate = flight?.gate ?? null;
  const startNode = locationNode ?? DEFAULT_START_NODE;
  const accessible = needs.includes("wheelchair");
  const currentIndex = atAirport && locationNode ? 2 : 1;

  useEffect(() => {
    if (!gate) {
      setMinutesToGate(null);
      return;
    }
    getRoute(startNode, `gate_${gate.toLowerCase()}`, accessible)
      .then((route) => setMinutesToGate(Math.round(route.minutes)))
      .catch(() => setMinutesToGate(null));
  }, [gate, startNode, accessible]);

  useEffect(() => {
    Animated.timing(fill, {
      toValue: currentIndex / 3,
      duration: 900,
      delay: 700,
      easing: EASE_OUT,
      useNativeDriver: false,
    }).start();
  }, [fill, currentIndex]);

  const steps: Step[] = [
    { label: "Check-in", detail: "Done", icon: "check" },
    { label: "Security", detail: `~${SECURITY_WAIT_MIN} min`, icon: "shield" },
    { label: gate ? `Gate ${gate}` : "Gate", detail: minutesToGate === null ? "—" : `~${minutesToGate} min`, icon: "gate" },
    { label: "Boarding", detail: timeOf(flight?.boarding_start), icon: "plane" },
  ];

  const fillWidth = fill.interpolate({ inputRange: [0, 1], outputRange: ["0%", "100%"] });

  return (
    <View className="rounded-[22px] border border-line bg-card px-4 py-3.5">
      <View className="flex-row justify-between">
        <MonoLabel sizeClass="text-[10.5px] tracking-[1.2px]">Your way to the plane</MonoLabel>
        <MonoLabel sizeClass="text-[10.5px] tracking-[1.2px]" colorClass="text-blue">
          {boardingText(minutesUntil(flight?.boarding_start))}
        </MonoLabel>
      </View>
      <View className="relative mt-3.5 flex-row">
        <View className="absolute left-[12.5%] right-[12.5%] top-4 h-[3px] rounded-full bg-line">
          <Animated.View className="h-[3px] rounded-full bg-blue" style={{ width: fillWidth }} />
        </View>
        {steps.map((step, index) => (
          <StepColumn key={step.label} step={step} state={stepStateFor(index, currentIndex)} />
        ))}
      </View>
    </View>
  );
}
