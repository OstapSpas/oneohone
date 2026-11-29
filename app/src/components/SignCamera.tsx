import { CameraView, useCameraPermissions } from "expo-camera";
import * as ImagePicker from "expo-image-picker";
import { useRef, useState } from "react";
import { ActivityIndicator, Modal, Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import type { UploadFile } from "@/api";
import { Button } from "@/components/Button";
import { Icon } from "@/components/Icon";

const PHOTO_QUALITY = 0.6;

interface CameraContentProps {
  onPhoto: (photo: UploadFile) => void;
  onClose: () => void;
}

function CameraContent({ onPhoto, onClose }: CameraContentProps) {
  const insets = useSafeAreaInsets();
  const [permission, requestPermission] = useCameraPermissions();
  const cameraRef = useRef<CameraView>(null);
  const [taking, setTaking] = useState(false);

  async function takePhoto() {
    if (!cameraRef.current || taking) {
      return;
    }
    setTaking(true);
    try {
      const picture = await cameraRef.current.takePictureAsync({ quality: PHOTO_QUALITY });
      onPhoto({ uri: picture.uri, name: "sign.jpg", type: "image/jpeg" });
    } catch {
      setTaking(false);
    }
  }

  async function choosePhoto() {
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: PHOTO_QUALITY });
    if (result.canceled) {
      return;
    }
    const asset = result.assets[0];
    onPhoto({ uri: asset.uri, name: asset.fileName ?? "sign.jpg", type: asset.mimeType ?? "image/jpeg" });
  }

  if (!permission) {
    return <View className="flex-1 bg-ink" />;
  }

  if (!permission.granted) {
    return (
      <View className="flex-1 justify-center gap-4 bg-bg px-5">
        <Text className="font-inter-extrabold text-[26px] text-ink">Camera access</Text>
        <Text className="font-inter text-[15px] text-text2">
          BUD Buddy needs the camera to read a sign near you and show where you are.
        </Text>
        <Button variant="blue" title="Allow camera" width="full" onPress={requestPermission} />
        <Button variant="white" title="Choose a photo" width="full" onPress={choosePhoto} />
        <Pressable onPress={onClose} className="py-3">
          <Text className="text-center font-inter-semibold text-[15px] text-muted">Cancel</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View className="flex-1 bg-ink">
      <CameraView ref={cameraRef} style={{ flex: 1 }} facing="back" />

      <View className="absolute left-0 right-0 flex-row items-center justify-between px-5" style={{ top: insets.top + 12 }}>
        <Pressable
          onPress={onClose}
          accessibilityLabel="Close camera"
          className="h-11 w-11 items-center justify-center rounded-full bg-ink/60"
        >
          <Icon name="close" color="white" />
        </Pressable>
      </View>

      <View className="absolute left-0 right-0 items-center gap-4 px-5" style={{ bottom: insets.bottom + 28 }}>
        <View className="rounded-card bg-ink/70 px-5 py-3">
          <Text className="text-center font-inter text-[15px] text-white">Point at a gate number, shop name or direction sign</Text>
        </View>
        <Pressable
          onPress={takePhoto}
          disabled={taking}
          accessibilityLabel="Take photo"
          className="h-[76px] w-[76px] items-center justify-center rounded-full border-4 border-white"
        >
          {taking ? <ActivityIndicator color="white" /> : <View className="h-[58px] w-[58px] rounded-full bg-white" />}
        </Pressable>
        <Pressable onPress={choosePhoto} hitSlop={8}>
          <Text className="font-inter-semibold text-[14px] text-white">Choose a photo instead</Text>
        </Pressable>
      </View>
    </View>
  );
}

interface SignCameraProps {
  visible: boolean;
  onPhoto: (photo: UploadFile) => void;
  onClose: () => void;
}

export function SignCamera({ visible, onPhoto, onClose }: SignCameraProps) {
  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      {visible ? <CameraContent onPhoto={onPhoto} onClose={onClose} /> : null}
    </Modal>
  );
}
