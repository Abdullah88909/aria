/** @type {import('tailwindcss').Config} */
// Tailwind looks through these files for class names and only ships the CSS that is used.
// Theme trick: the colour palettes below point at CSS variables (set in app/globals.css).
// Dark mode uses Tailwind's normal values; light mode swaps them, so every class works in both themes.
module.exports = {
  darkMode: "class",
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}", "./lib/**/*.{ts,tsx}"],
  theme: {
    extend: {
      // Use the native interface face on each platform, including San Francisco on Apple devices.
      fontFamily: {
        sans: ["-apple-system", "BlinkMacSystemFont", "Segoe UI", "system-ui", "sans-serif"],
        mono: ["ui-monospace", "SFMono-Regular", "Menlo", "monospace"],
      },
      colors: {
        zinc: { 50: "rgb(var(--c-zinc-50) / <alpha-value>)", 100: "rgb(var(--c-zinc-100) / <alpha-value>)", 200: "rgb(var(--c-zinc-200) / <alpha-value>)", 300: "rgb(var(--c-zinc-300) / <alpha-value>)", 400: "rgb(var(--c-zinc-400) / <alpha-value>)", 500: "rgb(var(--c-zinc-500) / <alpha-value>)", 600: "rgb(var(--c-zinc-600) / <alpha-value>)", 700: "rgb(var(--c-zinc-700) / <alpha-value>)", 800: "rgb(var(--c-zinc-800) / <alpha-value>)", 900: "rgb(var(--c-zinc-900) / <alpha-value>)", 950: "rgb(var(--c-zinc-950) / <alpha-value>)" },
        indigo: { 50: "rgb(var(--c-indigo-50) / <alpha-value>)", 100: "rgb(var(--c-indigo-100) / <alpha-value>)", 200: "rgb(var(--c-indigo-200) / <alpha-value>)", 300: "rgb(var(--c-indigo-300) / <alpha-value>)", 400: "rgb(var(--c-indigo-400) / <alpha-value>)", 500: "rgb(var(--c-indigo-500) / <alpha-value>)", 600: "rgb(var(--c-indigo-600) / <alpha-value>)", 700: "rgb(var(--c-indigo-700) / <alpha-value>)", 800: "rgb(var(--c-indigo-800) / <alpha-value>)", 900: "rgb(var(--c-indigo-900) / <alpha-value>)", 950: "rgb(var(--c-indigo-950) / <alpha-value>)" },
        violet: { 50: "rgb(var(--c-violet-50) / <alpha-value>)", 100: "rgb(var(--c-violet-100) / <alpha-value>)", 200: "rgb(var(--c-violet-200) / <alpha-value>)", 300: "rgb(var(--c-violet-300) / <alpha-value>)", 400: "rgb(var(--c-violet-400) / <alpha-value>)", 500: "rgb(var(--c-violet-500) / <alpha-value>)", 600: "rgb(var(--c-violet-600) / <alpha-value>)", 700: "rgb(var(--c-violet-700) / <alpha-value>)", 800: "rgb(var(--c-violet-800) / <alpha-value>)", 900: "rgb(var(--c-violet-900) / <alpha-value>)", 950: "rgb(var(--c-violet-950) / <alpha-value>)" },
        emerald: { 50: "rgb(var(--c-emerald-50) / <alpha-value>)", 100: "rgb(var(--c-emerald-100) / <alpha-value>)", 200: "rgb(var(--c-emerald-200) / <alpha-value>)", 300: "rgb(var(--c-emerald-300) / <alpha-value>)", 400: "rgb(var(--c-emerald-400) / <alpha-value>)", 500: "rgb(var(--c-emerald-500) / <alpha-value>)", 600: "rgb(var(--c-emerald-600) / <alpha-value>)", 700: "rgb(var(--c-emerald-700) / <alpha-value>)", 800: "rgb(var(--c-emerald-800) / <alpha-value>)", 900: "rgb(var(--c-emerald-900) / <alpha-value>)", 950: "rgb(var(--c-emerald-950) / <alpha-value>)" },
        amber: { 50: "rgb(var(--c-amber-50) / <alpha-value>)", 100: "rgb(var(--c-amber-100) / <alpha-value>)", 200: "rgb(var(--c-amber-200) / <alpha-value>)", 300: "rgb(var(--c-amber-300) / <alpha-value>)", 400: "rgb(var(--c-amber-400) / <alpha-value>)", 500: "rgb(var(--c-amber-500) / <alpha-value>)", 600: "rgb(var(--c-amber-600) / <alpha-value>)", 700: "rgb(var(--c-amber-700) / <alpha-value>)", 800: "rgb(var(--c-amber-800) / <alpha-value>)", 900: "rgb(var(--c-amber-900) / <alpha-value>)", 950: "rgb(var(--c-amber-950) / <alpha-value>)" },
        red: { 50: "rgb(var(--c-red-50) / <alpha-value>)", 100: "rgb(var(--c-red-100) / <alpha-value>)", 200: "rgb(var(--c-red-200) / <alpha-value>)", 300: "rgb(var(--c-red-300) / <alpha-value>)", 400: "rgb(var(--c-red-400) / <alpha-value>)", 500: "rgb(var(--c-red-500) / <alpha-value>)", 600: "rgb(var(--c-red-600) / <alpha-value>)", 700: "rgb(var(--c-red-700) / <alpha-value>)", 800: "rgb(var(--c-red-800) / <alpha-value>)", 900: "rgb(var(--c-red-900) / <alpha-value>)", 950: "rgb(var(--c-red-950) / <alpha-value>)" },
      },
      // Motion: short (150-250 ms) and calm. Turned off for people who prefer reduced motion (globals.css).
      keyframes: {
        "fade-up": { from: { opacity: "0", transform: "translateY(6px)" }, to: { opacity: "1", transform: "none" } },
        "fade-in": { from: { opacity: "0" }, to: { opacity: "1" } },
        "scale-in": { from: { opacity: "0", transform: "scale(0.97)" }, to: { opacity: "1", transform: "none" } },
        shimmer: { from: { backgroundPosition: "200% 0" }, to: { backgroundPosition: "-200% 0" } },
        "bar-grow": { from: { width: "0%" }, to: { width: "var(--bar-w)" } },
      },
      animation: {
        "fade-up": "fade-up 200ms cubic-bezier(0.2, 0.7, 0.2, 1) both",
        "fade-in": "fade-in 160ms ease-out both",
        "scale-in": "scale-in 140ms cubic-bezier(0.2, 0.7, 0.2, 1) both",
        shimmer: "shimmer 1.6s linear infinite",
        "bar-grow": "bar-grow 600ms cubic-bezier(0.2, 0.8, 0.2, 1) both",
      },
    },
  },
  plugins: [],
};
