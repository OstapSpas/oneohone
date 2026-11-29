import * as DocumentPicker from "expo-document-picker";
import { router } from "expo-router";
import { useRef, useState } from "react";
import { Alert, ScrollView, Text, TextInput, View, type TextInputInstance } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { findTicketByFlightNumber, isServerUnreachable, parseTicketFile } from "@/api";
import colors from "@/colors";
import { Button } from "@/components/Button";
import { ConfirmFlightSheet } from "@/components/ConfirmFlightSheet";
import { FadeInUp } from "@/components/FadeInUp";
import { Icon } from "@/components/Icon";
import { LanguagePill } from "@/components/LanguagePill";
import { LogoBadge } from "@/components/LogoBadge";
import { MonoLabel } from "@/components/MonoLabel";
import { askLocationPermission } from "@/location";
import { useStore } from "@/store";
import type { FlightStatus } from "@/types";
import { useT, type TFunction } from "@/i18n/useT";

function OrDivider() {
  const t = useT();
  return (
    <View className="mt-1 flex-row items-center gap-3">
      <View className="h-px flex-1 bg-line" />
      <MonoLabel>{t("or")}</MonoLabel>
      <View className="h-px flex-1 bg-line" />
    </View>
  );
}

interface LocationCardProps {
  onAllow: () => void;
  onNotNow: () => void;
}

function LocationCard({ onAllow, onNotNow }: LocationCardProps) {
  const t = useT();
  return (
    <View className="gap-3 rounded-[22px] border border-line bg-card px-[18px] py-4">
      <View className="flex-row items-center gap-2.5">
        <Icon name="pin" color="blue" size={18} />
        <Text className="flex-1 font-inter text-[14px] leading-5 text-text2">
          {t("shareLocation")}
        </Text>
      </View>
      <View className="flex-row gap-2.5">
        <Button variant="blue" title={t("allowLocation")} width="flex" height={44} radius={14} fontSize={15} oneLayer onPress={onAllow} />
        <Button variant="white" title={t("notNow")} width="flex" height={44} radius={14} fontSize={15} oneLayer onPress={onNotNow} />
      </View>
    </View>
  );
}

function showServerAlert(t: TFunction) {
  Alert.alert(t("cantReachServer"), t("checkConnection"));
}

function normalizeFlightNumber(text: string): string {
  return text.replace(/\s/g, "").toUpperCase();
}

export default function OnboardingScreen() {
  const t = useT();
  const insets = useSafeAreaInsets();
  const draftTicket = useStore((state) => state.draftTicket);
  const setDraftTicket = useStore((state) => state.setDraftTicket);
  const confirmDraftTicket = useStore((state) => state.confirmDraftTicket);
  const locationAsked = useStore((state) => state.locationAsked);
  const setLocationAsked = useStore((state) => state.setLocationAsked);
  const detectAirport = useStore((state) => state.detectAirport);
  const airport = useStore((state) => state.airport);

  const [flightInput, setFlightInput] = useState("");
  const [inputFocused, setInputFocused] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [searching, setSearching] = useState(false);
  const flightInputRef = useRef<TextInputInstance>(null);

  async function handleUploadPdf() {
    const result = await DocumentPicker.getDocumentAsync({ type: ["application/pdf", "image/*"] });
    if (result.canceled) {
      return;
    }
    const file = result.assets[0];
    setUploading(true);
    try {
      const ticket = await parseTicketFile({
        uri: file.uri,
        name: file.name,
        type: file.mimeType ?? "application/pdf",
      });
      setDraftTicket(ticket);
    } catch (error) {
      if (isServerUnreachable(error)) {
        showServerAlert(t);
        return;
      }
      Alert.alert(t("couldNotReadTicket"), t("couldNotReadTicketHint"));
    } finally {
      setUploading(false);
    }
  }

  async function handleFindFlight() {
    const flightNumber = normalizeFlightNumber(flightInput);
    if (flightNumber.length < 3) {
      Alert.alert(t("enterFlightNumber"), t("enterFlightNumberHint"));
      flightInputRef.current?.focus();
      return;
    }
    setSearching(true);
    try {
      const ticket = await findTicketByFlightNumber(flightNumber);
      setDraftTicket(ticket);
    } catch (error) {
      if (isServerUnreachable(error)) {
        showServerAlert(t);
        return;
      }
      Alert.alert(t("flightNotFound"), t("flightNotFoundHint"));
    } finally {
      setSearching(false);
    }
  }

  async function handleAllowLocation() {
    setLocationAsked();
    const granted = await askLocationPermission();
    if (granted) {
      detectAirport();
    }
  }

  function handleConfirm(flight: FlightStatus | null) {
    confirmDraftTicket(flight);
    router.replace("/");
  }

  function handleReject() {
    setDraftTicket(null);
    flightInputRef.current?.focus();
  }

  const inputBorder = inputFocused ? "border-blue" : "border-line";

  return (
    <View className="flex-1 bg-bg">
      <ScrollView
        contentContainerClassName="flex-grow px-6"
        contentContainerStyle={{ paddingTop: insets.top + 12, paddingBottom: insets.bottom + 28 }}
        keyboardShouldPersistTaps="handled"
      >
        <FadeInUp index={0} className="flex-row items-center justify-between">
          {airport ? <MonoLabel>{`${airport.iata} · ${airport.city}`}</MonoLabel> : <View />}
          <LanguagePill />
        </FadeInUp>

        <View className="flex-1 justify-center gap-[30px] py-6">
          <View className="items-center">
            <FadeInUp index={1} className="mb-[26px]">
              <LogoBadge size={96} radius={30} depth={8} iconSize={46} />
            </FadeInUp>
            <FadeInUp index={2} className="items-center">
              <Text className="font-inter-extrabold text-[34px] leading-[38px] tracking-[-0.8px] text-ink">Air Buddy</Text>
              <Text className="mt-2 text-center font-inter text-[17px] leading-6 text-text2">
                {t("onboardingSubtitle")}
              </Text>
            </FadeInUp>
          </View>

          <FadeInUp index={3}>
            <View className="gap-4 rounded-[26px] border border-line bg-card px-[18px] pb-[22px] pt-5">
              <MonoLabel className="text-center">{t("addYourFlight")}</MonoLabel>

              <Button variant="blue" title={t("scanBoardingPass")} icon="scan" width="full" height={58} fontSize={17} shine onPress={() => router.push("/scan")} />

              <View className="mt-0.5">
                <Button variant="white" title={t("uploadPdf")} icon="file" width="full" height={52} loading={uploading} onPress={handleUploadPdf} />
              </View>

              <OrDivider />

              <View className="flex-row gap-2.5">
                <TextInput
                  ref={flightInputRef}
                  value={flightInput}
                  onChangeText={setFlightInput}
                  onFocus={() => setInputFocused(true)}
                  onBlur={() => setInputFocused(false)}
                  placeholder={t("flightNumberPlaceholder")}
                  placeholderTextColor={colors.muted}
                  autoCapitalize="characters"
                  autoCorrect={false}
                  returnKeyType="go"
                  onSubmitEditing={handleFindFlight}
                  accessibilityLabel={t("flightNumber")}
                  className={`h-[52px] min-w-0 flex-1 rounded-btn border bg-field px-4 font-inter text-[16px] text-ink ${inputBorder}`}
                />
                <View className="shrink-0">
                  <Button variant="ink" width={52} height={52} oneLayer loading={searching} onPress={handleFindFlight} accessibilityLabel={t("findFlight")}>
                    <View className="flex-1 items-center justify-center">
                      <Icon name="arrowRight" color="white" size={22} strokeWidth={2.2} />
                    </View>
                  </Button>
                </View>
              </View>
            </View>
          </FadeInUp>

          {locationAsked ? null : (
            <FadeInUp index={4}>
              <LocationCard onAllow={handleAllowLocation} onNotNow={setLocationAsked} />
            </FadeInUp>
          )}
        </View>

        <FadeInUp index={5} className="flex-row items-center justify-center gap-2">
          <Icon name="lock" color="muted" size={13} strokeWidth={2.2} />
          <MonoLabel sizeClass="text-[10.5px] tracking-[1.2px]">{t("ticketStaysOnPhone")}</MonoLabel>
        </FadeInUp>
      </ScrollView>

      <ConfirmFlightSheet ticket={draftTicket} onConfirm={handleConfirm} onReject={handleReject} />
    </View>
  );
}
