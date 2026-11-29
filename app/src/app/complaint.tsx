import * as Clipboard from "expo-clipboard";
import * as ImagePicker from "expo-image-picker";
import { Redirect, router } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Alert, Animated, KeyboardAvoidingView, Linking, Platform, Pressable, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { getRights, writeComplaint } from "@/api";
import { USE_NATIVE_DRIVER } from "@/animation";
import colors from "@/colors";
import { Button } from "@/components/Button";
import { FadeInUp } from "@/components/FadeInUp";
import { Icon } from "@/components/Icon";
import { MonoLabel } from "@/components/MonoLabel";
import { addAirlineToGreeting, flightAirline, flightNumber, hidePnr, shortDate } from "@/format";
import { useStore } from "@/store";
import { useT } from "@/i18n/useT";

const COPIED_MESSAGE_MS = 2000;

function buildMailtoUrl(to: string, subject: string, body: string): string {
  const query = `subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  return `mailto:${to}?${query}`;
}

function FieldLabel({ title }: { title: string }) {
  return <MonoLabel sizeClass="text-[10px] tracking-[1.2px]">{title}</MonoLabel>;
}

function Chip({ text, highlighted = false }: { text: string; highlighted?: boolean }) {
  const boxClass = highlighted ? "bg-blue-soft" : "border border-line bg-card";
  const textClass = highlighted ? "text-blue-dark" : "text-text2";
  return (
    <View className={`rounded-[9px] px-[9px] py-[5px] ${boxClass}`}>
      <MonoLabel colorClass={textClass} sizeClass="text-[10.5px] tracking-[0.8px]">
        {text}
      </MonoLabel>
    </View>
  );
}

function CopiedToast() {
  const t = useT();
  const progress = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.sequence([
      Animated.timing(progress, { toValue: 1, duration: 300, useNativeDriver: USE_NATIVE_DRIVER }),
      Animated.delay(COPIED_MESSAGE_MS - 600),
      Animated.timing(progress, { toValue: 0, duration: 300, useNativeDriver: USE_NATIVE_DRIVER }),
    ]).start();
  }, [progress]);

  const translateY = progress.interpolate({ inputRange: [0, 1], outputRange: [12, 0] });

  return (
    <View pointerEvents="none" className="absolute bottom-24 left-0 right-0 items-center">
      <Animated.View
        accessibilityRole="alert"
        className="flex-row items-center gap-2 rounded-[14px] bg-ink px-4 py-2.5"
        style={{ opacity: progress, transform: [{ translateY }] }}
      >
        <Text className="font-mono text-[11px] text-green-bright">✓</Text>
        <Text className="font-mono text-[11px] tracking-[1px] text-white">{t("copiedToast")}</Text>
      </Animated.View>
    </View>
  );
}

export default function ComplaintScreen() {
  const t = useT();
  const insets = useSafeAreaInsets();
  const ticket = useStore((state) => state.ticket);
  const flight = useStore((state) => state.flight);
  const lang = useStore((state) => state.lang);
  const refreshFlight = useStore((state) => state.refreshFlight);

  const [to, setTo] = useState("");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [compensation, setCompensation] = useState<number | null>(null);
  const [receiptCount, setReceiptCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [copyCount, setCopyCount] = useState(0);
  const [copied, setCopied] = useState(false);
  const copyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const flightLoaded = flight !== null;

  useEffect(() => {
    if (!flightLoaded) {
      refreshFlight();
    }
  }, [flightLoaded, refreshFlight]);

  useEffect(() => {
    if (!ticket || !flight) {
      return;
    }
    setLoading(true);
    writeComplaint({ ticket, flight, lang })
      .then((letter) => {
        setSubject(hidePnr(letter.subject, ticket.pnr));
        const airlineName = flightAirline(ticket, flight);
        setBody(addAirlineToGreeting(hidePnr(letter.body, ticket.pnr), airlineName));
      })
      .catch(() => Alert.alert(t("letterError"), t("letterErrorHint")))
      .finally(() => setLoading(false));
    getRights(ticket.flight_iata, ticket, lang)
      .then((rights) => setCompensation(rights.compensation_eur ?? null))
      .catch(() => setCompensation(null));
  }, [ticket, flight, lang]);

  useEffect(() => {
    return () => {
      if (copyTimer.current) {
        clearTimeout(copyTimer.current);
      }
    };
  }, []);

  async function copyLetter() {
    await Clipboard.setStringAsync(`${subject}\n\n${body}`);
    setCopyCount(copyCount + 1);
    setCopied(true);
    if (copyTimer.current) {
      clearTimeout(copyTimer.current);
    }
    copyTimer.current = setTimeout(() => setCopied(false), COPIED_MESSAGE_MS);
  }

  async function openMail() {
    const url = buildMailtoUrl(to, subject, body);
    try {
      await Linking.openURL(url);
    } catch {
      Alert.alert(t("noMailApp"), t("noMailAppHint"));
    }
  }

  async function addReceipts() {
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], allowsMultipleSelection: true, quality: 0.6 });
    if (result.canceled) {
      return;
    }
    setReceiptCount(receiptCount + result.assets.length);
  }

  function goBack() {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace("/disruption");
    }
  }

  if (!ticket) {
    return <Redirect href="/" />;
  }

  const airline = flightAirline(ticket, flight);
  const amountText = compensation ? `€${compensation}` : t("compensation");
  const receiptsText = receiptCount === 0 ? t("receiptsPhoto") : t("receiptsAdded", { count: receiptCount });

  return (
    <KeyboardAvoidingView className="flex-1 bg-bg" behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <View className="flex-1 gap-3 px-5" style={{ paddingTop: insets.top + 8, paddingBottom: insets.bottom + 18 }}>
        <FadeInUp index={0} className="flex-row items-center gap-2.5">
          <Pressable
            onPress={goBack}
            accessibilityLabel={t("back")}
            className="h-10 w-10 items-center justify-center rounded-full border border-line bg-card active:bg-field"
          >
            <Icon name="back" size={18} strokeWidth={2.4} />
          </Pressable>
          <View>
            <MonoLabel sizeClass="text-[10.5px] tracking-[1.2px]">{t("letterTo", { airline })}</MonoLabel>
            <Text className="mt-0.5 font-inter-extrabold text-[22px] tracking-[-0.5px] text-ink">{t("claimYour", { amount: amountText })}</Text>
          </View>
        </FadeInUp>

        <FadeInUp index={1} className="flex-row flex-wrap gap-1.5">
          {compensation ? <Chip text={`€${compensation} · EU261 Art. 7`} highlighted /> : null}
          <Chip text={`${flightNumber(ticket.flight_iata)} · ${shortDate(ticket.date, lang)}`} />
          <Chip text={t("mealsHotelChip")} />
        </FadeInUp>

        {loading ? (
          <View className="flex-1 items-center justify-center gap-3">
            <ActivityIndicator color={colors.blue} />
            <Text className="font-inter text-[14px] text-muted">{t("writingLetter")}</Text>
          </View>
        ) : (
          <FadeInUp index={2} className="flex-1 gap-2.5">
            <View>
              <FieldLabel title={t("fieldTo")} />
              <TextInput
                value={to}
                onChangeText={setTo}
                placeholder={t("airlineEmailPlaceholder")}
                placeholderTextColor={colors.muted}
                keyboardType="email-address"
                autoCapitalize="none"
                accessibilityLabel={t("fieldTo")}
                className="mt-[5px] h-11 rounded-[14px] border border-line bg-card px-3.5 font-inter text-[14px] text-ink"
              />
            </View>
            <View>
              <FieldLabel title={t("fieldSubject")} />
              <TextInput
                value={subject}
                onChangeText={setSubject}
                multiline
                accessibilityLabel={t("fieldSubject")}
                className="mt-[5px] min-h-[60px] rounded-[14px] border border-line bg-card px-3.5 py-2.5 font-inter text-[14px] leading-5 text-ink"
              />
            </View>
            <View className="min-h-[160px] flex-1">
              <FieldLabel title={t("fieldLetter")} />
              <TextInput
                value={body}
                onChangeText={setBody}
                multiline
                textAlignVertical="top"
                accessibilityLabel={t("letter")}
                className="mt-[5px] flex-1 rounded-2xl border border-line bg-card px-3.5 py-3 font-inter text-[13.5px] leading-5 text-ink"
              />
            </View>
            <Pressable
              onPress={addReceipts}
              className="h-[46px] flex-row items-center justify-center gap-2 rounded-[14px] border-[1.5px] border-dashed border-dash bg-field active:border-blue active:bg-card"
            >
              <Icon name="camera" size={18} />
              <Text className="font-inter-semibold text-[14px] text-ink">{t("addReceipts")}</Text>
              <Text className="font-mono text-[10px] tracking-[0.8px] text-muted">{receiptsText}</Text>
            </Pressable>
          </FadeInUp>
        )}

        <FadeInUp index={3} className="mt-1 flex-row gap-2.5">
          <Button variant="white" title={t("copy")} icon="copy" width="flex" height={54} fontSize={15} disabled={loading} onPress={copyLetter} />
          <Button variant="blue" title={t("openInMail")} icon="mail" width="flex" height={54} fontSize={15} disabled={loading} onPress={openMail} />
        </FadeInUp>
      </View>

      {copied ? <CopiedToast key={copyCount} /> : null}
    </KeyboardAvoidingView>
  );
}
