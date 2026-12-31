/**
 * Emplacement des fichiers lus à l'exécution (données du Parcours, schéma
 * SQL). Ce module vit à la racine de `src/` à dessein : `import.meta.url`
 * vaut `src/runtime-paths.ts` en développement (tsx, vitest) et
 * `dist/server.js` une fois le bundle construit (scripts/build.mjs copie
 * `src/data` → `dist/data`). Dans les deux cas, `./data/…` est juste à côté.
 */
export function dataFileUrl(relativeName: string): URL {
  return new URL(`./data/${relativeName}`, import.meta.url);
}

/** Table des familles du catalogue thématique : copiée à côté du bundle, sinon lue dans `docs/` (tsx, vitest). */
export function tableCatalogueUrls(): readonly URL[] {
  return [new URL("./geodata-catalogue/GDE-L09-0-SOURCES.tsv", import.meta.url),
    new URL("../../../docs/workstreams/moteur-3d/GDE-L09-0-SOURCES.tsv", import.meta.url)];
}

/**
 * Extensions du dépôt de Fadi (28 novembre 2026) : `dist/extensions-depot/` une fois le bundle construit
 * (scripts/build.mjs y copie les paquets `apps/web/extensions/<id>/<id>.fadi-addon.json`), sinon les sources
 * `apps/web/extensions/` (tsx, vitest). Le premier dossier présent est lu (`lib/extensions-depot.ts`).
 */
export function extensionsDepotUrls(): readonly URL[] {
  return [new URL("./extensions-depot/", import.meta.url), new URL("../../web/extensions/", import.meta.url)];
}

/** Police incorporée aux PDF produits par le serveur : `dist/polices/` (scripts/build.mjs), sinon la source de l'interface. */
export function policesUrls(fichier: string): readonly URL[] {
  return [new URL(`./polices/${fichier}`, import.meta.url), new URL(`../../web/public/polices/${fichier}`, import.meta.url)];
}
