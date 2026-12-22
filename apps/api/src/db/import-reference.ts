/**
 * Point d'entrée de la chaîne d'import (`dist/geodata-reference.js`). GeoData ne dépend d'aucun autre module : le catalogue
 * du globe de Studio 05 (ASP-L16-1) est inscrit ici, puis la chaîne de GeoData démarre.
 */
import { chargementsAnnexes } from "../lib/geodata/chargements-annexes.js";
import { chargerCatalogueGlobe, ligneBilanCatalogueGlobe } from "../lib/studio05-catalogues.js";

chargementsAnnexes.push({
  nom: "Catalogue du globe",
  charger: async (ex, dossier) => ligneBilanCatalogueGlobe(await chargerCatalogueGlobe(ex, dossier)),
});

await import("./geodata-reference.js");
