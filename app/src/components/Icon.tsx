import Svg, { Path } from "react-native-svg";

import colors from "@/colors";

export type IconName =
  | "plane" | "compass" | "map" | "chat" | "pin" | "scan" | "file" | "arrowRight" | "lock" | "check"
  | "close" | "shield" | "shieldAlert" | "gate" | "refresh" | "clock" | "warning" | "chevronRight"
  | "chevronDown" | "back" | "coffee" | "utensils" | "wheelchair" | "plus" | "luggage" | "briefcase"
  | "bed" | "bus" | "phone" | "info" | "mail" | "copy" | "camera" | "mic" | "edit" | "search"
  | "logout" | "send" | "planeDeparture" | "navigate" | "hotCoffee" | "grid" | "shopBag" | "sofa" | "kid" | "bolt"
  | "bakery" | "sliders" | "car" | "card" | "arrowUpRight" | "gear";

const ICONS: Record<IconName, string[]> = {
  plane: [
    "M17.8 19.2 16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2z",
  ],
  compass: ["M12 2a10 10 0 1 0 0 20a10 10 0 1 0 0-20z", "M16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88z"],
  map: ["M3 6 9 3 15 6 21 3 21 18 15 21 9 18 3 21z", "M9 3v15", "M15 6v15"],
  chat: [
    "M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z",
    "M12 7.5l.9 1.9 1.9.9-1.9.9-.9 1.9-.9-1.9-1.9-.9 1.9-.9z",
  ],
  pin: ["M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z", "M12 7a3 3 0 1 0 0 6a3 3 0 1 0 0-6z"],
  scan: [
    "M3 7V5a2 2 0 0 1 2-2h2M17 3h2a2 2 0 0 1 2 2v2M21 17v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2",
    "M7 12h10",
  ],
  file: ["M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z", "M14 2v6h6"],
  arrowRight: ["M5 12h14", "M12 5l7 7-7 7"],
  lock: ["M5 11h14a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2z", "M7 11V7a5 5 0 0 1 10 0v4"],
  check: ["M20 6 9 17l-5-5"],
  close: ["M18 6 6 18", "M6 6l12 12"],
  shield: ["M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"],
  shieldAlert: ["M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z", "M12 8v4", "M12 16h.01"],
  gate: ["M3 21h18M5 21V4a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v17", "M15 11a1 1 0 1 0 0 2a1 1 0 1 0 0-2z"],
  refresh: ["M23 4v6h-6", "M20.49 15a9 9 0 1 1-2.12-9.36L23 10"],
  clock: ["M12 2a10 10 0 1 0 0 20a10 10 0 1 0 0-20z", "M12 6v6l4 2"],
  warning: [
    "M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z",
    "M12 9v4",
    "M12 17h.01",
  ],
  chevronRight: ["M9 18l6-6-6-6"],
  chevronDown: ["M6 9l6 6 6-6"],
  back: ["M15 18l-6-6 6-6"],
  coffee: ["M18 8h1a4 4 0 0 1 0 8h-1", "M2 8h16v9a4 4 0 0 1-4 4H6a4 4 0 0 1-4-4V8z"],
  hotCoffee: ["M18 8h1a4 4 0 0 1 0 8h-1", "M2 8h16v9a4 4 0 0 1-4 4H6a4 4 0 0 1-4-4V8z", "M6 1v3M10 1v3M14 1v3"],
  utensils: [
    "M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2",
    "M7 2v20",
    "M21 15V2a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3zm0 0v7",
  ],
  wheelchair: [
    "M16 3a1 1 0 1 0 0 2a1 1 0 1 0 0-2z",
    "m18 19 1-7-6 1",
    "m5 8 3-3 5.5 3-2.36 3.5",
    "M4.24 14.5a5 5 0 0 0 6.88 6",
    "M13.76 17.5a5 5 0 0 0-6.88-6",
  ],
  plus: ["M12 5v14M5 12h14"],
  luggage: ["M7 7h10a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2z", "M9 7V4h6v3"],
  briefcase: [
    "M5 7h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2z",
    "M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2",
  ],
  bed: ["M3 18v-6a3 3 0 0 1 3-3h12a3 3 0 0 1 3 3v6", "M3 18h18", "M7 9V6h4v3"],
  bus: [
    "M5 7h14a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2z",
    "M7 15a2 2 0 1 0 0 4a2 2 0 1 0 0-4z",
    "M17 15a2 2 0 1 0 0 4a2 2 0 1 0 0-4z",
  ],
  phone: [
    "M22 16.92v3a2 2 0 0 1-2.18 2 19.8 19.8 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.12 4.18 2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.91.34 1.85.57 2.81.7A2 2 0 0 1 22 16.92z",
  ],
  info: ["M12 2a10 10 0 1 0 0 20a10 10 0 1 0 0-20z", "M12 8v4", "M12 16h.01"],
  mail: ["M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z", "M22 6l-10 7L2 6"],
  copy: [
    "M11 9h9a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-9a2 2 0 0 1-2-2v-9a2 2 0 0 1 2-2z",
    "M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1",
  ],
  camera: [
    "M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z",
    "M12 9a4 4 0 1 0 0 8a4 4 0 1 0 0-8z",
  ],
  mic: ["M12 2a3 3 0 0 1 3 3v6a3 3 0 0 1-6 0V5a3 3 0 0 1 3-3z", "M19 10v1a7 7 0 0 1-14 0v-1", "M12 18v4"],
  edit: ["M12 20h9", "M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"],
  search: ["M11 4a7 7 0 1 0 0 14a7 7 0 1 0 0-14z", "M21 21l-4.35-4.35"],
  logout: ["M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4", "M16 17l5-5-5-5", "M21 12H9"],
  send: ["M22 2 11 13", "M22 2l-7 20-4-9-9-4z"],
  planeDeparture: [
    "M2 22h20",
    "M6.36 17.4 4 17l-2-4 1.1-.55a2 2 0 0 1 1.8 0l.17.1a2 2 0 0 0 1.8 0L8 12 5 6l.9-.45a2 2 0 0 1 2.09.2l4.02 3a2 2 0 0 0 2.1.2l4.19-2.06a2.41 2.41 0 0 1 1.73-.17L21 7a1.4 1.4 0 0 1 .87 1.99l-.38.76c-.23.46-.6.84-1.07 1.08L7.58 17.2a2 2 0 0 1-1.22.18Z",
  ],
  navigate: ["M3 11 22 2 13 21 11 13z"],
  car: ["M5 17h14v-5l-2-5H7l-2 5z", "M8 15a2 2 0 1 0 0 4a2 2 0 1 0 0-4z", "M16 15a2 2 0 1 0 0 4a2 2 0 1 0 0-4z", "M5 12h14"],
  card: ["M4 5h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z", "M2 10h20"],
  arrowUpRight: ["M7 17 17 7", "M8 7h9v9"],
  gear: [
    "M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z",
    "M12 9a3 3 0 1 0 0 6a3 3 0 1 0 0-6z",
  ],
  grid: [
    "M5 3h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z",
    "M16 3h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2h-3a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z",
    "M5 14h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2z",
    "M16 14h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2h-3a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2z",
  ],
  shopBag: ["M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z", "M3 6h18", "M16 10a4 4 0 0 1-8 0"],
  sofa: [
    "M20 9V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v3",
    "M2 11v5a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-5a2 2 0 0 0-4 0v2H6v-2a2 2 0 0 0-4 0z",
    "M4 18v2M20 18v2",
  ],
  kid: ["M12 3a2 2 0 1 0 0 4a2 2 0 1 0 0-4z", "M9 22v-7l-2-1 2-6h6l2 6-2 1v7"],
  bolt: ["M13 2 3 14h9l-1 8 10-12h-9l1-8z"],
  bakery: ["M4 15a8 8 0 0 1 16 0v3a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z", "M9 11v4M12 10v5M15 11v4"],
  sliders: ["M4 7h16", "M4 17h16"],
};

const FILLED_PARTS: Partial<Record<IconName, string[]>> = {
  sliders: ["M9 4.5a2.5 2.5 0 1 0 0 5a2.5 2.5 0 1 0 0-5z", "M15 14.5a2.5 2.5 0 1 0 0 5a2.5 2.5 0 1 0 0-5z"],
};

export type IconColor = keyof typeof colors;

interface IconProps {
  name: IconName;
  color?: IconColor;
  size?: number;
  strokeWidth?: number;
  filled?: boolean;
}

export function Icon({ name, color = "ink", size = 22, strokeWidth = 2, filled = false }: IconProps) {
  const tint = colors[color];
  const paths = ICONS[name];
  const filledParts = FILLED_PARTS[name] ?? [];
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={filled ? tint : "none"}
      stroke={tint}
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {paths.map((path) => (
        <Path key={path} d={path} />
      ))}
      {filledParts.map((path) => (
        <Path key={path} d={path} fill={tint} />
      ))}
    </Svg>
  );
}
