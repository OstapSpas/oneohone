import * as ImagePicker from "expo-image-picker";
import { useRef, useState } from "react";
import { ActivityIndicator, Pressable, TextInput, View, type TextInputInstance } from "react-native";

import { locate } from "@/api";
import colors from "@/colors";
import { Button } from "@/components/Button";
import { Icon } from "@/components/Icon";
import { useStore } from "@/store";

interface ChatInputProps {
  onSend: (text: string) => void;
  disabled?: boolean;
}

export function ChatInput({ onSend, disabled = false }: ChatInputProps) {
  const setLocationNode = useStore((state) => state.setLocationNode);
  const [text, setText] = useState("");
  const [focused, setFocused] = useState(false);
  const [locating, setLocating] = useState(false);
  const inputRef = useRef<TextInputInstance>(null);

  const hasText = text.trim().length > 0;

  function send() {
    const message = text.trim();
    if (!message || disabled) {
      return;
    }
    setText("");
    onSend(message);
  }

  function handleBlueButton() {
    if (hasText) {
      send();
      return;
    }
    inputRef.current?.focus();
  }

  async function takePhoto() {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) {
      return;
    }
    const result = await ImagePicker.launchCameraAsync({ mediaTypes: ["images"], quality: 0.6 });
    if (result.canceled) {
      return;
    }
    const photo = result.assets[0];
    setLocating(true);
    try {
      const location = await locate({
        uri: photo.uri,
        name: photo.fileName ?? "photo.jpg",
        type: photo.mimeType ?? "image/jpeg",
      });
      if (location.node_id) {
        setLocationNode(location.node_id);
      }
    } finally {
      setLocating(false);
    }
  }

  const inputBorder = focused ? "border-blue" : "border-line";

  return (
    <View className="flex-row items-center gap-2 px-3.5 pb-1 pt-2.5">
      <Pressable
        onPress={takePhoto}
        accessibilityLabel="Take a photo"
        className="h-12 w-12 items-center justify-center rounded-full border border-line bg-card active:bg-bg"
      >
        {locating ? <ActivityIndicator color={colors.ink} /> : <Icon name="camera" size={21} />}
      </Pressable>
      <TextInput
        ref={inputRef}
        value={text}
        onChangeText={setText}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        placeholder="Ask in any language…"
        placeholderTextColor={colors.muted}
        returnKeyType="send"
        onSubmitEditing={send}
        accessibilityLabel="Message"
        className={`h-12 flex-1 rounded-full border bg-card px-[18px] font-inter text-[15px] text-ink ${inputBorder}`}
      />
      <View className="pt-1">
        <Button
          variant="blue"
          width={48}
          height={48}
          radius={24}
          oneLayer
          disabled={disabled}
          onPress={handleBlueButton}
          accessibilityLabel={hasText ? "Send" : "Speak"}
        >
          <View className="flex-1 items-center justify-center">
            <Icon name={hasText ? "send" : "mic"} color="white" size={21} />
          </View>
        </Button>
      </View>
    </View>
  );
}
