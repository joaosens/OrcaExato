import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        obsidian: "#121214",
        graphite: "#18181b",
        elevated: "#1e1e22",
        steel: "#71717a",
        titanium: "#a1a1aa",
        silver: "#e4e4e7",
        ice: "#fafafa",
        factory: {
          canvas: "#f8fafc",
          panel: "#f4f4f5",
          surface: "#ffffff",
          border: "#e2e8f0",
          hairline: "#d4d4d8",
        },
        status: {
          okBg: "#ecfdf5",
          okText: "#065f46",
          okBorder: "#a7f3d0",
          warnBg: "#fffbeb",
          warnText: "#92400e",
          warnBorder: "#fde68a",
          errBg: "#fff1f2",
          errText: "#9f1239",
          errBorder: "#fecdd3",
          infoBg: "#f1f5f9",
          infoText: "#334155",
          infoBorder: "#cbd5e1",
        },
      },
      fontFamily: {
        display: ['"Space Grotesk"', "system-ui", "-apple-system", "sans-serif"],
        sans: ['"Inter"', "system-ui", "-apple-system", "BlinkMacSystemFont", "sans-serif"],
        mono: [
          '"JetBrains Mono"',
          '"Fira Code"',
          "ui-monospace",
          "SFMono-Regular",
          "Consolas",
          "monospace",
        ],
      },
      borderRadius: {
        none: "0px",
        sm: "2px",
        DEFAULT: "4px",
        md: "6px",
        lg: "6px",
      },
      backgroundImage: {
        "blueprint-grid":
          "linear-gradient(to right, rgba(161, 161, 170, 0.07) 1px, transparent 1px), linear-gradient(to bottom, rgba(161, 161, 170, 0.07) 1px, transparent 1px)",
        "blueprint-grid-light":
          "linear-gradient(to right, rgba(113, 113, 122, 0.06) 1px, transparent 1px), linear-gradient(to bottom, rgba(113, 113, 122, 0.06) 1px, transparent 1px)",
        "metallic-sheen":
          "linear-gradient(135deg, rgba(250,250,250,0.08) 0%, rgba(161,161,170,0.02) 50%, rgba(228,228,231,0.06) 100%)",
      },
      backgroundSize: {
        "blueprint-grid": "36px 36px",
        "blueprint-grid-light": "36px 36px",
      },
    },
  },
  plugins: [],
};

export default config;
