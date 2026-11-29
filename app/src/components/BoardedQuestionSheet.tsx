import { Text, View } from "react-native";

import { Button } from "@/components/Button";
import { MonoLabel } from "@/components/MonoLabel";
import { Overlay } from "@/components/Overlay";
import { SheetPanel } from "@/components/SheetPanel";
import { hasJustDeparted } from "@/flightState";
import { flightNumber } from "@/format";
import { useStore } from "@/store";
import { useTripPhase } from "@/useTripPhase";
import { useT } from "@/i18n/useT";

function doNothing() {}

export function BoardedQuestionSheet() {
  const t = useT();
  const ticket = useStore((state) => state.ticket);
  const flight = useStore((state) => state.flight);
  const boarded = useStore((state) => state.boarded);
  const answerBoarding = useStore((state) => state.answerBoarding);
  const phase = useTripPhase();

  const visible = ticket !== null && boarded === null && phase === "departure" && hasJustDeparted(flight);

  return (
    <Overlay visible={visible} onClose={doNothing}>
      {ticket ? (
        <SheetPanel>
          <View className="gap-2.5">
            <MonoLabel className="mt-1.5">{`${flightNumber(ticket.flight_iata)} · ${ticket.from} → ${ticket.to}`}</MonoLabel>
            <Text className="font-inter-extrabold text-[22px] tracking-[-0.4px] text-ink">
              {t("didYouBoard", { flight: flightNumber(ticket.flight_iata) })}
            </Text>
            <Text className="mb-3 font-inter text-[14px] leading-5 text-text2">
              {t("didYouBoardHint")}
            </Text>
            <Button variant="blue" title={t("yesOnBoard")} icon="plane" width="full" onPress={() => answerBoarding(true)} />
            <View className="mt-1">
              <Button variant="white" title={t("noMissedIt")} width="full" height={52} radius={16} fontSize={15} onPress={() => answerBoarding(false)} />
            </View>
          </View>
        </SheetPanel>
      ) : null}
    </Overlay>
  );
}
