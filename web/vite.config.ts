import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "node:path";

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      "@shared": path.resolve(__dirname, "../shared"),
      "@contracts": path.resolve(__dirname, "src/contracts.ts"),
    },
  },
  server: {
    port: 5173,
    strictPort: true, // App Check debug token + FastAPI CORS expect exactly :5173
    fs: { allow: [".."] }, // lets Vite serve ../shared
  },
});
