import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Tests unitaires de la logique pure de l'interface (accrochages, outils, actions) : sans DOM ni plugins Vite.
// Les messages anglais de la Planche ne sont chargés par l'application qu'au démarrage d'une page en anglais ; les essais
// les lisent directement (double `messages-en-acces.essais.ts`).
export default defineConfig({
  resolve: {
    alias: [{ find: /^\.\/messages-en-acces$/, replacement: fileURLToPath(new URL("./src/modules/sandbox/messages-en-acces.essais.ts", import.meta.url)) }],
  },
  test: { environment: "node", include: ["src/**/*.test.{ts,tsx}"] },
});
