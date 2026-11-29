import { CameraView, useCameraPermissions, type BarcodeScanningResult } from "expo-camera";
import { router } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { parseTicketRaw } from "@/api";
import { Button } from "@/components/Button";
import { Icon } from "@/components/Icon";
import { useStore } from "@/store";

export default function ScanScreen() {
  const insets = useSafeAreaInsets();
  const [permission, requestPermission] = useCameraPermissions();
  const [reading, setReading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const setDraftTicket = useStore((state) => state.setDraftTicket);

  async function handleScanned(result: BarcodeScanningResult) {
    if (reading) {
      return;
    }
    setReading(true);
    setError(null);
    try {
      const ticket = await parseTicketRaw(result.data);
      setDraftTicket(ticket);
      router.back();
    } catch {
      setError("This code is not a boarding pass. Try again.");
      setReading(false);
    }
  }

  if (!permission) {
    return <View className="flex-1 bg-ink" />;
  }

  if (!permission.granted) {
    return (
      <View className="flex-1 justify-center gap-4 bg-bg px-5">
        <Text className="font-inter-extrabold text-[26px] text-ink">Camera access</Text>
        <Text className="font-inter text-[15px] text-text2">
          Air Buddy needs the camera to read the barcode on your boarding pass.
        </Text>
        <Button variant="blue" title="Allow camera" width="full" onPress={requestPermission} />
        <Button variant="white" title="Cancel" width="full" onPress={() => router.back()} />
      </View>
    );
  }

  return (
    <View className="flex-1 bg-ink">
      <CameraView
        style={{ flex: 1 }}
        facing="back"
        barcodeScannerSettings={{ barcodeTypes: ["pdf417", "aztec", "qr"] }}
        onBarcodeScanned={reading ? undefined : handleScanned}
      />

      <View className="absolute left-0 right-0 flex-row items-center justify-between px-5" style={{ top: insets.top + 12 }}>
        <Pressable onPress={() => router.back()} className="h-11 w-11 items-center justify-center rounded-full bg-ink/60">
          <Icon name="close" color="white" />
        </Pressable>
      </View>

      <View className="absolute left-0 right-0 items-center px-5" style={{ bottom: insets.bottom + 32 }}>
        <View className="items-center gap-2 rounded-card bg-ink/70 px-5 py-4">
          {reading ? <ActivityIndicator color="white" /> : null}
          <Text className="text-center font-inter text-[15px] text-white">
            {reading ? "Reading your ticket…" : "Point the camera at the barcode on your boarding pass"}
          </Text>
          {error ? <Text className="text-center font-inter text-[13px] text-red-soft">{error}</Text> : null}
        </View>
      </View>
    </View>
  );
}
