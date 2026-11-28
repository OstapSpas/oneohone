/** Tailwind theme mapped 1:1 from DESIGN.md §2 color tokens — do not introduce other colors. */
/** @type {import('tailwindcss').Config} */
module.exports = {
  // class-based dark mode: css-interop's web colorScheme.set() throws under
  // media mode; we ship a light-only design, so "class" is safe.
  darkMode: "class",
  content: ["./src/**/*.{js,jsx,ts,tsx}"],
  presets: [require("nativewind/preset")],
  theme: {
    extend: {
      colors: {
        paper: "#F1F0ED", // ground/paper — map ground, screen background
        roof: "#FFFFFF", // surface/roof — cards, sheets, walkable tops
        "wall-south": "#D2D0CA",
        "wall-east": "#DAD8D2",
        hairline: "#C7C5BF", // line/hairline — outlines, chip borders
        "ink-primary": "#23272B",
        "ink-secondary": "#6E7276",
        "ink-tertiary": "#9A9DA1", // zone labels, mono microcopy
        "accent-nav": "#1E56E8", // route, you, selection, primary buttons
        "accent-soft": "#E7EDFC", // blue tag/pill backgrounds
        divider: "#ECEAE6", // hairlines inside cards/sheets
        viewport: "#191C1F", // camera viewfinder background only
      },
      fontFamily: {
        "archivo-regular": ["Archivo_400Regular"],
        "archivo-medium": ["Archivo_500Medium"],
        "archivo-semibold": ["Archivo_600SemiBold"],
        "archivo-bold": ["Archivo_700Bold"],
        "mono-regular": ["FragmentMono_400Regular"],
      },
    },
  },
  plugins: [],
};
