import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { OUTILS_PAR_ID } from "./outils";

describe("Noyau d’ascenseur · entrée Atelier sans raccourci", () => {
  const source = readFileSync(new URL("./AtelierNouveau.tsx", import.meta.url), "utf8");
  const entree = /f === "creer" && <EntreeOutilsNoyauAscenseur readOnly=\{readOnly\} onOuvrir=\{ouvrirNoyauDepuisOutils\} \/>/;

  it("est reliée à la famille Créer dans les Outils classiques et étendus", () => {
    const [classiques, etendus] = source.split('<div className="canevas-etendus"');
    expect(classiques).toMatch(/role="toolbar" aria-label="Outils"/);
    expect(classiques).toMatch(entree);
    expect(etendus).toMatch(entree);
    expect(source).toMatch(/<Inspecteur [^>]*demandeOutilsNoyau=\{demandeOutilsNoyau/);
  });

  it("ne réserve aucune touche, y compris dans les outils configurables", () => {
    expect(OUTILS_PAR_ID["noyau-ascenseur"]).toBeUndefined();
    expect(OUTILS_PAR_ID["noyau:ascenseur"]).toBeUndefined();
  });
});
