import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        cream: "#FAF7F2",
        sand: "#F1EBE2",
        clay: "#E4D9C8",
        ink: "#26221C",
        taupe: "#8A7F6F",
        moss: "#5F6F52",
        olive: "#7C8B6F",
        rust: "#B4552D",
        gold: "#C9A227",
      },
      fontFamily: {
        serif: ["Georgia", "'Times New Roman'", "serif"],
        sans: ["ui-sans-serif", "system-ui", "-apple-system", "'Segoe UI'", "Roboto", "sans-serif"],
      },
      boxShadow: {
        card: "0 1px 2px rgba(38,34,28,0.06), 0 8px 24px rgba(38,34,28,0.06)",
        lift: "0 2px 4px rgba(38,34,28,0.08), 0 16px 40px rgba(38,34,28,0.12)",
      },
    },
  },
  plugins: [],
};
export default config;
