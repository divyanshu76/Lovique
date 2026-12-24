import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: {
          950: "#0A0806",
          900: "#0F0C09",
          850: "#141009",
          800: "#1A1510",
          700: "#241D15",
          600: "#332A20",
          500: "#4A3E30",
        },
        gold: {
          50: "#FBF4E6",
          100: "#F3E6D0",
          200: "#E6D2AE",
          300: "#D8BC8A",
          400: "#C9A368",
          500: "#BE9557",
          600: "#A87D43",
          700: "#8A6436",
        },
        ivory: "#F4EADA",
      },
      fontFamily: {
        display: ["var(--font-brand)"],
        body: ["var(--font-body)"],
        caption: ["var(--font-caption)"],
      },
      borderRadius: {
        pill: "999px",
      },
    },
  },
  plugins: [],
};

export default config;
