import { Pressable, Text, View } from "react-native";
import Svg, { Circle, Path, Polygon, Polyline, Rect, Text as SvgText } from "react-native-svg";

import colors from "@/colors";
import { Icon } from "@/components/Icon";
import { MonoLabel } from "@/components/MonoLabel";

const ROUTE_POINTS = "110,116 160,110 230,80 300,40";

interface MiniMapCardProps {
  gate: string | null;
  minutesToGate: number | null;
  stepFree: boolean;
  onPress: () => void;
}

function routeLabel(gate: string | null, minutesToGate: number | null, stepFree: boolean): string {
  if (!gate || minutesToGate === null) {
    return "Open the map";
  }
  const base = `${minutesToGate} min to ${gate}`;
  if (stepFree) {
    return `${base} · via lift`;
  }
  return base;
}

export function MiniMapCard({ gate, minutesToGate, stepFree, onPress }: MiniMapCardProps) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityLabel={`Open map: ${routeLabel(gate, minutesToGate, stepFree)}`}
      className="h-[170px] overflow-hidden rounded-card border border-line bg-map-bg active:opacity-90"
    >
      <Svg width="100%" height="100%" viewBox="0 0 350 170" preserveAspectRatio="xMidYMid slice" style={{ position: "absolute" }}>
        <Path d="M0 150 L120 40 M60 170 L350 -10 M230 170 L350 60" stroke={colors["map-road"]} strokeWidth={2} fill="none" />
        <Path d="M150 150 L330 28" stroke={colors["map-pier"]} strokeWidth={30} strokeLinecap="round" fill="none" />
        <Path d="M150 150 L330 28" stroke={colors["map-pier-edge"]} strokeWidth={31} strokeLinecap="round" fill="none" opacity={0.35} />
        <Polygon
          points="80,96 112,82 142,96 148,126 124,146 90,146 70,126"
          fill={colors["map-building"]}
          stroke={colors["map-building-edge"]}
          strokeWidth={1.5}
        />
        <SvgText x={96} y={160} fontSize={8} fontWeight="600" fill={colors["map-label"]} letterSpacing={1} fontFamily="JetBrainsMono_600SemiBold">
          SKYCOURT
        </SvgText>
        <SvgText x={236} y={122} fontSize={8} fontWeight="600" fill={colors["map-label"]} letterSpacing={1} fontFamily="JetBrainsMono_600SemiBold">
          PIER A
        </SvgText>
        <Polyline points={ROUTE_POINTS} fill="none" stroke={colors.white} strokeWidth={8} strokeLinecap="round" strokeLinejoin="round" />
        <Polyline
          points={ROUTE_POINTS}
          fill="none"
          stroke={colors.blue}
          strokeWidth={4}
          strokeDasharray="10 10"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <Circle cx={110} cy={116} r={14} fill={colors.blue} opacity={0.15} />
        <Circle cx={110} cy={116} r={7} fill={colors.blue} stroke={colors.white} strokeWidth={3} />
        {gate ? (
          <>
            <Rect x={290} y={22} width={40} height={22} rx={6} fill={colors.gate} />
            <SvgText x={310} y={37} textAnchor="middle" fontSize={12} fontWeight="800" fill={colors.ink} fontFamily="Inter_800ExtraBold">
              {gate}
            </SvgText>
          </>
        ) : null}
      </Svg>

      <View className="absolute left-3 right-3 top-3 h-10 flex-row items-center gap-2 rounded-full border border-line bg-card px-3.5">
        <Icon name="search" color="muted" size={16} strokeWidth={2.2} />
        <Text className="font-inter text-[14px] text-muted">Search the airport…</Text>
      </View>

      <View className="absolute bottom-3 left-3 h-7 flex-row items-center rounded-full bg-ink px-2.5">
        <MonoLabel colorClass="text-white" sizeClass="text-[10px] tracking-[0.8px]">
          {routeLabel(gate, minutesToGate, stepFree)}
        </MonoLabel>
      </View>
    </Pressable>
  );
}
