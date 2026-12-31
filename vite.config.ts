import { resolve } from "node:path";
import { defineConfig } from "vite-plus";

const root = import.meta.dirname;

export default defineConfig({
  base: "./",
  build: {
    outDir: "dist",
    emptyOutDir: true,
    rolldownOptions: {
      input: {
        app: resolve(root, "index.html"),
        overlay: resolve(root, "overlay.html"),
      },
    },
  },
  lint: {
    ignorePatterns: ["**/*.js", "dist/**"],
    options: {
      typeAware: true,
      typeCheck: true,
    },
  },
  test: {
    include: ["**/*.test.ts"],
  },
});
