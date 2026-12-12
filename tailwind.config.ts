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
        canvas: "#0B0A16",
        midnight: "#121026",
        surface: "#16142C",
        "surface-elevated": "#1E1B3A",
      },
      fontFamily: {
        sans: ['"Google Sans"', "system-ui", "-apple-system", "sans-serif"],
      },
      boxShadow: {
        glow: "0 0 40px -10px rgba(99, 102, 241, 0.45)",
        "glow-violet": "0 0 38px -8px rgba(168, 85, 247, 0.45)",
        "glow-emerald": "0 0 32px -8px rgba(16, 185, 129, 0.4)",
        "glow-rose": "0 0 30px -8px rgba(244, 63, 94, 0.45)",
      },
      animation: {
        orbit: "orbit 14s linear infinite",
        "orbit-reverse": "orbit-reverse 20s linear infinite",
        "pulse-slow": "pulse 3.2s cubic-bezier(0.4, 0, 0.6, 1) infinite",
      },
      keyframes: {
        orbit: {
          "0%": { transform: "rotate(0deg)" },
          "100%": { transform: "rotate(360deg)" },
        },
        "orbit-reverse": {
          "0%": { transform: "rotate(360deg)" },
          "100%": { transform: "rotate(0deg)" },
        },
      },
    },
  },
  plugins: [],
};

export default config;
