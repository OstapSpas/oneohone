import * as DocumentPicker from "expo-document-picker";
import { router } from "expo-router";
import { useRef, useState } from "react";
import { Pressable, ScrollView, Text, TextInput, View, type TextInputInstance } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { findTicketByFlightNumber, parseTicketFile } from "@/api";
import { Button } from "@/components/Button";
import { ConfirmFlightSheet } from "@/components/ConfirmFlightSheet";
import { Icon } from "@/components/Icon";
import { SectionLabel } from "@/components/SectionLabel";
import { LANGUAGES, useStore, type Lang } from "@/store";
import type { Need } from "@/types";

const NEED_OPTIONS: { value: Need; label: string }[] = [
  { value: "wheelchair", label: "Wheelchair" },
  { value: "kids", label: "With kids" },
  { value: "pet", label: "Pet" },
  { value: "luggage", label: "Large luggage" },
];

interface LanguageChipProps {
  lang: Lang;
  selected: boolean;
  onPress: () => void;
}

function LanguageChip({ lang, selected, onPress }: LanguageChipProps) {
  const boxClass = selected ? "bg-primary border-primary" : "bg-bg border-border";
  const textClass = selected ? "text-white" : "text-ink";
  return (
    <Pressable onPress={onPress} className={`h-14 flex-1 items-center justify-center rounded-btn border ${boxClass}`}>
      <Text className={`text-lg font-semibold ${textClass}`}>{lang.toUpperCase()}</Text>
    </Pressable>
  );
}

interface NeedOptionProps {
  label: string;
  checked: boolean;
  onPress: () => void;
}

function NeedOption({ label, checked, onPress }: NeedOptionProps) {
  const boxClass = checked ? "border-2 border-primary bg-primary-soft" : "border border-border bg-bg";
  const checkboxClass = checked ? "bg-primary border-primary" : "bg-bg border-muted";
  const textClass = checked ? "text-primary" : "text-ink";
  return (
    <Pressable onPress={onPress} className={`h-16 flex-1 flex-row items-center gap-3 rounded-btn px-4 ${boxClass}`}>
      <View className={`h-6 w-6 items-center justify-center rounded-md border-2 ${checkboxClass}`}>
        {checked ? <Icon name="check" color="white" size={14} /> : null}
      </View>
      <Text className={`flex-1 text-base font-medium ${textClass}`}>{label}</Text>
    </Pressable>
  );
}

function OrDivider() {
  return (
    <View className="my-4 flex-row items-center gap-3">
      <View className="h-px flex-1 bg-border" />
      <Text className="text-muted">or</Text>
      <View className="h-px flex-1 bg-border" />
    </View>
  );
}

function normalizeFlightNumber(text: string): string {
  return text.replace(/\s/g, "").toUpperCase();
}

export default function OnboardingScreen() {
  const insets = useSafeAreaInsets();
  const lang = useStore((state) => state.lang);
  const setLang = useStore((state) => state.setLang);
  const needs = useStore((state) => state.needs);
  const toggleNeed = useStore((state) => state.toggleNeed);
  const draftTicket = useStore((state) => state.draftTicket);
  const setDraftTicket = useStore((state) => state.setDraftTicket);
  const confirmDraftTicket = useStore((state) => state.confirmDraftTicket);

  const [flightInput, setFlightInput] = useState("");
  const [uploading, setUploading] = useState(false);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const flightInputRef = useRef<TextInputInstance>(null);

  async function handleUploadPdf() {
    const result = await DocumentPicker.getDocumentAsync({ type: ["application/pdf", "image/*"] });
    if (result.canceled) {
      return;
    }
    const file = result.assets[0];
    setUploading(true);
    setError(null);
    try {
      const ticket = await parseTicketFile({
        uri: file.uri,
        name: file.name,
        type: file.mimeType ?? "application/pdf",
      });
      setDraftTicket(ticket);
    } catch {
      setError("Could not read the ticket. Try scanning it or type your flight number.");
    } finally {
      setUploading(false);
    }
  }

  async function handleFindFlight() {
    const flightNumber = normalizeFlightNumber(flightInput);
    if (flightNumber.length < 3) {
      setError("Enter your flight number, for example W6 2269.");
      return;
    }
    setSearching(true);
    setError(null);
    try {
      const ticket = await findTicketByFlightNumber(flightNumber);
      setDraftTicket(ticket);
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : "";
      setError(message || "Flight not found. Check the flight number and try again.");
    } finally {
      setSearching(false);
    }
  }

  function handleConfirm() {
    confirmDraftTicket();
    router.replace("/");
  }

  function handleReject() {
    setDraftTicket(null);
    flightInputRef.current?.focus();
  }

  return (
    <View className="flex-1 bg-surface">
      <ScrollView
        contentContainerClassName="flex-grow px-5"
        contentContainerStyle={{ paddingTop: insets.top + 32, paddingBottom: insets.bottom + 24 }}
        keyboardShouldPersistTaps="handled"
      >
        <View className="flex-row items-center gap-4">
          <View className="h-16 w-16 items-center justify-center rounded-btn bg-primary">
            <Icon name="plane" color="white" size={30} />
          </View>
          <View>
            <Text className="text-3xl font-bold text-ink">BUD Buddy</Text>
            <Text className="text-base text-muted">The airport that answers</Text>
          </View>
        </View>

        <View className="mt-8">
          <SectionLabel title="Language" />
          <View className="flex-row gap-3">
            {LANGUAGES.map((item) => (
              <LanguageChip key={item} lang={item} selected={item === lang} onPress={() => setLang(item)} />
            ))}
          </View>
        </View>

        <View className="mt-7">
          <SectionLabel title="Special needs" />
          <View className="gap-3">
            <View className="flex-row gap-3">
              <NeedOption label={NEED_OPTIONS[0].label} checked={needs.includes(NEED_OPTIONS[0].value)} onPress={() => toggleNeed(NEED_OPTIONS[0].value)} />
              <NeedOption label={NEED_OPTIONS[1].label} checked={needs.includes(NEED_OPTIONS[1].value)} onPress={() => toggleNeed(NEED_OPTIONS[1].value)} />
            </View>
            <View className="flex-row gap-3">
              <NeedOption label={NEED_OPTIONS[2].label} checked={needs.includes(NEED_OPTIONS[2].value)} onPress={() => toggleNeed(NEED_OPTIONS[2].value)} />
              <NeedOption label={NEED_OPTIONS[3].label} checked={needs.includes(NEED_OPTIONS[3].value)} onPress={() => toggleNeed(NEED_OPTIONS[3].value)} />
            </View>
          </View>
          <Text className="mt-3 text-sm text-muted">
            Changes routes (lifts) and AI answers. You can skip this.
          </Text>
        </View>

        <View className="min-h-8 flex-1" />

        <View className="mt-8">
          <SectionLabel title="Your flight" />
          <View className="gap-3">
            <Button title="Scan ticket" icon="scan" onPress={() => router.push("/scan")} />
            <Button title="Upload PDF" icon="file" variant="secondary" loading={uploading} onPress={handleUploadPdf} />
          </View>

          <OrDivider />

          <View className="flex-row gap-3">
            <TextInput
              ref={flightInputRef}
              value={flightInput}
              onChangeText={(text) => {
                setFlightInput(text);
                setError(null);
              }}
              placeholder="Flight number, e.g. W6 2269"
              autoCapitalize="characters"
              autoCorrect={false}
              returnKeyType="go"
              onSubmitEditing={handleFindFlight}
              className="h-14 flex-1 rounded-btn border border-border bg-bg px-4 text-lg text-ink"
            />
            <Pressable
              onPress={handleFindFlight}
              disabled={searching}
              className={`h-14 w-14 items-center justify-center rounded-btn bg-ink ${searching ? "opacity-60" : ""}`}
            >
              <Icon name="arrowRight" color="white" />
            </Pressable>
          </View>

          {error ? <Text className="mt-3 text-sm font-medium text-danger">{error}</Text> : null}
        </View>
      </ScrollView>

      <ConfirmFlightSheet ticket={draftTicket} onConfirm={handleConfirm} onReject={handleReject} />
    </View>
  );
}
