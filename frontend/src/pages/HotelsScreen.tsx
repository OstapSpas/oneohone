/**
 * Готелі біля терміналу: відстань по прямій від BUD, адреса, сайт.
 * Дані з OSM/Overpass через бекенд, відсортовані за відстанню.
 */
import { Ionicons } from '@expo/vector-icons';
import React, { useCallback, useEffect, useState } from 'react';
import { Linking, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import * as api from '../api/client';
import type { Hotel } from '../api/types';
import { ScreenHeader } from '../components/shared';
import {
  AppText,
  Button,
  Card,
  Chip,
  EmptyState,
  ErrorNote,
  Loading,
} from '../components/ui';
import { useNav } from '../navigation';
import { colors, radius, space } from '../theme';

const RADIUS_OPTIONS: { label: string; value?: number }[] = [
  { label: 'Всі', value: undefined },
  { label: 'до 2 км', value: 2 },
  { label: 'до 5 км', value: 5 },
  { label: 'до 10 км', value: 10 },
];

export default function HotelsScreen() {
  const nav = useNav();
  const insets = useSafeAreaInsets();

  const [maxKm, setMaxKm] = useState<number | undefined>(undefined);
  const [hotels, setHotels] = useState<Hotel[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (radiusKm?: number) => {
    setLoading(true);
    setError(null);
    try {
      setHotels(await api.getHotels(radiusKm, 20));
    } catch (err) {
      setError(err instanceof api.ApiError ? err.friendly : 'Не вдалось завантажити готелі');
      setHotels([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load(maxKm);
  }, [load, maxKm]);

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={{
        paddingTop: insets.top + space.lg,
        paddingBottom: insets.bottom + space.xxl,
        paddingHorizontal: space.lg,
      }}
      refreshControl={
        <RefreshControl
          refreshing={loading}
          onRefresh={() => void load(maxKm)}
          tintColor={colors.accent}
        />
      }
    >
      <ScreenHeader
        title="Готелі поруч"
        subtitle="Якщо рейс перенесли на ранок"
        onBack={() => nav.goBack()}
      />

      <View style={styles.chipRow}>
        {RADIUS_OPTIONS.map((option) => (
          <Chip
            key={option.label}
            label={option.label}
            selected={maxKm === option.value}
            onPress={() => setMaxKm(option.value)}
          />
        ))}
      </View>

      {loading && hotels.length === 0 ? <Loading label="Шукаємо готелі…" /> : null}
      {error ? <ErrorNote message={error} onRetry={() => void load(maxKm)} /> : null}

      {!loading && !error && hotels.length === 0 ? (
        <EmptyState
          icon="bed-outline"
          title="У цьому радіусі нічого не знайшли"
          hint="Спробуйте збільшити радіус пошуку."
          action={
            <Button label="Скинути фільтр" variant="secondary" onPress={() => setMaxKm(undefined)} />
          }
        />
      ) : null}

      <View style={{ gap: space.md }}>
        {hotels.map((hotel) => (
          <HotelCard key={`${hotel.name}-${hotel.lat}-${hotel.lon}`} hotel={hotel} />
        ))}
      </View>

      {hotels.length > 0 ? (
        <Card style={{ marginTop: space.lg }}>
          <View style={{ flexDirection: 'row', gap: space.md }}>
            <Ionicons name="information-circle-outline" size={18} color={colors.info} />
            <AppText variant="caption" color={colors.textMuted} style={{ flex: 1 }}>
              Відстань — по прямій від терміналу 2B, не по дорозі. Реальний трансфер додайте
              приблизно 30–50%. Якщо рейс скасували, авіакомпанія має надати ночівлю — дивіться
              розділ «Мої права».
            </AppText>
          </View>
        </Card>
      ) : null}
    </ScrollView>
  );
}

function HotelCard({ hotel }: { hotel: Hotel }) {
  const walkMinutes = Math.max(5, Math.round((hotel.distance_km * 1.4 * 1000) / 80));

  return (
    <Card>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: space.md }}>
        <View style={styles.hotelIcon}>
          <Ionicons name="bed" size={19} color={colors.accent} />
        </View>
        <View style={{ flex: 1 }}>
          <AppText variant="subtitle">{hotel.name}</AppText>
          {hotel.address ? (
            <AppText variant="caption" color={colors.textMuted} style={{ marginTop: 2 }}>
              {hotel.address}
            </AppText>
          ) : null}

          <View style={styles.metaRow}>
            <Meta icon="navigate-outline" text={`${hotel.distance_km.toFixed(1)} км`} />
            <Meta icon="walk-outline" text={`~${walkMinutes} хв пішки`} />
          </View>

          {hotel.url ? (
            <Pressable
              onPress={() => void Linking.openURL(hotel.url as string)}
              style={({ pressed }) => [styles.link, pressed && { opacity: 0.7 }]}
            >
              <Ionicons name="open-outline" size={14} color={colors.accent} />
              <AppText variant="caption" color={colors.accent}>
                Сайт готелю
              </AppText>
            </Pressable>
          ) : null}
        </View>
      </View>
    </Card>
  );
}

function Meta({ icon, text }: { icon: keyof typeof Ionicons.glyphMap; text: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
      <Ionicons name={icon} size={13} color={colors.textFaint} />
      <AppText variant="caption" color={colors.textFaint}>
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
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space.sm,
    marginBottom: space.lg,
  },
  hotelIcon: {
    width: 42,
    height: 42,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.accentGlow,
    borderWidth: 1,
    borderColor: colors.accentDim,
  },
  metaRow: {
    flexDirection: 'row',
    gap: space.lg,
    marginTop: space.sm,
  },
  link: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: space.sm,
  },
});
