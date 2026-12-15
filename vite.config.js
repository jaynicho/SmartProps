import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  // GitHub Pages project site; Vercel can set VITE_BASE_PATH=/.
  base: process.env.VITE_BASE_PATH || (process.env.GITHUB_ACTIONS ? "/SmartProps/" : "/"),
});