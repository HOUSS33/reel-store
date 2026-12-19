import type { Config } from "tailwindcss";

export default {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}"],
  theme: {
    extend: {
      fontFamily: {
        display: ['"Space Grotesk"', "Inter", "ui-sans-serif", "system-ui", "sans-serif"],
        sans: ["Inter", "ui-sans-serif", "system-ui", "-apple-system", "Segoe UI", "Roboto", "Helvetica Neue", "Arial", "sans-serif"],
      },
      colors: {
        ink: { DEFAULT: "#111111", soft: "#37352f", muted: "#787774", faint: "#9b9a97" },
        line: "#e9e9e7",
        paper: "#fbfbfa",
      },
      borderRadius: { xl: "12px", "2xl": "16px" },
    },
  },
  plugins: [],
} satisfies Config;
