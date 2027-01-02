import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // Données lourdes de GeoData, hors du suivi Git : remises avec leur empreinte avant le premier essai (X-343).
    globalSetup: ["../../scripts/geodata/donnees-lourdes.mjs"],
    setupFiles: ["./vitest.setup.ts"],
    // Les fichiers de test partagent la même base (remise à zéro par TRUNCATE) : ils s'exécutent l'un après l'autre,
    // sans quoi une remise à zéro croise les écritures de l'autre fichier (verrous mortels, sessions effacées).
    fileParallelism: false,
    // Essais d'intégration : plusieurs importent l'exemple complet P.118 (des milliers d'objets) ; 5 s par défaut
    // laissait trop peu de marge sur un banc chargé. Les essais plus longs gardent leur délai propre.
    testTimeout: 20_000,
    // Les remises à zéro de la base (resetTestDatabase, TRUNCATE … CASCADE sur ~150 tables) tournent dans des beforeEach :
    // leur délai SQL est de 15 s (test-database.ts), mais le délai d'un crochet restait à 10 s par défaut. Un TRUNCATE
    // lent sur un banc chargé était donc coupé par vitest (« Hook timed out in 10000ms ») avant que le serveur ne rende
    // sa propre erreur (main c378e05, portees-etroites.test.ts). Même délai que les essais : 15 s SQL < 20 s crochet.
    hookTimeout: 20_000,
  },
});
