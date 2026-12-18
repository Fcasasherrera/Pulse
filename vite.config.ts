import { defineConfig } from "vite";

// La app vive en site/; `npm run build` deja el resultado en dist/, que sirve `python3 pulse.py serve`.
// site/public/data.js lo genera pulse.py (datos de clientes: está en .gitignore).
export default defineConfig({
  root: "site",
  base: "./",
  build: { outDir: "../dist", emptyOutDir: true },
  server: { host: "127.0.0.1", port: 5173 },
});
