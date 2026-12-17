import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        paper: { DEFAULT: "#F8F6F0", deep: "#F0ECE1", card: "#FDFCF8" },
        ink: { DEFAULT: "#20211F", soft: "#4A4A45", muted: "#85837A", faint: "#B9B5A9" },
        rule: "#E4DFD2",
        violet: { DEFAULT: "#7656E8", deep: "#5A3DCB", soft: "#EEE9FC", line: "#CFC3F7" },
        mistake: { DEFAULT: "#E0733A", deep: "#B9551F", soft: "#FCEADC" },
        valid: { DEFAULT: "#2E8F5E", deep: "#216B46", soft: "#E1F1E7" },
        caution: { DEFAULT: "#C8962A", soft: "#FAF0D7" },
      },
      fontFamily: {
        display: ["var(--font-display)", "Georgia", "serif"],
        sans: ["var(--font-sans)", "system-ui", "sans-serif"],
        hand: ["var(--font-hand)", "cursive"],
        mono: ["var(--font-mono)", "ui-monospace", "monospace"],
      },
      boxShadow: {
        print: "3px 3px 0 0 #20211F",
        "print-sm": "2px 2px 0 0 #20211F",
        slip: "0 1px 0 rgba(32,33,31,0.06), 0 8px 24px -12px rgba(32,33,31,0.18)",
      },
    },
  },
  plugins: [],
};
export default config;
