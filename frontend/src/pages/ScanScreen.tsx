/**
 * Сканування посадкового талона.
 *
 * Три шляхи:
 *   1. Камера ловить QR-код (BCBP) -> POST /api/ticket/parse {raw}  (основний);
 *   2. Демо-квиток однією кнопкою (для сцени, коли камера не потрібна);
 *   3. Ручне введення номера рейсу, якщо QR пошкоджений.
 *
 * Фото талона надсилається на бекенд лише як запасний варіант: QR-код
 * читається на пристрої, тож у більшості випадків зображення нікуди не йде.
 */
import { Ionicons } from '@expo/vector-icons';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as Haptics from 'expo-haptics';
import React, { useCallback, useRef, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import * as api from '../api/client';
import { inspectScan } from '../bcbp';
import { ScreenHeader } from '../components/shared';
import { AppText, Button, Card, ErrorNote, Loading } from '../components/ui';
import { useNav } from '../navigation';
import { useApp } from '../state/AppContext';
import { colors, font, radius, space } from '../theme';

/**
 * Демо-квиток. Той самий рядок, що використовують тести бекенду,
 * тому розбір гарантовано проходить.
 */
const DEMO_RAW = 'M1HRECHKOVSKYI/IVAN   EDEMO123BUDLTNW6 02269332Y012A00011';

export default function ScanScreen() {
  const nav = useNav();
  const insets = useSafeAreaInsets();
  const { setTicket } = useApp();

  const [permission, requestPermission] = useCameraPermissions();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [manualOpen, setManualOpen] = useState(false);
  const [manualValue, setManualValue] = useState('');
  const [lastScan, setLastScan] = useState<string | null>(null);

  // захист від подвійного спрацювання, поки йде запит
  const lockRef = useRef(false);

  const submitRaw = useCallback(
    async (raw: string) => {
      if (lockRef.current) return;
      lockRef.current = true;
      setBusy(true);
      setError(null);
      setLastScan(raw.slice(0, 60));

      try {
        const ticket = await api.parseTicketRaw(raw);
        await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        await setTicket(ticket);
        nav.navigate('flight', {}, { replace: true });
      } catch (err) {
        await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
        const message =
          err instanceof api.ApiError ? err.friendly : 'Не вдалось розпізнати посадковий талон';
        setError(message);
      } finally {
        setBusy(false);
        lockRef.current = false;
      }
    },
    [nav, setTicket],
  );

  const onBarcodeScanned = useCallback(
    ({ data }: { data: string }) => {
      const hint = inspectScan(data);
      // приймаємо лише те, що справді схоже на BCBP — інакше камера «ловитиме» все підряд
      if (hint.looksLikeBcbp) {
        void submitRaw(data);
      }
    },
    [submitRaw],
  );

  const submitManual = useCallback(() => {
    const value = manualValue.trim();
    if (!value) return;
    const hint = inspectScan(value);
    if (hint.looksLikeBcbp) {
      void submitRaw(value);
      return;
    }
    // ввели просто номер рейсу — цього достатньо, щоб показати статус
    if (hint.flightIata) {
      void submitRaw(`${hint.flightIata}|MANUAL`);
      return;
    }
    setError('Введіть QR-рядок (M1...) або номер рейсу, наприклад W62269');
  }, [manualValue, submitRaw]);

  // --- екран дозволу камери --------------------------------------------
  if (!permission) {
    return (
      <View style={[styles.container, { paddingTop: insets.top + space.lg }]}>
        <Loading label="Перевіряємо доступ до камери…" />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <ScrollView
        contentContainerStyle={{
          paddingTop: insets.top + space.lg,
          paddingBottom: insets.bottom + space.xxl,
          paddingHorizontal: space.lg,
        }}
        keyboardShouldPersistTaps="handled"
      >
        <ScreenHeader
          title="Сканування"
          subtitle="Наведіть камеру на QR-код талона"
          onBack={() => nav.goBack()}
        />

        {/* --- Вікно камери --- */}
        <View style={styles.cameraFrame}>
          {permission.granted ? (
            <>
              <CameraView
                style={StyleSheet.absoluteFill}
                facing="back"
                barcodeScannerSettings={{ barcodeTypes: ['qr', 'pdf417', 'aztec'] }}
                onBarcodeScanned={busy ? undefined : onBarcodeScanned}
              />
              <View style={styles.cameraOverlay} pointerEvents="none">
                <View style={styles.reticle} />
                <AppText variant="caption" color={colors.white} center style={styles.cameraHint}>
                  {busy ? 'Розпізнаємо…' : 'Тримайте QR у рамці'}
                </AppText>
              </View>
            </>
          ) : (
            <View style={styles.permissionBox}>
              <Ionicons name="camera-outline" size={38} color={colors.textFaint} />
              <AppText variant="bodyStrong" center style={{ marginTop: space.md }}>
                Немає доступу до камери
              </AppText>
              <AppText variant="caption" color={colors.textMuted} center style={{ marginTop: 4 }}>
                Дозвольте камеру або скористайтесь демо-квитком нижче.
              </AppText>
              <Button
                label="Дозволити камеру"
                onPress={() => void requestPermission()}
                style={{ marginTop: space.lg }}
              />
            </View>
          )}
        </View>

        {error ? (
          <View style={{ marginTop: space.lg }}>
            <ErrorNote message={error} />
          </View>
        ) : null}

        {lastScan && !error ? (
          <AppText variant="caption" color={colors.textFaint} center style={{ marginTop: space.md }}>
            Розпізнано: {lastScan}…
          </AppText>
        ) : null}

        {/* --- Демо та ручне введення --- */}
        <View style={{ marginTop: space.xl, gap: space.md }}>
          <Button
            label="Демо-квиток (для сцени)"
            icon="flash-outline"
            variant="secondary"
            onPress={() => void submitRaw(DEMO_RAW)}
            loading={busy}
            full
          />
          <Button
            label={manualOpen ? 'Сховати ручне введення' : 'Ввести вручну'}
            icon="keypad-outline"
            variant="ghost"
            onPress={() => setManualOpen((prev) => !prev)}
            full
          />
        </View>

        {manualOpen ? (
          <KeyboardAvoidingView
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
            style={{ marginTop: space.md }}
          >
            <Card>
              <AppText variant="label" color={colors.textMuted}>
                QR-рядок (M1…) або номер рейсу
              </AppText>
              <TextInput
                value={manualValue}
                onChangeText={setManualValue}
                placeholder="M1HRECHKOVSKYI/IVAN… або W62269"
                placeholderTextColor={colors.textFaint}
                autoCapitalize="characters"
                autoCorrect={false}
                multiline
                style={styles.input}
              />
              <Button
                label="Розпізнати"
                icon="checkmark"
                onPress={submitManual}
                loading={busy}
                full
                style={{ marginTop: space.md }}
              />
            </Card>
          </KeyboardAvoidingView>
        ) : null}

        <Pressable onPress={() => nav.goBack()} style={styles.skipButton}>
          <AppText variant="caption" color={colors.textFaint}>
            Пропустити та переглянути карту
          </AppText>
        </Pressable>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  cameraFrame: {
    height: 340,
    borderRadius: radius.xl,
    overflow: 'hidden',
    backgroundColor: colors.bgElevated,
    borderWidth: 1,
    borderColor: colors.border,
  },
  cameraOverlay: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  reticle: {
    width: 210,
    height: 210,
    borderRadius: radius.lg,
    borderWidth: 2.5,
    borderColor: colors.accent,
    backgroundColor: 'transparent',
  },
  cameraHint: {
    position: 'absolute',
    bottom: space.lg,
    textShadowColor: colors.black,
    textShadowRadius: 6,
  },
  permissionBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: space.xl,
  },
  input: {
    marginTop: space.sm,
    minHeight: 76,
    maxHeight: 140,
    padding: space.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.bgElevated,
    color: colors.text,
    fontSize: 14,
    fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
    textAlignVertical: 'top',
  },
  skipButton: {
    alignSelf: 'center',
    marginTop: space.xl,
    padding: space.md,
  },
});
