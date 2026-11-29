import { BlurView } from "expo-blur";
import type { ReactNode } from "react";
import { Modal, Pressable, StyleSheet, View } from "react-native";
import { useT } from "@/i18n/useT";

interface OverlayProps {
  visible: boolean;
  onClose: () => void;
  children: ReactNode;
  blur?: boolean;
}

export function Overlay({ visible, onClose, children, blur = false }: OverlayProps) {
  const t = useT();
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <View className="flex-1">
        {blur ? <BlurView intensity={25} tint="light" style={StyleSheet.absoluteFill} /> : null}
        <Pressable className="absolute inset-0 bg-ink/45" onPress={onClose} accessibilityLabel={t("close")} />
        {children}
      </View>
    </Modal>
  );
}
