import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "node:path";

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: { "@": path.resolve(__dirname, "src") },
  },
  // 只做构建，不走 HMR 开发服务器，避免整页死循环刷新
  build: {
    outDir: "dist",
    emptyOutDir: true,
    sourcemap: false,
  },
});
