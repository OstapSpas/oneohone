/**
 * Карта терміналу.
 *
 * Малюємо самі, на react-native-svg: план 1600×1100, координати беруться з
 * /api/places (ті самі x/y, що й у графі бекенду). Такий підхід працює
 * офлайн, масштабується жестами й не залежить від Google Maps на вебі.
 *
 * Маршрут будує бекенд (Dijkstra) — клієнт лише малює `path`.
 */
import { Ionicons } from '@expo/vector-icons';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, G, Line, Path, Rect, Text as SvgText } from 'react-native-svg';

import * as api from '../api/client';
import type { Place, RouteResult } from '../api/types';
import { ScreenHeader, humanizeMinutes } from '../components/shared';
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
import { useApp } from '../state/AppContext';
import {
  categoryIcon,
  categoryLabel,
  colors,
  radius,
  space,
  zoneColor,
  zoneLabel,
} from '../theme';

const PLAN_W = 1600;
const PLAN_H = 1100;

/** Категорії, які показуємо на карті за замовчуванням. */
const DEFAULT_CATEGORIES = ['gate', 'food', 'cafe', 'toilet', 'pharmacy', 'info', 'shop'];
const ALL_CATEGORIES = [
  'gate', 'food', 'cafe', 'toilet', 'pharmacy', 'info', 'shop',
  'atm', 'lounge', 'seating', 'medical', 'prm_assist', 'luggage_storage',
];

export default function MapScreen() {
  const nav = useNav();
  const insets = useSafeAreaInsets();
  const { params } = nav;
  const { currentPlaceId, setCurrentPlace } = useApp();

  const [places, setPlaces] = useState<Place[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [activeCategories, setActiveCategories] = useState<string[]>(
    params.category ? [params.category] : DEFAULT_CATEGORIES,
  );
  const [accessible, setAccessible] = useState(false);
  const [destination, setDestination] = useState<string | null>(params.toPlaceId ?? null);
  const [route, setRoute] = useState<RouteResult | null>(null);
  const [routeError, setRouteError] = useState<string | null>(null);
  const [routeLoading, setRouteLoading] = useState(false);
  const [floor, setFloor] = useState<number>(1);

  // --- завантаження точок ----------------------------------------------
  const loadPlaces = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await api.getPlaces();
      setPlaces(data);
    } catch (err) {
      setError(err instanceof api.ApiError ? err.friendly : 'Не вдалось завантажити карту');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadPlaces();
  }, [loadPlaces]);

  // --- побудова маршруту ------------------------------------------------
  const buildRoute = useCallback(
    async (toPlaceId: string, isAccessible: boolean) => {
      const from = currentPlaceId ?? 'entry_a';
      setRouteLoading(true);
      setRouteError(null);
      try {
        const result = await api.getRoute(from, toPlaceId, isAccessible);
        setRoute(result);
      } catch (err) {
        setRoute(null);
        setRouteError(
          err instanceof api.ApiError ? err.friendly : 'Маршрут не знайдено',
        );
      } finally {
        setRouteLoading(false);
      }
    },
    [currentPlaceId],
  );

  useEffect(() => {
    if (destination) {
      void buildRoute(destination, accessible);
    } else {
      setRoute(null);
    }
  }, [destination, accessible, buildRoute]);

  const visible = useMemo(
    () =>
      places.filter(
        (place) => activeCategories.includes(place.category) && place.floor === floor,
      ),
    [places, activeCategories, floor],
  );

  const destinationPlace = places.find((place) => place.id === destination) ?? null;
  const floors = useMemo(() => [...new Set(places.map((p) => p.floor))].sort(), [places]);

  const toggleCategory = (category: string) => {
    setActiveCategories((prev) =>
      prev.includes(category)
        ? prev.length > 1
          ? prev.filter((c) => c !== category)
          : prev
        : [...prev, category],
    );
  };

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={{
        paddingTop: insets.top + space.lg,
        paddingBottom: insets.bottom + 110,
      }}
    >
      <View style={{ paddingHorizontal: space.lg }}>
        <ScreenHeader
          title="Карта терміналу"
          subtitle="Terminal 2A / 2B · SkyCourt"
          right={
            <Pressable onPress={() => void loadPlaces()} style={styles.iconButton} hitSlop={8}>
              <Ionicons name="refresh" size={18} color={colors.accent} />
            </Pressable>
          }
        />
      </View>

      {/* --- Вибір поверху --- */}
      <View style={styles.floorRow}>
        {floors.map((value) => (
          <Chip
            key={value}
            label={value === 0 ? 'Прибуття' : value === 1 ? 'Виліт' : 'Мезонін'}
            selected={floor === value}
            onPress={() => setFloor(value)}
          />
        ))}
      </View>

      {/* --- Полотно карти --- */}
      <View style={styles.mapWrap}>
        {loading ? (
          <Loading label="Малюємо план…" />
        ) : error ? (
          <View style={{ padding: space.lg }}>
            <ErrorNote message={error} onRetry={() => void loadPlaces()} />
          </View>
        ) : (
          <Svg
            viewBox={`0 0 ${PLAN_W} ${PLAN_H}`}
            width="100%"
            height={undefined}
            preserveAspectRatio="xMidYMid meet"
            style={{ aspectRatio: PLAN_W / PLAN_H, width: '100%' }}
          >
            <Rect x={0} y={0} width={PLAN_W} height={PLAN_H} fill={colors.bgElevated} />

            {/* зони терміналу */}
            <ZoneBand y={560} height={320} color={zoneColor.landside} label="LAND SIDE" />
            <ZoneBand y={250} height={310} color={zoneColor.airside_schengen} label="AIR SIDE — SCHENGEN" />
            <ZoneBand y={0} height={250} color={zoneColor.airside_non_schengen} label="PIER B — NON-SCHENGEN" opacity={0.08} />

            {/* маршрут під точками */}
            {route && route.path.length > 1 ? (
              <Path
                d={route.path.map((point, index) => `${index === 0 ? 'M' : 'L'} ${point.x} ${point.y}`).join(' ')}
                stroke={colors.accent}
                strokeWidth={9}
                strokeLinecap="round"
                strokeLinejoin="round"
                fill="none"
                opacity={0.9}
              />
            ) : null}

            {/* точки */}
            {visible.map((place) => {
              const selected = place.id === destination;
              const isCurrent = place.id === currentPlaceId;
              const color = selected ? colors.accent : isCurrent ? colors.info : zoneColor[place.zone];
              return (
                <G key={place.id}>
                  <Circle
                    cx={place.x}
                    cy={place.y}
                    r={selected ? 22 : isCurrent ? 20 : 16}
                    fill={`${color}33`}
                    stroke={color}
                    strokeWidth={selected ? 4 : 2.5}
                  />
                  <SvgText
                    x={place.x}
                    y={place.y + 5}
                    fontSize={selected ? 18 : 15}
                    fontWeight="700"
                    fill={color}
                    textAnchor="middle"
                  >
                    {shortLabel(place)}
                  </SvgText>
                </G>
              );
            })}

            {/* старт маршруту */}
            {route && route.path.length > 0 ? (
              <>
                <Circle
                  cx={route.path[route.path.length - 1].x}
                  cy={route.path[route.path.length - 1].y}
                  r={26}
                  fill="none"
                  stroke={colors.accent}
                  strokeWidth={3}
                  opacity={0.5}
                />
              </>
            ) : null}
          </Svg>
        )}
      </View>

      <View style={{ paddingHorizontal: space.lg }}>
        {/* --- Легенда --- */}
        <View style={styles.legendRow}>
          {(['landside', 'airside_schengen', 'airside_non_schengen'] as const).map((zone) => (
            <View key={zone} style={styles.legendItem}>
              <View style={[styles.legendDot, { backgroundColor: zoneColor[zone] }]} />
              <AppText variant="caption" color={colors.textMuted}>
                {zoneLabel[zone]}
              </AppText>
            </View>
          ))}
        </View>

        {/* --- Маршрут --- */}
        {destinationPlace ? (
          <Card style={{ marginTop: space.md }}>
            <View style={styles.routeHead}>
              <View style={{ flex: 1 }}>
                <AppText variant="caption" color={colors.textMuted}>
                  Маршрут до
                </AppText>
                <AppText variant="subtitle">{destinationPlace.name}</AppText>
              </View>
              <Pressable
                onPress={() => {
                  setDestination(null);
                  setRoute(null);
                  setRouteError(null);
                }}
                hitSlop={8}
              >
                <Ionicons name="close-circle" size={24} color={colors.textFaint} />
              </Pressable>
            </View>

            <View style={{ flexDirection: 'row', gap: space.sm, marginTop: space.md }}>
              <Chip
                label="Без сходів"
                icon="accessibility-outline"
                selected={accessible}
                onPress={() => setAccessible((prev) => !prev)}
              />
              <Chip
                label="Я тут"
                icon="location-outline"
                selected={!!currentPlaceId}
                onPress={() =>
                  setCurrentPlace(currentPlaceId ? null : destinationPlace.id, destinationPlace.name)
                }
              />
            </View>

            {routeLoading ? (
              <Loading label="Будуємо маршрут…" />
            ) : routeError ? (
              <View style={{ marginTop: space.md }}>
                <ErrorNote message={routeError} />
              </View>
            ) : route ? (
              <>
                <View style={styles.routeStats}>
                  <Stat label="Відстань" value={`${Math.round(route.distance_m)} м`} />
                  <Stat label="Час" value={`${humanizeMinutes(Math.round(route.minutes))}`} />
                  <Stat
                    label="Кроків"
                    value={String(route.steps.length)}
                    color={colors.accent}
                  />
                </View>
                <View style={{ marginTop: space.md, gap: space.sm }}>
                  {route.steps.map((step, index) => (
                    <View key={`${index}-${step}`} style={styles.stepRow}>
                      <View style={styles.stepBadge}>
                        <AppText variant="caption" color={colors.bg} style={{ fontWeight: '800' }}>
                          {index + 1}
                        </AppText>
                      </View>
                      <AppText variant="caption" style={{ flex: 1 }}>
                        {step}
                      </AppText>
                    </View>
                  ))}
                </View>
                {accessible ? (
                  <View style={{ marginTop: space.md }}>
                    <Badge
                      label="Маршрут без сходів та ескалаторів"
                      color={colors.success}
                      background={colors.successGlow}
                      icon="accessibility"
                    />
                  </View>
                ) : null}
              </>
            ) : null}
          </Card>
        ) : (
          <Card style={{ marginTop: space.md }}>
            <SectionTitle title="Куди йдемо?" />
            <AppText variant="caption" color={colors.textMuted}>
              Торкніться точки на карті — побудуємо маршрут від вашого місця.
            </AppText>
          </Card>
        )}

        {/* --- Фільтри --- */}
        <View style={{ marginTop: space.lg }}>
          <SectionTitle title="Що показати" />
          <View style={styles.chipWrap}>
            {ALL_CATEGORIES.map((category) => (
              <Chip
                key={category}
                label={categoryLabel[category] ?? category}
                icon={categoryIcon[category] as keyof typeof Ionicons.glyphMap}
                selected={activeCategories.includes(category)}
                onPress={() => toggleCategory(category)}
              />
            ))}
          </View>
        </View>

        {/* --- Список точок --- */}
        <View style={{ marginTop: space.lg }}>
          <SectionTitle title={`Точки (${visible.length})`} />
          <View style={{ gap: space.sm }}>
            {visible
              .slice()
              .sort((a, b) => a.name.localeCompare(b.name))
              .map((place) => (
                <Pressable
                  key={place.id}
                  onPress={() => {
                    setDestination(place.id);
                    setFloor(place.floor);
                  }}
                >
                  <Card
                    style={[
                      styles.poiCard,
                      destination === place.id && { borderColor: colors.accent },
                    ]}
                  >
                    <View
                      style={[
                        styles.poiIcon,
                        { backgroundColor: `${zoneColor[place.zone]}22` },
                      ]}
                    >
                      <Ionicons
                        name={
                          (categoryIcon[place.category] ??
                            'ellipse') as keyof typeof Ionicons.glyphMap
                        }
                        size={17}
                        color={zoneColor[place.zone]}
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <AppText variant="bodyStrong" numberOfLines={1}>
                        {place.name}
                      </AppText>
                      <AppText variant="caption" color={colors.textMuted} numberOfLines={1}>
                        {categoryLabel[place.category] ?? place.category} ·{' '}
                        {zoneLabel[place.zone]}
                        {place.hours ? ` · ${place.hours}` : ''}
                      </AppText>
                    </View>
                    {place.accessible ? (
                      <Ionicons name="accessibility" size={16} color={colors.success} />
                    ) : null}
                    <Ionicons name="chevron-forward" size={16} color={colors.textFaint} />
                  </Card>
                </Pressable>
              ))}
          </View>
        </View>
      </View>
    </ScrollView>
  );
}

// --- Підкомпоненти -----------------------------------------------------
function ZoneBand({
  y,
  height,
  color,
  label,
  opacity = 0.07,
}: {
  y: number;
  height: number;
  color: string;
  label: string;
  opacity?: number;
}) {
  return (
    <G>
      <Rect x={0} y={y} width={PLAN_W} height={height} fill={color} opacity={opacity} />
      <Line x1={0} y1={y} x2={PLAN_W} y2={y} stroke={color} strokeWidth={1.5} opacity={0.35} />
      <SvgText
        x={20}
        y={y + 26}
        fontSize={17}
        fontWeight="800"
        fill={color}
        opacity={0.45}
        letterSpacing={2}
      >
        {label}
      </SvgText>
    </G>
  );
}

function Stat({ label, value, color }: { label: string; value: string; color?: string }) {
  return (
    <View style={{ flex: 1 }}>
      <AppText variant="caption" color={colors.textFaint}>
        {label}
      </AppText>
      <AppText variant="bodyStrong" color={color ?? colors.text}>
        {value}
      </AppText>
    </View>
  );
}

/** Коротка підпис на карті: «A12» для гейтів, іконка-літера для інших. */
function shortLabel(place: Place): string {
  if (place.category === 'gate') {
    return place.name.replace('Gate', '').trim();
  }
  if (place.category === 'toilet') return 'WC';
  if (place.category === 'atm') return '₴';
  if (place.category === 'food') return 'F';
  if (place.category === 'cafe') return 'C';
  if (place.category === 'shop') return 'S';
  if (place.category === 'info') return 'i';
  if (place.category === 'pharmacy') return '+';
  return place.name.slice(0, 2).toUpperCase();
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  iconButton: {
    width: 38,
    height: 38,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  floorRow: {
    flexDirection: 'row',
    gap: space.sm,
    paddingHorizontal: space.lg,
    marginBottom: space.md,
  },
  mapWrap: {
    marginHorizontal: space.lg,
    borderRadius: radius.lg,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.bgElevated,
    minHeight: 180,
  },
  legendRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space.md,
    marginTop: space.md,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  legendDot: {
    width: 9,
    height: 9,
    borderRadius: 5,
  },
  routeHead: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: space.md,
  },
  routeStats: {
    flexDirection: 'row',
    gap: space.md,
    marginTop: space.md,
    paddingVertical: space.md,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: colors.border,
  },
  stepRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: space.sm,
  },
  stepBadge: {
    width: 19,
    height: 19,
    borderRadius: radius.pill,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space.sm,
  },
  poiCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.md,
    borderColor: colors.border,
  },
  poiIcon: {
    width: 36,
    height: 36,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
