import { describe, expect, it } from "vitest";
import { construireMaillageImporte, IDENTITE, modeleVide, poserObjetsImportes, type MatiereImportee, type Modele } from "./geometrie-libre.js";
import { v3 } from "./vecteur.js";

const contenu = construireMaillageImporte("Objet", [[v3(0, 0, 0), v3(1, 0, 0), v3(0, 1, 0)]]);
const poser = (m: Modele, matiere: MatiereImportee) => poserObjetsImportes(m, [{ contenu, genre: "groupe", poses: [IDENTITE], matiere: "a" }], { a: matiere });
const bois = (licence: string): MatiereImportee => ({ nom: "Bois", couleur: "#aa8866", texture: { empreinte: "a".repeat(64), largeur: 1, hauteur: 1, licence, largeurPx: 8, hauteurPx: 8, type: "image/png" } });
const matiereDe = (m: Modele, occurrence: string) => m.annotations!.materiaux[m.racine.occurrences[occurrence]!.materiau!]!;

describe("reprise d'une matière importée (X-398)", () => {
  it("même nom, même couleur, même image : la licence différente fait une autre matière, chacune garde la sienne", () => {
    const un = poser(modeleVide(), bois("CC0 1.0"));
    const deux = poser(un.modele, bois("CC BY 4.0"));
    expect([un.matieresCreees, deux.matieresCreees]).toEqual([1, 1]);
    expect(matiereDe(deux.modele, un.occurrences[0]!).texture?.licence).toBe("CC0 1.0");
    expect(matiereDe(deux.modele, deux.occurrences[0]!).texture?.licence).toBe("CC BY 4.0");
  });

  it("même licence aussi : la matière déjà présente est reprise", () => {
    const un = poser(modeleVide(), bois("CC0 1.0"));
    const deux = poser(un.modele, bois("CC0 1.0"));
    expect(deux.matieresCreees).toBe(0);
    expect(matiereDe(deux.modele, deux.occurrences[0]!)).toBe(matiereDe(un.modele, un.occurrences[0]!));
  });
});
