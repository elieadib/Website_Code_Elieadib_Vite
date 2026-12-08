import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "path";

const apiTarget = `http://127.0.0.1:${process.env.PORT || "3003"}`;

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      "@/components": path.resolve(__dirname, "src/components"),
      "@/lib": path.resolve(__dirname, "lib"),
      "@": path.resolve(__dirname, "src"),
    },
  },
  server: {
    port: 5173,
    strictPort: false,
    proxy: {
      "/api": { target: apiTarget, changeOrigin: true },
      "/assets": { target: apiTarget, changeOrigin: true },
      "/Photo_Thumbs": { target: apiTarget, changeOrigin: true },
      "/Video_Thumbs": { target: apiTarget, changeOrigin: true },
      "/audio": { target: apiTarget, changeOrigin: true },
      "/Elie_Logo_Avatar": { target: apiTarget, changeOrigin: true },
    },
  },
  build: {
    outDir: "dist/client",
    assetsDir: "_app",
    emptyOutDir: true,
    sourcemap: false,
    rollupOptions: {
      output: {
        manualChunks: {
          "react-vendor": ["react", "react-dom", "react-router"],
          "lucide-vendor": ["lucide-react"],
        },
      },
    },
  },
});
