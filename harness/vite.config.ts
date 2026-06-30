import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "node:path";

export default defineConfig({
  root: __dirname,
  plugins: [react()],
  resolve: {
    // The plugin source (../src) and the harness each have their own React in
    // node_modules. Force a single copy so react-i18next's hooks/context work.
    dedupe: ["react", "react-dom", "react-i18next", "i18next"],
    alias: [
      // Redirect the plugin's real api import to our mock, without touching
      // any plugin source. Matches both "./api" (from src/) and "../api"
      // (from src/components/), whatever the importer's depth.
      {
        find: /^\.\.?\/api$/,
        replacement: path.resolve(__dirname, "src/mock-api.ts"),
      },
      // @decky/ui's components only resolve their real CSS classes by
      // introspecting Steam's own webpack runtime, which doesn't exist
      // here. Swap in a behavior-equivalent shim with harness styling.
      {
        find: "@decky/ui",
        replacement: path.resolve(__dirname, "src/mock-decky-ui.tsx"),
      },
    ],
  },
  server: {
    port: 5173,
  },
});
