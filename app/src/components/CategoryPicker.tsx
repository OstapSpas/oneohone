import { useEffect, useRef, useState, type ComponentRef } from "react";
import { Platform, Pressable, ScrollView, Text, View } from "react-native";

import { CATEGORY_LOOKS, CategoryIcon } from "@/components/CategoryIcon";
import { Icon } from "@/components/Icon";
import { PressScale } from "@/components/PressScale";
import type { PlaceKind } from "@/places";
import type { CategoryChoice } from "@/placeSections";
import { useT } from "@/i18n/useT";

const ITEM_WIDTH = 58;
const GAP = 5;
const ITEM_STEP = ITEM_WIDTH + GAP;
const CUE_WIDTH = 12;

const PICKER_KINDS: PlaceKind[] = ["food", "coffee", "shop", "pharmacy", "wc", "assist", "lounge", "kids", "charge"];

const CHOICES: CategoryChoice[] = ["all", ...PICKER_KINDS];

function circleClass(choice: CategoryChoice, selected: boolean): string {
  const borderClass = selected ? "border-[3px] border-blue" : "border border-line";
  if (choice === "all") {
    const background = selected ? "bg-ink" : "bg-card";
    return `${borderClass} ${background}`;
  }
  return `${borderClass} ${CATEGORY_LOOKS[choice].bgClass}`;
}

function CircleIcon({ choice, selected }: { choice: CategoryChoice; selected: boolean }) {
  if (choice === "all") {
    return <Icon name="grid" color={selected ? "white" : "ink"} size={23} />;
  }
  return <CategoryIcon kind={choice} size={23} />;
}

interface CategoryButtonProps {
  choice: CategoryChoice;
  label: string;
  selected: boolean;
  onPress: () => void;
}

function CategoryButton({ choice, label, selected, onPress }: CategoryButtonProps) {
  const ringClass = selected ? "bg-blue-ring" : "";
  const labelClass = selected ? "font-inter-bold text-blue" : "font-inter-medium text-ink";
  return (
    <PressScale scale={0.93} onPress={onPress} selected={selected} accessibilityLabel={label} className="items-center gap-1.5" style={{ width: ITEM_WIDTH }}>
      <View className={`h-[58px] w-[58px] items-center justify-center rounded-full ${ringClass}`}>
        <View className={`h-[52px] w-[52px] items-center justify-center rounded-full ${circleClass(choice, selected)}`}>
          <CircleIcon choice={choice} selected={selected} />
        </View>
      </View>
      <Text className={`text-center text-[12px] ${labelClass}`} numberOfLines={2} style={choice === "assist" ? { letterSpacing: -0.75 } : undefined}>
        {label}
      </Text>
    </PressScale>
  );
}

interface CategoryPickerProps {
  selected: CategoryChoice;
  onSelect: (choice: CategoryChoice) => void;
}

export function CategoryPicker({ selected, onSelect }: CategoryPickerProps) {
  const t = useT();
  const scrollView = useRef<ComponentRef<typeof ScrollView>>(null);
  const [width, setWidth] = useState(0);
  const [offset, setOffset] = useState(0);
  const contentWidth = CHOICES.length * ITEM_STEP - GAP;
  const canScroll = width > 0 && contentWidth > width;
  const available = width - (canScroll ? CUE_WIDTH : 0);
  const visibleCount = Math.min(CHOICES.length, Math.max(1, Math.floor((available + GAP) / ITEM_STEP)));
  const viewportWidth = width > 0 ? visibleCount * ITEM_STEP - GAP : 0;
  const canScrollLeft = canScroll && offset > 1;
  const hasMore = canScroll && offset + viewportWidth < contentWidth - 1;

  useEffect(() => {
    if (Platform.OS !== "web") return;
    const element = scrollView.current?.getScrollableNode() as unknown as HTMLElement | undefined;
    if (!element) return;
    const node = element;

    // Leave vertical touch gestures and trackpad scrolling to the browser.
    const originalTouchAction = node.style.touchAction;
    node.style.touchAction = "pan-y pinch-zoom";
    const originalSnapType = node.style.scrollSnapType;
    node.style.scrollSnapType = "x mandatory";
    const items = Array.from(node.firstElementChild?.children ?? []) as HTMLElement[];
    for (const item of items) item.style.scrollSnapAlign = "start";
    let drag: { id: number; x: number; y: number; offset: number } | null = null;
    let moved = false;

    function start(event: PointerEvent) {
      if (!event.isPrimary || event.button !== 0) return;
      moved = false;
      if (node.scrollWidth <= node.clientWidth) return;
      drag = { id: event.pointerId, x: event.clientX, y: event.clientY, offset: node.scrollLeft };
    }

    function move(event: PointerEvent) {
      if (!drag || event.pointerId !== drag.id) return;
      const dx = event.clientX - drag.x;
      const dy = event.clientY - drag.y;
      if (!moved) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) < 6) return;
        if (Math.abs(dy) >= Math.abs(dx)) {
          drag = null;
          return;
        }
        node.style.scrollSnapType = "none";
        node.setPointerCapture(event.pointerId);
        moved = true;
      }
      node.scrollLeft = drag.offset - dx;
      event.preventDefault();
    }

    function end(event: PointerEvent) {
      if (event.pointerId !== drag?.id) return;
      drag = null;
      if (moved) {
        const target = Math.round(node.scrollLeft / ITEM_STEP) * ITEM_STEP;
        node.scrollLeft = target;
        node.style.scrollSnapType = "x mandatory";
      }
    }

    function guardClick(event: MouseEvent) {
      if (!moved || event.detail === 0) return;
      event.preventDefault();
      event.stopPropagation();
    }

    function preventNativeDrag(event: DragEvent) {
      event.preventDefault();
    }

    node.addEventListener("pointerdown", start);
    window.addEventListener("pointermove", move, { passive: false });
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
    node.addEventListener("click", guardClick, true);
    node.addEventListener("dragstart", preventNativeDrag);
    return () => {
      node.style.touchAction = originalTouchAction;
      node.style.scrollSnapType = originalSnapType;
      for (const item of items) item.style.scrollSnapAlign = "";
      node.removeEventListener("pointerdown", start);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
      node.removeEventListener("click", guardClick, true);
      node.removeEventListener("dragstart", preventNativeDrag);
    };
  }, []);

  function scrollByVisibleCategories(direction: -1 | 1) {
    const end = contentWidth - viewportWidth;
    const next = (Math.round(offset / ITEM_STEP) + direction * visibleCount) * ITEM_STEP;
    scrollView.current?.scrollTo({ x: Math.max(0, Math.min(end, next)), animated: true });
  }

  return (
    <View className="relative w-full min-w-0 flex-row items-start" onLayout={(event) => setWidth(event.nativeEvent.layout.width)}>
      {canScrollLeft ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("previousCategories")}
          className="absolute top-0 h-[58px] items-start justify-center"
          style={{ left: -CUE_WIDTH, width: CUE_WIDTH }}
          onPress={() => scrollByVisibleCategories(-1)}
        >
          <View style={{ transform: [{ scaleX: -1 }] }}>
            <Icon name="chevronRight" color="muted" size={11} />
          </View>
        </Pressable>
      ) : null}
      <ScrollView
        ref={scrollView}
        horizontal
        showsHorizontalScrollIndicator={false}
        className="min-w-0 grow-0 shrink-0"
        style={{ width: viewportWidth }}
        snapToInterval={ITEM_STEP}
        contentContainerStyle={{ gap: GAP }}
        onScroll={(event) => setOffset(event.nativeEvent.contentOffset.x)}
        scrollEventThrottle={32}
      >
        {CHOICES.map((choice) => (
          <CategoryButton
            key={choice}
            choice={choice}
            label={t(choice === "all" ? "categoryAll" : CATEGORY_LOOKS[choice].label)}
            selected={selected === choice}
            onPress={() => onSelect(choice)}
          />
        ))}
      </ScrollView>
      {canScroll ? (
        <View className="ml-auto h-[58px]" style={{ width: CUE_WIDTH }}>
          {hasMore ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("moreCategories")}
              className="flex-1 items-end justify-center"
              hitSlop={{ right: 8 }}
              onPress={() => scrollByVisibleCategories(1)}
            >
              <Icon name="chevronRight" color="muted" size={11} />
            </Pressable>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}
