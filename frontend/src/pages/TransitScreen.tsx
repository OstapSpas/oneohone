/**
 * Транспорт до міста: 100E Airport Express + таксі.
 * Часи відправлень — реальні, з GTFS-розкладу BKK на бекенді.
 */
import { Ionicons } from '@expo/vector-icons';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Linking, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import * as api from '../api/client';
import type { TransitOption, TransitResponse } from '../api/types';
import { ScreenHeader } from '../components/shared';
import {
  AppText,
  Badge,
  Button,
  Card,
  Chip,
  ErrorNote,
  Loading,
  SectionTitle,
} from '../components/ui';
import { useNav } from '../navigation';
import { colors, radius, space } from '../theme';

const BUD_COORDS = { lat: 47.4369, lon: 19.2556 };

export default function TransitScreen() {
  const nav = useNav();
  const insets = useSafeAreaInsets();

  const [data, setData] = useState<TransitResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [mode, setMode] = useState<'bus' | 'taxi'>('bus');
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError(null);
    try {
      setData(await api.getTransit(BUD_COORDS.lat, BUD_COORDS.lon));
    } catch (err) {
      setError(err instanceof api.ApiError ? err.friendly : 'Не вдалось завантажити розклад');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
    // розклад оновлюємо щохвилини, щоб часи не «застигали»
    timerRef.current = setInterval(() => void load(true), 60_000);
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [load]);

  const options = data?.options ?? [];
  const active = options.find((option) => option.mode === mode) ?? options[0];

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={{
        paddingTop: insets.top + space.lg,
        paddingBottom: insets.bottom + 110,
        paddingHorizontal: space.lg,
      }}
      refreshControl={
        <RefreshControl
          refreshing={loading}
          onRefresh={() => void load()}
          tintColor={colors.accent}
        />
      }
    >
      <ScreenHeader
        title="До міста"
        subtitle="Центр Будапешта за 40 хвилин"
        right={
          <Pressable onPress={() => void load()} hitSlop={8} style={styles.iconButton}>
            <Ionicons name="refresh" size={17} color={colors.accent} />
          </Pressable>
        }
      />

      {loading && !data ? <Loading label="Отримуємо розклад…" /> : null}
      {error ? <ErrorNote message={error} onRetry={() => void load()} /> : null}

      {/* --- Перемикач --- */}
      <View style={{ flexDirection: 'row', gap: space.sm, marginBottom: space.lg }}>
        <Chip
          label="Автобус 100E"
          icon="bus-outline"
          selected={mode === 'bus'}
          onPress={() => setMode('bus')}
        />
        <Chip
          label="Таксі / Bolt"
          icon="car-outline"
          selected={mode === 'taxi'}
          onPress={() => setMode('taxi')}
        />
      </View>

      {active ? <OptionCard option={active} /> : null}

      {/* --- Розклад --- */}
      {active?.mode === 'bus' && active.nearest_stop ? (
        <Card style={{ marginTop: space.md }}>
          <SectionTitle title="Найближчі відправлення" />
          <View style={styles.departuresRow}>
            {active.nearest_stop.next_departures.map((time, index) => (
              <View
                key={`${time}-${index}`}
                style={[styles.departure, index === 0 && styles.departureNext]}
              >
                <AppText
                  variant="title"
                  color={index === 0 ? colors.accent : colors.text}
                  style={{ fontSize: index === 0 ? 26 : 20 }}
                >
                  {time}
                </AppText>
                {index === 0 ? (
                  <AppText variant="caption" color={colors.accent}>
                    наступний
                  </AppText>
                ) : null}
              </View>
            ))}
          </View>
          <AppText variant="caption" color={colors.textFaint} style={{ marginTop: space.md }}>
            Зупинка: {active.nearest_stop.name} ·{' '}
            {Math.round(active.nearest_stop.distance_km * 1000)} м від терміналу
          </AppText>
        </Card>
      ) : null}

      {/* --- Факти --- */}
      <View style={{ marginTop: space.lg, gap: space.md }}>
        <Fact
          icon="cash-outline"
          title="Оплата карткою"
          body="Квиток 2 500 HUF. Прикладайте банківську карту до валідатора в автобусі — Budapest Pay&GO. Готівку не приймають."
          tint={colors.success}
        />
        <Fact
          icon="alert-circle-outline"
          title="Не плутайте з 200E"
          body="Квиток 100E не діє в автобусі 200E. Якщо сіли не в той автобус — потрібен інший квиток або проїзний."
          tint={colors.warn}
        />
        <Fact
          icon="moon-outline"
          title="Ходить цілодобово"
          body="Вдень інтервал 15 хв, уночі — 30 хв. Останній рейс близько 23:35, далі 00:05."
          tint={colors.info}
        />
      </View>

      {/* --- Куди їхати --- */}
      <Card style={{ marginTop: space.lg }}>
        <SectionTitle title="Корисні зупинки" />
        <StopRow name="Deák Ferenc tér M" note="центр, пересадка на метро M1/M2/M3" />
        <StopRow name="Kálvin tér M" note="пересадка на M3/M4, ринок" last />
      </Card>

      <Button
        label="Відкрити сайт BKK"
        icon="open-outline"
        variant="secondary"
        onPress={() => void Linking.openURL('https://bkk.hu/en/travel-information/airport-express/')}
        full
        style={{ marginTop: space.lg }}
      />

      <Button
        label="Готелі поруч"
        icon="bed-outline"
        variant="ghost"
        onPress={() => nav.navigate('hotels')}
        full
        style={{ marginTop: space.sm }}
      />
    </ScrollView>
  );
}

function OptionCard({ option }: { option: TransitOption }) {
  return (
    <Card style={{ borderColor: colors.accentDim }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
        <View style={styles.modeIcon}>
          <Ionicons
            name={option.mode === 'bus' ? 'bus' : 'car'}
            size={22}
            color={colors.accent}
          />
        </View>
        <View style={{ flex: 1 }}>
          <AppText variant="subtitle">{option.title}</AppText>
          <AppText variant="caption" color={colors.textMuted}>
            {option.duration_min ? `~${option.duration_min} хв` : ''}
            {option.price_huf ? ` · ${option.price_huf.toLocaleString('uk-UA')} HUF` : ''}
          </AppText>
        </View>
      </View>
      <AppText variant="caption" color={colors.textMuted} style={{ marginTop: space.md }}>
        {option.description}
      </AppText>
    </Card>
  );
}

function Fact({
  icon,
  title,
  body,
  tint,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  body: string;
  tint: string;
}) {
  return (
    <View style={[styles.fact, { borderColor: `${tint}44`, backgroundColor: `${tint}11` }]}>
      <Ionicons name={icon} size={18} color={tint} />
      <View style={{ flex: 1 }}>
        <AppText variant="bodyStrong" color={tint}>
          {title}
        </AppText>
        <AppText variant="caption" color={colors.textMuted} style={{ marginTop: 2 }}>
          {body}
        </AppText>
      </View>
    </View>
  );
}

function StopRow({ name, note, last }: { name: string; note: string; last?: boolean }) {
  return (
    <View style={[styles.stopRow, !last && styles.stopBorder]}>
      <Ionicons name="location-outline" size={15} color={colors.accent} />
      <View style={{ flex: 1 }}>
        <AppText variant="bodyStrong">{name}</AppText>
        <AppText variant="caption" color={colors.textFaint}>
          {note}
        </AppText>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  iconButton: {
    width: 36,
    height: 36,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  modeIcon: {
    width: 46,
    height: 46,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.accentGlow,
    borderWidth: 1,
    borderColor: colors.accentDim,
  },
  departuresRow: {
    flexDirection: 'row',
    gap: space.md,
  },
  departure: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: space.md,
    borderRadius: radius.md,
    backgroundColor: colors.bgElevated,
    borderWidth: 1,
    borderColor: colors.border,
  },
  departureNext: {
    borderColor: colors.accent,
    backgroundColor: colors.accentGlow,
  },
  fact: {
    flexDirection: 'row',
    gap: space.md,
    padding: space.md,
    borderRadius: radius.md,
    borderWidth: 1,
  },
  stopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingVertical: space.md,
  },
  stopBorder: {
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
});
