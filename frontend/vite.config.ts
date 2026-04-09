import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: {
    target: "esnext",
    minify: "esbuild",
    rollupOptions: {
      output: {
        manualChunks: {
          three: ["three"],
          react: ["react", "react-dom"],
        },
      },
    },
  },
  server: {
    proxy: {
      "/ws":                { target: "ws://127.0.0.1:8000",  ws: true },
      "/ble-scan":          { target: "http://127.0.0.1:8000" },
      "/ble-connect":       { target: "http://127.0.0.1:8000" },
      "/ble-disconnect":    { target: "http://127.0.0.1:8000" },
      "/serial-scan":       { target: "http://127.0.0.1:8000" },
      "/serial-connect":    { target: "http://127.0.0.1:8000" },
      "/serial-disconnect": { target: "http://127.0.0.1:8000" },
      "/save-csv":          { target: "http://127.0.0.1:8000" },
      "/save-brain-frames": { target: "http://127.0.0.1:8000" },
      "/channels":          { target: "http://127.0.0.1:8000" },
      "/brain.glb":         { target: "http://127.0.0.1:8000" },
    },
  },
});
