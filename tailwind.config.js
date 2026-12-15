/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,jsx,ts,tsx}"],
  theme: {
    extend: {
      fontFamily: { sans: ["Inter", "ui-sans-serif", "system-ui"] },
      colors: { ink: "#080d18", panel: "#101827", line: "#243247", mint: "#50e3b2" }
    }
  },
  plugins: []
};