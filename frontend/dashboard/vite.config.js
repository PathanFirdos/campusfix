import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// In development the browser talks to this dev server (port 5173), and the server forwards every
// "/api/..." call to the gateway (port 3000), removing the "/api" part.
// Result: the browser never makes a cross-origin call, so the gateway needs no CORS setup.
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      "/api": {
        target: process.env.GATEWAY_URL || "http://localhost:3000",
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api/, ""),
      },
    },
  },
});
