import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { CHEMIN_REGISTRE_PRIX, lireRegistrePrix } from "../lib/geodata/prix/registre.js";
import { dossierPrixEssai, ECHEANCE_ESSAI } from "./registre-prix-essai.js";

describe("registre d'essai des prix", () => {
  it("ne change que la version et l'échéance de revue du registre livré", () => {
    const lire = (dossier: string) => lireRegistrePrix(JSON.parse(readFileSync(join(dossier, CHEMIN_REGISTRE_PRIX), "utf8")));
    const livre = lire(fileURLToPath(new URL("../../../../docs/geodata/sources/", import.meta.url)));
    expect(lire(dossierPrixEssai())).toEqual({ ...livre, version: `${livre.version}-essai`, revueAvant: ECHEANCE_ESSAI });
  });
});
