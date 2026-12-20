/** Point d'entrée local du témoin de qualification : lecture seule, sortie agrégée sans cotes ni identifiants. */
import { readFileSync } from "node:fs";
import { importerModeleNatifQualifie } from "../../packages/atelier-model/src/import/qualification-natif.js";
import type { JeuNatif } from "../../packages/atelier-model/src/import/natif.js";

const source = new URL("../../apps/api/src/data/examples/p118-native-model.json", import.meta.url);
try {
  const jeu = JSON.parse(readFileSync(source, "utf8")) as JeuNatif;
  const r = importerModeleNatifQualifie(jeu);
  if (r.etat === "refuse") {
    console.log(JSON.stringify({ resultat: "refuse", niveaux: r.niveaux }));
    process.exitCode = 1;
  } else {
    console.log(JSON.stringify({ resultat: "releve-technique", niveaux: r.niveaux, murs: r.murs, baies: r.baies }));
  }
} catch {
  console.error("Qualification interrompue : lecture ou import du corpus impossible. Aucun objet ni valeur source publié.");
  process.exitCode = 1;
}
