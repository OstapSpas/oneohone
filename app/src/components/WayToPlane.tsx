import { useEffect, useRef } from "react";
import { Animated, Pressable, Text, View } from "react-native";

import { EASE_OUT } from "@/animation";
import { Icon, type IconName } from "@/components/Icon";
import { MonoLabel } from "@/components/MonoLabel";
import { Ping } from "@/components/Ping";
import type { BoardingPhase } from "@/flightState";
import { shortDuration, timeOf } from "@/format";
import type { FlightStatus } from "@/types";
import { useT, type TFunction } from "@/i18n/useT";

const BUD_SECURITY_MAX_MIN = 10;
const SECURITY_DATA_AIRPORT = "BUD";
const STEP_COUNT = 4;

type StepState = "done" | "current" | "todo";

interface Step {
  label: string;
  detail: string;
  icon: IconName;
}

const CURRENT_STEP: Record<BoardingPhase, number> = {
  start: 1,
  plan: 1,
  gate: 2,
  boarded: STEP_COUNT,
};

const LABEL_COLORS: Record<BoardingPhase, string> = {
  start: "text-blue",
  plan: "text-blue",
  gate: "text-orange-dark",
  boarded: "text-green-dark",
};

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

interface StepColumnProps {
  step: Step;
  state: StepState;
  onPress?: () => void;
}

function StepColumn({ step, state, onPress }: StepColumnProps) {
  const t = useT();
  const labelClass = state === "current" ? "font-inter-bold text-blue" : "font-inter-semibold text-ink";
  const detailClass = state === "current" ? "text-blue" : "text-muted";
  const detail = state === "done" ? "Done" : step.detail;
  const content = (
    <>
      <StepCircle state={state} icon={step.icon} />
      <Text className={`text-[12px] ${labelClass}`}>{step.label}</Text>
      <Text className={`font-mono-medium text-[10px] uppercase ${detailClass}`}>{detail}</Text>
    </>
  );
  if (onPress) {
    return (
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={t("routeToPlace", { name: step.label })}
        className="-my-1 flex-1 items-center gap-1.5 rounded-[14px] py-1 active:bg-bg"
      >
        {content}
      </Pressable>
    );
  }
  return <View className="flex-1 items-center gap-1.5">{content}</View>;
}

function boardingText(phase: BoardingPhase, minutes: number | null, t: TFunction): string {
  if (phase === "boarded") {
    return t("onBoard");
  }
  if (minutes === null) {
    return t("boardingNotSet");
  }
  if (minutes <= 0) {
    return t("boardingNow");
  }
  return t("toBoarding", { time: shortDuration(minutes) });
}

export interface CityTrip {
  minutes: number | null;
  leaveBy: string | null;
  onPress: () => void;
}

interface WayToPlaneProps {
  flight: FlightStatus | null;
  phase: BoardingPhase;
  minutesToBoarding: number | null;
  minutesToGate: number | null;
  onGatePress: () => void;
  onBoardingLabelPress?: () => void;
  cityTrip?: CityTrip | null;
}

const GATE_STEP_INDEX = 2;
const FIRST_STEP_INDEX = 0;

export function WayToPlane({ flight, phase, minutesToBoarding, minutesToGate, onGatePress, onBoardingLabelPress, cityTrip }: WayToPlaneProps) {
  const t = useT();
  const fill = useRef(new Animated.Value(0)).current;
  const gate = flight?.gate ?? null;
  const currentIndex = cityTrip ? FIRST_STEP_INDEX : CURRENT_STEP[phase];
  const filledSteps = Math.min(currentIndex, STEP_COUNT - 1);

  useEffect(() => {
    Animated.timing(fill, {
      toValue: filledSteps / (STEP_COUNT - 1),
      duration: 900,
      delay: 700,
      easing: EASE_OUT,
      useNativeDriver: false,
    }).start();
  }, [fill, filledSteps]);

  const firstStep: Step = cityTrip
    ? { label: t("stepToAirport"), detail: cityTrip.minutes === null ? "—" : t("aboutMinutes", { minutes: cityTrip.minutes }), icon: "bus" }
    : { label: t("stepCheckIn"), detail: t("stepDone"), icon: "check" };

  const departureAirport = flight?.origin ?? SECURITY_DATA_AIRPORT;
  const securityDetail = departureAirport === SECURITY_DATA_AIRPORT ? t("underMinutes", { minutes: BUD_SECURITY_MAX_MIN }) : "—";

  const steps: Step[] = [
    firstStep,
    { label: t("stepSecurity"), detail: securityDetail, icon: "shield" },
    { label: gate ? t("gateValue", { gate }) : t("gate"), detail: minutesToGate === null ? "—" : `~${minutesToGate} min`, icon: "gate" },
    { label: t("boarding"), detail: timeOf(flight?.boarding_start), icon: "plane" },
  ];

  const fillWidth = fill.interpolate({ inputRange: [0, 1], outputRange: ["0%", "100%"] });
  const rightLabel = cityTrip && cityTrip.leaveBy ? t("leaveByTime", { time: cityTrip.leaveBy }) : boardingText(phase, minutesToBoarding, t);

  function stepPress(index: number): (() => void) | undefined {
    if (index === GATE_STEP_INDEX) {
      return onGatePress;
    }
    if (index === FIRST_STEP_INDEX && cityTrip) {
      return cityTrip.onPress;
    }
    return undefined;
  }

  return (
    <View className="rounded-[22px] border border-line bg-card px-4 py-3.5">
      <View className="flex-row justify-between">
        <MonoLabel sizeClass="text-[10.5px] tracking-[1.2px]">{t("wayToPlane")}</MonoLabel>
        <Pressable onPress={onBoardingLabelPress} disabled={!onBoardingLabelPress} hitSlop={8}>
          <MonoLabel sizeClass="text-[10.5px] tracking-[1.2px]" colorClass={LABEL_COLORS[phase]}>
            {rightLabel}
          </MonoLabel>
        </Pressable>
      </View>
      <View className="relative mt-3.5 flex-row">
        <View className="absolute left-[12.5%] right-[12.5%] top-4 h-[3px] rounded-full bg-line">
          <Animated.View className="h-[3px] rounded-full bg-blue" style={{ width: fillWidth }} />
        </View>
        {steps.map((step, index) => (
          <StepColumn
            key={step.label}
            step={step}
            state={stepStateFor(index, currentIndex)}
            onPress={stepPress(index)}
          />
        ))}
      </View>
    </View>
  );
}
