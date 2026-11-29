import * as DocumentPicker from "expo-document-picker";
import { router } from "expo-router";
import { useRef, useState } from "react";
import { Alert, ScrollView, Text, TextInput, View, type TextInputInstance } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { findTicketByFlightNumber, isFlightLookupUnavailable, isServerUnreachable, parseTicketFile } from "@/api";
import colors from "@/colors";
import { Button } from "@/components/Button";
import { ConfirmFlightSheet } from "@/components/ConfirmFlightSheet";
import { ExploreOfferPopup } from "@/components/ExploreOfferPopup";
import { ExplorePickerSheet } from "@/components/ExplorePickerSheet";
import { FadeInUp } from "@/components/FadeInUp";
import { Icon } from "@/components/Icon";
import { SettingsButton } from "@/components/SettingsButton";
import { LocationAskPopup } from "@/components/LocationAskPopup";
import { LogoBadge } from "@/components/LogoBadge";
import { MonoLabel } from "@/components/MonoLabel";
import { askLocationPermission } from "@/location";
import { useStore, type ExploreAirport } from "@/store";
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

function ExploreCard({ onPress }: { onPress: () => void }) {
  const t = useT();
  return (
    <Button variant="white" width="full" radius={20} onPress={onPress} accessibilityLabel={t("exploreAnAirport")}>
      <View className="flex-row items-center gap-3 px-3.5 py-3">
        <View className="h-10 w-10 items-center justify-center rounded-xl bg-blue-soft">
          <Icon name="compass" color="blue" size={20} />
        </View>
        <View className="flex-1">
          <Text className="font-inter-bold text-[15px] text-ink">{t("exploreAnAirport")}</Text>
          <Text className="font-inter text-[12.5px] text-muted">{t("exploreAnAirportHint")}</Text>
        </View>
        <Icon name="chevronRight" color="muted" size={18} strokeWidth={2.4} />
      </View>
    </Button>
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
  const ticket = useStore((state) => state.ticket);
  const exploreAirport = useStore((state) => state.exploreAirport);
  const exploreOffered = useStore((state) => state.exploreOffered);
  const startExplore = useStore((state) => state.startExplore);
  const setExploreOffered = useStore((state) => state.setExploreOffered);

  const [flightInput, setFlightInput] = useState("");
  const [inputFocused, setInputFocused] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [searching, setSearching] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [flightError, setFlightError] = useState<string | null>(null);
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
    setFlightError(null);
    if (flightNumber.length < 3) {
      setFlightError(`${t("enterFlightNumber")}. ${t("enterFlightNumberHint")}`);
      flightInputRef.current?.focus();
      return;
    }
    setSearching(true);
    try {
      const ticket = await findTicketByFlightNumber(flightNumber);
      setDraftTicket(ticket);
    } catch (error) {
      if (isServerUnreachable(error)) {
        setFlightError(`${t("cantReachServer")}. ${t("checkConnection")}`);
      } else if (isFlightLookupUnavailable(error)) {
        setFlightError("Live flight data is unavailable right now.");
      } else {
        setFlightError(`${t("flightNotFound")}. ${t("flightNotFoundHint")}`);
      }
    } finally {
      setSearching(false);
    }
  }

  async function handleAllowLocation() {
    const granted = await askLocationPermission();
    setLocationAsked();
    if (granted) {
      detectAirport();
    }
  }

  function handleExplore(chosen: ExploreAirport) {
    setPickerOpen(false);
    startExplore(chosen);
    router.replace("/");
  }

  function exploreDetectedAirport() {
    if (airport) {
      handleExplore({ iata: airport.iata, city: airport.city });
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
  const canOfferExplore = airport !== null && airport.hasMap && !ticket && !exploreAirport;
  const showExploreOffer = locationAsked && !exploreOffered && canOfferExplore && !pickerOpen && !draftTicket;

  return (
    <View className="flex-1 bg-bg">
      <ScrollView
        contentContainerClassName="flex-grow px-6"
        contentContainerStyle={{ paddingTop: insets.top + 12, paddingBottom: insets.bottom + 28 }}
        keyboardShouldPersistTaps="handled"
      >
        <FadeInUp index={0} className="flex-row items-center justify-end">
          <SettingsButton />
        </FadeInUp>

        <View className="flex-1 justify-center gap-6 py-6">
          <View className="items-center">
            <FadeInUp index={1} className="mb-5">
              <LogoBadge size={88} radius={30} depth={8} iconSize={46} />
            </FadeInUp>
            <FadeInUp index={2} className="items-center">
              <Text className="font-inter-extrabold text-[34px] leading-[38px] tracking-[-0.8px] text-ink">Air Buddy</Text>
              <Text className="mt-1.5 text-center font-inter text-[17px] leading-6 text-text2">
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
                  onChangeText={(value) => {
                    setFlightInput(value);
                    setFlightError(null);
                  }}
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
              {flightError ? (
                <View accessibilityRole="alert" className="flex-row items-center gap-2 rounded-btn border border-line bg-card px-3 py-2">
                  <Icon name="warning" color="orange" size={15} />
                  <Text className="flex-1 font-inter-medium text-[14px] text-text2">{flightError}</Text>
                </View>
              ) : null}
            </View>
          </FadeInUp>

          <FadeInUp index={4}>
            <ExploreCard onPress={() => setPickerOpen(true)} />
          </FadeInUp>
        </View>

        <FadeInUp index={5} className="flex-row items-center justify-center gap-2">
          <Icon name="lock" color="muted" size={13} strokeWidth={2.2} />
          <MonoLabel sizeClass="text-[10.5px] tracking-[1.2px]">{t("ticketStaysOnPhone")}</MonoLabel>
        </FadeInUp>
      </ScrollView>

      <ConfirmFlightSheet ticket={draftTicket} onConfirm={handleConfirm} onReject={handleReject} />
      <ExplorePickerSheet
        visible={pickerOpen}
        currentIata={exploreAirport ? exploreAirport.iata : null}
        onClose={() => setPickerOpen(false)}
        onPick={handleExplore}
      />
      <ExploreOfferPopup
        visible={showExploreOffer}
        city={airport ? airport.city : ""}
        onExplore={exploreDetectedAirport}
        onNotNow={setExploreOffered}
      />
      <LocationAskPopup visible={!locationAsked} onAllow={handleAllowLocation} onNotNow={setLocationAsked} />
    </View>
  );
}
