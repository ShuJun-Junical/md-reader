import { defineConfig } from "vite";

export default defineConfig({
  base: "./",
  publicDir: false,
  build: {
    emptyOutDir: true,
    target: "es2020",
    cssMinify: "esbuild",
    sourcemap: false
  }
});
