import * as Clipboard from "expo-clipboard";
import { router } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, Alert, KeyboardAvoidingView, Linking, Platform, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { getRights, writeComplaint } from "@/api";
import { Button } from "@/components/Button";
import { Icon } from "@/components/Icon";
import { useStore } from "@/store";

const COPIED_MESSAGE_MS = 2000;

interface FieldLabelProps {
  title: string;
}

function FieldLabel({ title }: FieldLabelProps) {
  return <Text className="mb-2 text-base font-semibold text-muted">{title}</Text>;
}

function buildMailtoUrl(to: string, subject: string, body: string): string {
  const query = `subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  return `mailto:${to}?${query}`;
}

export default function ComplaintScreen() {
  const insets = useSafeAreaInsets();
  const ticket = useStore((state) => state.ticket);
  const flight = useStore((state) => state.flight);
  const lang = useStore((state) => state.lang);
  const refreshFlight = useStore((state) => state.refreshFlight);

  const [to, setTo] = useState("");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [compensation, setCompensation] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [copied, setCopied] = useState(false);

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
        setTo(letter.to_email ?? "");
        setSubject(letter.subject);
        setBody(letter.body);
      })
      .catch(() => Alert.alert("Could not write the letter", "Please try again in a moment."))
      .finally(() => setLoading(false));
    getRights(ticket.flight_iata)
      .then((rights) => setCompensation(rights.compensation_eur ?? null))
      .catch(() => setCompensation(null));
  }, [ticket, flight, lang]);

  async function copyLetter() {
    await Clipboard.setStringAsync(`${subject}\n\n${body}`);
    setCopied(true);
    setTimeout(() => setCopied(false), COPIED_MESSAGE_MS);
  }

  async function openMail() {
    const url = buildMailtoUrl(to, subject, body);
    try {
      await Linking.openURL(url);
    } catch {
      Alert.alert("No mail app found", "Copy the letter and send it from your email.");
    }
  }

  return (
    <KeyboardAvoidingView className="flex-1 bg-surface" behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <View className="flex-row items-center gap-3 border-b border-border bg-bg px-3 pb-3" style={{ paddingTop: insets.top + 12 }}>
        <Pressable onPress={() => router.back()} className="h-11 w-11 items-center justify-center" accessibilityLabel="Back">
          <Icon name="back" />
        </Pressable>
        <Text className="text-xl font-bold text-ink">Complaint to the airline</Text>
      </View>

      {loading ? (
        <View className="flex-1 items-center justify-center gap-3">
          <ActivityIndicator />
          <Text className="text-base text-muted">Writing your letter…</Text>
        </View>
      ) : (
        <ScrollView contentContainerClassName="gap-4 p-4" keyboardShouldPersistTaps="handled">
          <View className="rounded-card bg-primary-soft p-4">
            <Text className="text-base text-primary">
              The letter is in English so the airline answers faster.
              {compensation ? (
                <Text>
                  {" "}The amount <Text className="font-bold">€{compensation}</Text> is based on EU 261/2004, Art. 7.
                </Text>
              ) : null}{" "}
              Check and edit it before sending.
            </Text>
          </View>

          <View>
            <FieldLabel title="To" />
            <TextInput
              value={to}
              onChangeText={setTo}
              placeholder="Airline complaints email"
              keyboardType="email-address"
              autoCapitalize="none"
              className="h-14 rounded-btn border border-border bg-bg px-4 text-lg text-ink"
            />
          </View>

          <View>
            <FieldLabel title="Subject" />
            <TextInput
              value={subject}
              onChangeText={setSubject}
              className="h-14 rounded-btn border border-border bg-bg px-4 text-lg text-ink"
            />
          </View>

          <View>
            <FieldLabel title="Letter" />
            <TextInput
              value={body}
              onChangeText={setBody}
              multiline
              textAlignVertical="top"
              className="min-h-80 rounded-btn border border-border bg-bg p-4 text-lg leading-7 text-ink"
            />
          </View>
        </ScrollView>
      )}

      <View className="flex-row gap-3 border-t border-border bg-bg px-4 pt-3" style={{ paddingBottom: insets.bottom + 12 }}>
        <View className="flex-1">
          <Button title={copied ? "Copied" : "Copy"} icon={copied ? "check" : "copy"} variant="secondary" disabled={loading} onPress={copyLetter} />
        </View>
        <View className="flex-1">
          <Button title="Open in mail" icon="mail" disabled={loading} onPress={openMail} />
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}
