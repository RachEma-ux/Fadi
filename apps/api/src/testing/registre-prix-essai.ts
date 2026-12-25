/**
 * Registre d'essai des sources de prix : copie du registre livré dont seule l'échéance de revue est repoussée, pour que
 * les essais ne dépendent pas du jour où ils sont joués. Le registre livré garde sa date ; la fermeture à l'échéance a
 * son propre essai (`qualification.test.ts` et le scénario DB-3 « revue échue »). Jamais employé hors des essais.
 */
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { CHEMIN_REGISTRE_PRIX, lireRegistrePrix } from "../lib/geodata/prix/registre.js";

export const ECHEANCE_ESSAI = "2099-12-31";
const SOURCES = fileURLToPath(new URL("../../../../docs/geodata/sources/", import.meta.url));

/** Dossier temporaire : le registre d'essai et les fiches qu'il cite, copiées telles quelles. */
export function dossierPrixEssai(): string {
  const contenu = JSON.parse(readFileSync(join(SOURCES, CHEMIN_REGISTRE_PRIX), "utf8")) as Record<string, unknown>;
  const essai = { ...contenu, version: `${String(contenu["version"])}-essai`, revueAvant: ECHEANCE_ESSAI };
  const dossier = mkdtempSync(join(tmpdir(), "fadi-prix-essai-"));
  mkdirSync(dirname(join(dossier, CHEMIN_REGISTRE_PRIX)), { recursive: true });
  writeFileSync(join(dossier, CHEMIN_REGISTRE_PRIX), JSON.stringify(essai, null, 1));
  for (const { ficheGeodata: f } of lireRegistrePrix(essai).sources) if (f) copyFileSync(join(SOURCES, `${f}.json`), join(dossier, `${f}.json`));
  return dossier;
}
