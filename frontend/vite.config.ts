import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig, loadEnv } from "vite";
import { fileURLToPath, URL } from "node:url";

export default defineConfig(({ mode }) => ({
  plugins: [
    react(),
    tailwindcss(),
    {
      // open the connection to the API while the app's code is still arriving
      name: "preconnect-api",
      transformIndexHtml() {
        const url = process.env.VITE_API_URL ?? loadEnv(mode, process.cwd()).VITE_API_URL;
        return url ? [{ tag: "link", attrs: { rel: "preconnect", href: new URL(url).origin, crossorigin: "anonymous" }, injectTo: "head" as const }] : [];
      },
    },
  ],
  build: {
    rolldownOptions: {
      // libraries in their own files: they keep their names across deploys, so returning readers skip them
      output: {
        codeSplitting: {
          groups: [
            { name: "react", test: /node_modules[\\/](react|react-dom|scheduler|react-router)[\\/]/ },
            { name: "motion", test: /node_modules[\\/](motion|motion-dom|motion-utils|framer-motion)[\\/]/ },
          ],
        },
      },
    },
  },
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  server: { port: 3000 },
}));
