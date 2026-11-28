/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: "class",
  content: ["./src/**/*.{js,jsx,ts,tsx}"],
  presets: [require("nativewind/preset")],
  theme: {
    extend: {
      colors: {
        bg: "#FFFFFF",
        surface: "#F3F7FC",
        border: "#E2E8F0",
        ink: "#0F172A",
        muted: "#64748B",
        primary: "#2563EB",
        "primary-pressed": "#1D4ED8",
        "primary-soft": "#DBEAFE",
        success: "#16A34A",
        "success-text": "#15803D",
        "success-soft": "#DCFCE7",
        danger: "#DC2626",
        "danger-soft": "#FEE2E2",
        warning: "#D97706",
        "warning-soft": "#FEF3C7",
      },
      borderRadius: { card: "20px", btn: "16px" },
    },
  },
  plugins: [],
};