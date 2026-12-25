/** Le manifeste et le README annoncent les contrats que le code émet : un contrat changé dans le code seul fait échouer cet essai. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CONTRAT_COMMANDES, CONTRATS_ACCEPTES } from "./commandes/index.js";
import { modeleVide } from "./modele.js";
import { newStudioDocument } from "./studio/composition/document.js";
import { STUDIO_CONTRACT } from "./studio/noyau/limites.js";

const lire = (nom: string) => readFileSync(new URL(`../${nom}`, import.meta.url), "utf8");
const emis = [CONTRAT_COMMANDES, `modele-atelier/${modeleVide().version}`, STUDIO_CONTRACT, newStudioDocument("d").schemaVersion];

describe("contrats annoncés = contrats du code", () => {
  it("manifeste : chaque contrat émis, à sa version, et aucun autre", () => {
    const { contracts } = JSON.parse(lire("manifest.json")) as { contracts: Record<string, number> };
    expect(Object.entries(contracts).map(([nom, version]) => `${nom}/${version}`).sort()).toEqual([...emis].sort());
  });

  it("README : les contrats de l'Atelier à leur version", () => {
    const annonce = /Contrats : ([^(]+)\(voir/.exec(lire("README.md"))![1]!;
    expect(annonce.match(/[a-z-]+\/\d+/g)!.sort()).toEqual([`modele-atelier/${modeleVide().version}`, CONTRAT_COMMANDES].sort());
  });

  it("le contrat émis est le plus récent des contrats acceptés, qui se suivent depuis le premier", () => {
    expect(CONTRATS_ACCEPTES).toEqual(CONTRATS_ACCEPTES.map((_, i) => `atelier-commands/${i + 1}`));
    expect(CONTRATS_ACCEPTES.at(-1)).toBe(CONTRAT_COMMANDES);
  });
});
