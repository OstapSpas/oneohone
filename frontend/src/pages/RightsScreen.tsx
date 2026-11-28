/**
 * Мої права — EU261/2004 у людському вигляді.
 *
 * Сума компенсації залежить від дистанції рейсу (її рахує бекенд),
 * тому екран не «вигадує» цифри, а показує те, що повернув сервер.
 */
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import React, { useCallback, useEffect, useState } from 'react';
import { Linking, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import * as api from '../api/client';
import type { RightsResponse } from '../api/types';
import { ScreenHeader } from '../components/shared';
import {
  AppText,
  Badge,
  Button,
  Card,
  Divider,
  EmptyState,
  ErrorNote,
  Loading,
  SectionTitle,
} from '../components/ui';
import { useNav } from '../navigation';
import { useApp } from '../state/AppContext';
import { colors, radius, space } from '../theme';

export default function RightsScreen() {
  const nav = useNav();
  const insets = useSafeAreaInsets();
  const { ticket, flight } = useApp();

  const [data, setData] = useState<RightsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const flightIata = ticket?.flight_iata ?? flight?.flight_iata ?? 'W62202';

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setData(
        await api.getRights(flightIata, {
          date: ticket?.date,
          from: ticket?.from,
          to: ticket?.to,
        }),
      );
    } catch (err) {
      setError(err instanceof api.ApiError ? err.friendly : 'Не вдалось отримати інформацію');
    } finally {
      setLoading(false);
    }
  }, [flightIata, ticket?.date, ticket?.from, ticket?.to]);

  useEffect(() => {
    void load();
  }, [load]);

  const disruption = nav.params.disruption === true || flight?.status === 'cancelled';

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={{
        paddingTop: insets.top + space.lg,
        paddingBottom: insets.bottom + space.xxl,
        paddingHorizontal: space.lg,
      }}
      refreshControl={
        <RefreshControl refreshing={loading} onRefresh={() => void load()} tintColor={colors.accent} />
      }
    >
      <ScreenHeader
        title="Мої права"
        subtitle={disruption ? 'Рейс скасовано або затримано' : `Рейс ${flightIata}`}
        onBack={() => nav.goBack()}
      />

      {disruption ? (
        <Card style={{ borderColor: colors.danger, marginBottom: space.lg }}>
          <View style={{ flexDirection: 'row', gap: space.md }}>
            <Ionicons name="alert-circle" size={20} color={colors.danger} />
            <AppText variant="caption" color={colors.text} style={{ flex: 1 }}>
              Скасування або затримка понад 3 години — це підстава для компенсації за
              Регламентом ЄС 261/2004. Збережіть посадковий талон і всі чеки.
            </AppText>
          </View>
        </Card>
      ) : null}

      {loading && !data ? <Loading label="Перевіряємо ваші права…" /> : null}
      {error ? <ErrorNote message={error} onRetry={() => void load()} /> : null}

      {data ? (
        <>
          {/* --- Сума --- */}
          <Card glow={data.compensation_eur ? colors.accent : undefined}>
            <AppText variant="caption" color={colors.textMuted}>
              Можлива компенсація
            </AppText>
            <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: space.sm }}>
              <AppText
                variant="hero"
                color={data.compensation_eur ? colors.accent : colors.textMuted}
                style={{ fontSize: 44 }}
              >
                {data.compensation_eur ? `${data.compensation_eur} €` : '—'}
              </AppText>
              {data.compensation_eur ? (
                <Badge label="на пасажира" color={colors.accent} background={colors.accentGlow} />
              ) : null}
            </View>
            <AppText variant="caption" color={colors.textMuted} style={{ marginTop: space.sm }}>
              {data.summary}
            </AppText>
          </Card>

          {/* --- Допомога --- */}
          {data.care.length > 0 ? (
            <Card style={{ marginTop: space.lg }}>
              <SectionTitle title="Що мають надати безкоштовно" />
              <View style={{ gap: space.md }}>
                {data.care.map((item) => (
                  <View key={item} style={styles.bullet}>
                    <Ionicons name="checkmark-circle" size={16} color={colors.success} />
                    <AppText variant="caption" color={colors.textMuted} style={{ flex: 1 }}>
                      {item}
                    </AppText>
                  </View>
                ))}
              </View>
            </Card>
          ) : null}

          {/* --- Умови --- */}
          {data.conditions.length > 0 ? (
            <Card style={{ marginTop: space.md }}>
              <SectionTitle title="Коли компенсація не належить" />
              <View style={{ gap: space.md }}>
                {data.conditions.map((item) => (
                  <View key={item} style={styles.bullet}>
                    <Ionicons name="remove-circle" size={16} color={colors.warn} />
                    <AppText variant="caption" color={colors.textMuted} style={{ flex: 1 }}>
                      {item}
                    </AppText>
                  </View>
                ))}
              </View>
            </Card>
          ) : null}

          {/* --- Джерела --- */}
          {data.sources.length > 0 ? (
            <Card style={{ marginTop: space.md }}>
              <SectionTitle title="Джерела" />
              {data.sources.map((source, index) => (
                <View key={source.title}>
                  {index > 0 ? <Divider /> : null}
                  <Pressable
                    disabled={!source.url}
                    onPress={() => {
                      if (source.url) void Linking.openURL(source.url);
                    }}
                    style={({ pressed }) => [styles.source, pressed && { opacity: 0.7 }]}
                  >
                    <Ionicons
                      name={source.url ? 'link-outline' : 'document-text-outline'}
                      size={15}
                      color={colors.accent}
                    />
                    <AppText variant="caption" color={colors.text} style={{ flex: 1 }}>
                      {source.title}
                    </AppText>
                    {source.url ? (
                      <Ionicons name="chevron-forward" size={14} color={colors.textFaint} />
                    ) : null}
                  </Pressable>
                </View>
              ))}
            </Card>
          ) : null}
        </>
      ) : null}

      {!loading && !error && !data ? (
        <EmptyState
          icon="shield-checkmark-outline"
          title="Немає даних про рейс"
          hint="Відскануйте посадковий талон, щоб побачити свої права."
          action={<Button label="Сканувати талон" onPress={() => nav.navigate('scan')} />}
        />
      ) : null}

      {/* --- Дії --- */}
      <Button
        label="Скласти скаргу"
        icon="create-outline"
        onPress={() => {
          void Haptics.selectionAsync();
          nav.navigate('complaint');
        }}
        full
        style={{ marginTop: space.lg }}
      />

      <Button
        label="Офіційний портал ЄС"
        icon="open-outline"
        variant="secondary"
        onPress={() => void Linking.openURL('https://europa.eu/youreurope/citizens/travel/passenger-rights/air/index_en.htm')}
        full
        style={{ marginTop: space.sm }}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  bullet: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: space.sm,
  },
  source: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingVertical: space.md,
  },
});
