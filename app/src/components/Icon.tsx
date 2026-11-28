import { SymbolView, type AndroidSymbol, type SFSymbol } from "expo-symbols";

import colors from "@/colors";

interface IconSymbol {
  ios: SFSymbol;
  android: AndroidSymbol;
}

export type IconName =
  | "plane" | "compass" | "map" | "chat" | "clock" | "pin" | "scan" | "file" | "arrowRight" | "check"
  | "back" | "send" | "warning" | "chevronRight" | "link" | "coffee" | "wheelchair" | "mail" | "copy"
  | "info" | "external" | "close";

const ICONS: Record<IconName, IconSymbol> = {
  plane: { ios: "airplane", android: "flight" },
  compass: { ios: "safari", android: "explore" },
  map: { ios: "map", android: "map" },
  chat: { ios: "bubble.left", android: "chat_bubble" },
  clock: { ios: "clock", android: "schedule" },
  pin: { ios: "mappin.and.ellipse", android: "location_on" },
  scan: { ios: "viewfinder", android: "document_scanner" },
  file: { ios: "doc", android: "description" },
  arrowRight: { ios: "arrow.right", android: "arrow_forward" },
  check: { ios: "checkmark", android: "check" },
  back: { ios: "chevron.left", android: "arrow_back" },
  send: { ios: "paperplane", android: "send" },
  warning: { ios: "exclamationmark.triangle", android: "warning" },
  chevronRight: { ios: "chevron.right", android: "chevron_right" },
  link: { ios: "link", android: "link" },
  coffee: { ios: "cup.and.saucer", android: "local_cafe" },
  wheelchair: { ios: "figure.roll", android: "accessible" },
  mail: { ios: "envelope", android: "mail" },
  copy: { ios: "doc.on.doc", android: "content_copy" },
  info: { ios: "exclamationmark.circle", android: "error" },
  external: { ios: "arrow.up.right", android: "north_east" },
  close: { ios: "xmark", android: "close" },
};

export type IconColor = keyof typeof colors | "white";

interface IconProps {
  name: IconName;
  color?: IconColor;
  size?: number;
}

export function Icon({ name, color = "ink", size = 22 }: IconProps) {
  const symbol = ICONS[name];
  const tint = color === "white" ? "white" : colors[color];
  return (
    <SymbolView
      name={{ ios: symbol.ios, android: symbol.android, web: symbol.android }}
      tintColor={tint}
      size={size}
    />
  );
}
