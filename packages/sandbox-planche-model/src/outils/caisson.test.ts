import { describe, expect, it } from "vitest";
import { modeleVide, modifierAnnotations } from "../geometrie-libre.js";
import { listeDebitPanneaux } from "../debit-panneaux.js";
import { MACHINE_CAISSON, type ParametresOutilCaisson } from "./caisson.js";
import { clic, partie, saisie, survol, touche } from "./essais-formes.js";

const parametresCaisson: ParametresOutilCaisson = {
  cotes: { largeur:1, hauteur:0.8, profondeur:0.6, epaisseur:0.019, fond:{ mode:"rapporte", epaisseur:0.01 },
    colonnes:{ mode:"egale", nombre:1 }, rangees:{ mode:"egale", nombre:2 } },
  matiere: { id:"p1", reference:"P1", version:2, source:"Fiche d'essai" },
};
function vueDePose() {
  const m = modifierAnnotations(modeleVide(), a => {
    a.materiaux.p1 = { id:"p1", nom:"Panneau d'essai", couleur:"#CCCCCC" };
  }).modele;
  const p = partie(MACHINE_CAISSON,m);
  const base = p.ctx;
  p.ctx = () => ({ ...base(), parametresCaisson });
  return p;
}
describe("machine Caisson", () => {
  it("aperçu et Mesures, puis un seul pas lors de la confirmation", () => {
    const p = vueDePose();
    p.jouer(survol(1,2),clic(1,2),saisie("1.2 m , 0.8 m , 0.6 m , 0.019 m"));
    expect(p.vue().apercu.lignes).toHaveLength(36);
    expect(p.operations).toEqual([]);
    p.jouer(touche("Entree"));
    expect(p.operations).toEqual(["Caisson"]);
    const id = Object.keys(p.modele.racine.occurrences)[0]!;
    const d = p.modele.definitions[p.modele.racine.occurrences[id]!.definition]!;
    expect(d.donnees?.bois?.cotes).toMatchObject({ largeur:1.2 });
    expect(listeDebitPanneaux(p.modele).reduce((n,l)=>n+l.nombre,0)).toBe(6);
  });
  it("annule ou refuse un caisson trop petit sans poser de pièces", () => {
    const p = vueDePose();
    p.jouer(clic(1,2),saisie("0.01 m , 0.8 m , 0.6 m , 0.019 m"),touche("Entree"));
    expect(p.operations).toHaveLength(0);
    expect(p.vue().erreur).toMatch(/non évalué/);
    p.jouer({ genre:"echap" });
    expect(p.vue().apercu.lignes).toHaveLength(0);
    expect(p.vue().erreur).toBeNull();
  });
});
