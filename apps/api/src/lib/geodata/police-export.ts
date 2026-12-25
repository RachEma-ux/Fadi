/**
 * Police incorporée aux PDF de GeoData (GEO-108) : Liberation Sans (licence SIL OFL), le fichier déjà livré avec les
 * feuilles de la Planche. Lue une fois ; un fichier absent est une panne dite, jamais un PDF sans sa police.
 */
import { existsSync, readFileSync } from "node:fs";
import { lirePoliceTrueType, type PoliceTrueType } from "@parcours/geodata-model";
import { policesUrls } from "../../runtime-paths.js";

let police: PoliceTrueType | undefined;

export function policeExport(): PoliceTrueType {
  if (police) return police;
  const fichier = policesUrls("LiberationSans-Regular.ttf").find((u) => existsSync(u));
  const lue = fichier && lirePoliceTrueType(new Uint8Array(readFileSync(fichier)));
  if (!lue) throw new Error("Police des exports PDF introuvable (LiberationSans-Regular.ttf) : construisez l'API avec scripts/build.mjs.");
  police = lue;
  return lue;
}
