import type { Config } from "tailwindcss";
import { ACCENT, MUTED, ON_ACCENT, POOR_TEXT } from "./lib/colors";

const config: Config = {
  content: [
    "./app/**/*.{js,ts,jsx,tsx}",
    "./components/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        accent: ACCENT,
        "on-accent": ON_ACCENT,
        muted: MUTED,
        poor: POOR_TEXT,
      },
      // Same corners as /start and /auth (components/onboarding)
      borderRadius: {
        lg: "10px",
        xl: "14px",
        "2xl": "18px",
      },
      fontSize: {
        // Sources and fine print in the report
        note: ["13px", { lineHeight: "18px" }],
      },
    },
  },
  plugins: [],
};

export default config;
