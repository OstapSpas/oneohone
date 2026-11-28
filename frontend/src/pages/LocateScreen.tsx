/**
 * «Де я?» — фото таблички в терміналі -> вузол графа -> маршрут.
 *
 * Бекенд використовує Gemini Vision (або локальний фолбек), тому клієнт
 * просто надсилає JPEG і показує, що розпізнано.
 */
import { Ionicons } from '@expo/vector-icons';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as Haptics from 'expo-haptics';
import React, { useCallback, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import * as api from '../api/client';
import type { LocateResponse, Place } from '../api/types';
import { ScreenHeader } from '../components/shared';
import {
  AppText,
  Badge,
  Button,
  Card,
  ErrorNote,
  Loading,
  SectionTitle,
} from '../components/ui';
import { useNav } from '../navigation';
import { useApp } from '../state/AppContext';
import { colors, radius, space } from '../theme';

export default function LocateScreen() {
  const nav = useNav();
  const insets = useSafeAreaInsets();
  const { setCurrentPlace } = useApp();

  const [permission, requestPermission] = useCameraPermissions();
  const cameraRef = useRef<CameraView>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<LocateResponse | null>(null);
  const [place, setPlace] = useState<Place | null>(null);
  const [error, setError] = useState<string | null>(null);

  const capture = useCallback(async () => {
    if (!cameraRef.current || busy) return;
    setBusy(true);
    setError(null);
    setResult(null);
    setPlace(null);

    try {
      const photo = await cameraRef.current.takePictureAsync({
        quality: 0.5,
        skipProcessing: true,
      });
      if (!photo?.uri) throw new Error('Камера не повернула знімок');

      const located = await api.locate(photo.uri);
      setResult(located);

      if (located.place_id) {
        try {
          setPlace(await api.getPlace(located.place_id));
        } catch {
          /* місце могло не мати id — не критично */
        }
      }
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (err) {
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      setError(err instanceof api.ApiError ? err.friendly : 'Не вдалось розпізнати табличку');
    } finally {
      setBusy(false);
    }
  }, [busy]);

  const useThisLocation = useCallback(() => {
    const nodeId = result?.node_id ?? result?.place_id;
    if (!nodeId) return;
    setCurrentPlace(nodeId, place?.name ?? result?.read_text ?? 'Моє місце');
    nav.navigate('map', {});
  }, [result, place, setCurrentPlace, nav]);

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={{
        paddingTop: insets.top + space.lg,
        paddingBottom: insets.bottom + space.xxl,
        paddingHorizontal: space.lg,
      }}
    >
      <ScreenHeader
        title="Де я?"
        subtitle="Сфотографуйте табличку або номер гейта"
        onBack={() => nav.goBack()}
      />

      <View style={styles.cameraFrame}>
        {permission?.granted ? (
          <CameraView ref={cameraRef} style={StyleSheet.absoluteFill} facing="back" />
        ) : (
          <View style={styles.permissionBox}>
            <Ionicons name="camera-outline" size={38} color={colors.textFaint} />
            <AppText variant="bodyStrong" center style={{ marginTop: space.md }}>
              Немає доступу до камери
            </AppText>
            <Button
              label="Дозволити камеру"
              onPress={() => void requestPermission()}
              style={{ marginTop: space.lg }}
            />
          </View>
        )}

        {permission?.granted ? (
          <View style={styles.frameOverlay} pointerEvents="none">
            <View style={styles.cornerTL} />
            <View style={styles.cornerTR} />
            <View style={styles.cornerBL} />
            <View style={styles.cornerBR} />
          </View>
        ) : null}
      </View>

      <Button
        label={busy ? 'Розпізнаємо…' : 'Зробити фото'}
        icon="camera"
        onPress={() => void capture()}
        loading={busy}
        disabled={!permission?.granted}
        full
        style={{ marginTop: space.lg }}
      />

      {error ? (
        <View style={{ marginTop: space.md }}>
          <ErrorNote message={error} />
        </View>
      ) : null}

      {busy ? <Loading label="Аналізуємо зображення…" /> : null}

      {result ? (
        <Card style={{ marginTop: space.lg }}>
          <SectionTitle title="Розпізнано" />
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
            <View style={styles.resultIcon}>
              <Ionicons name="location" size={20} color={colors.accent} />
            </View>
            <View style={{ flex: 1 }}>
              <AppText variant="subtitle">
                {place?.name ?? result.read_text ?? 'Ваше місце'}
              </AppText>
              <AppText variant="caption" color={colors.textMuted}>
                {result.read_text ? `Напис: «${result.read_text}»` : 'Напис не розпізнано'}
              </AppText>
            </View>
            <Badge
              label={
                result.confidence === 'high'
                  ? 'точно'
                  : result.confidence === 'medium'
                    ? 'ймовірно'
                    : 'невпевнено'
              }
              color={
                result.confidence === 'high'
                  ? colors.success
                  : result.confidence === 'medium'
                    ? colors.warn
                    : colors.danger
              }
              background={
                result.confidence === 'high'
                  ? colors.successGlow
                  : result.confidence === 'medium'
                    ? colors.warnGlow
                    : colors.dangerGlow
              }
            />
          </View>

          {result.node_id ? (
            <AppText variant="caption" color={colors.textFaint} style={{ marginTop: space.sm }}>
              Вузол графа: {result.node_id}
            </AppText>
          ) : null}

          <Button
            label="Прокласти маршрут звідси"
            icon="navigate"
            onPress={useThisLocation}
            disabled={!(result.node_id || result.place_id)}
            full
            style={{ marginTop: space.lg }}
          />

          {!(result.node_id || result.place_id) ? (
            <AppText
              variant="caption"
              color={colors.textMuted}
              style={{ marginTop: space.md }}
            >
              Напис не збігся з жодною точкою карти. Спробуйте сфотографувати
              табличку ближче або виберіть місце вручну на карті.
            </AppText>
          ) : null}
        </Card>
      ) : null}

      {/* --- Поради --- */}
      <Card style={{ marginTop: space.lg }}>
        <SectionTitle title="Що фотографувати" />
        <View style={{ gap: space.md }}>
          <Tip icon="airplane-outline" text="Табличка з номером гейта (A12, B7)" />
          <Tip icon="trail-sign-outline" text="Покажчик на стіні або стелі" />
          <Tip icon="cube-outline" text="Стійка з номером виходу або зони" />
          <Tip icon="bag-handle-outline" text="Табло прибуття біля багажної стрічки" />
        </View>
      </Card>

      <Button
        label="Ввести вручну на карті"
        icon="map-outline"
        variant="ghost"
        onPress={() => nav.navigate('map')}
        full
        style={{ marginTop: space.lg }}
      />
    </ScrollView>
  );
}

function Tip({ icon, text }: { icon: keyof typeof Ionicons.glyphMap; text: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
      <Ionicons name={icon} size={16} color={colors.accent} />
      <AppText variant="caption" color={colors.textMuted} style={{ flex: 1 }}>
        {text}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  cameraFrame: {
    height: 300,
    borderRadius: radius.xl,
    overflow: 'hidden',
    backgroundColor: colors.bgElevated,
    borderWidth: 1,
    borderColor: colors.border,
  },
  permissionBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: space.xl,
  },
  frameOverlay: {
    ...StyleSheet.absoluteFill,
    margin: space.xl,
  },
  cornerTL: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: 34,
    height: 34,
    borderTopWidth: 3,
    borderLeftWidth: 3,
    borderColor: colors.accent,
    borderTopLeftRadius: 8,
  },
  cornerTR: {
    position: 'absolute',
    top: 0,
    right: 0,
    width: 34,
    height: 34,
    borderTopWidth: 3,
    borderRightWidth: 3,
    borderColor: colors.accent,
    borderTopRightRadius: 8,
  },
  cornerBL: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    width: 34,
    height: 34,
    borderBottomWidth: 3,
    borderLeftWidth: 3,
    borderColor: colors.accent,
    borderBottomLeftRadius: 8,
  },
  cornerBR: {
    position: 'absolute',
    bottom: 0,
    right: 0,
    width: 34,
    height: 34,
    borderBottomWidth: 3,
    borderRightWidth: 3,
    borderColor: colors.accent,
    borderBottomRightRadius: 8,
  },
  resultIcon: {
    width: 42,
    height: 42,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.accentGlow,
    borderWidth: 1,
    borderColor: colors.accentDim,
  },
});
