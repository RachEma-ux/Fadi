import { describe, expect, it } from "vitest";
import { appliquerDeltaPlanche, differencePlanche, estDeltaPlanche, lireModelePlanche } from "./delta.js";
import { lireEnregistrementPlanche } from "./enregistrement-serveur.js";
import { ajouterRectangle, modeleVide, modifierAnnotations, type Modele } from "./geometrie-libre.js";
import { creerLocal } from "./locaux.js";
import { enregistrerParcoursVisite, estParcoursVisite } from "./parcours-visite.js";
import { v3 } from "./vecteur.js";

function local(m: Modele, x: number, numero: string) {
  const sol = ajouterRectangle(m, v3(x, 0, 0), v3(4, 0, 0), v3(0, 4, 0)).modele;
  const face = Object.keys(sol.racine.faces).find((id) => !m.racine.faces[id]);
  if (!face) throw new Error("Témoin sans face de sol");
  const l = creerLocal(sol, face, { numero, nom: numero, hauteur: 3 });
  if (!l.ok) throw new Error(JSON.stringify(l));
  return l;
}

function temoin() {
  const a = local(modeleVide(), 0, "A");
  const b = local(a.modele, 5, "B");
  return { modele: b.modele, locaux: [a.id, b.id] };
}

describe("A16b · annotation de parcours", () => {
  it("relit l'ancien document et une Planche enregistrée avec son parcours seul", () => {
    const { modele, locaux } = temoin();
    expect(lireModelePlanche(JSON.parse(JSON.stringify(modele)))).toEqual(modele);
    const visite = { nom: "Parcours témoin", locaux };
    const apres = enregistrerParcoursVisite(modele, visite);
    if (!apres) throw new Error("Parcours refusé");
    expect(differencePlanche(modele, apres)).toEqual({ annotations: { parcoursVisite: visite } });
    expect(apres.prochainId).toBe(modele.prochainId);
    expect(apres.annotations).toEqual({ ...modele.annotations, parcoursVisite: visite });
    expect(modele.annotations?.parcoursVisite).toBeUndefined();
    const lu = lireEnregistrementPlanche({ nom: "Témoin", modele: JSON.parse(JSON.stringify(apres)), versionBase: 1, operations: [] });
    expect(lu.ok && lu.enregistrement.modele.annotations?.parcoursVisite).toEqual(visite);
    expect(enregistrerParcoursVisite(apres, visite)).toBe(apres);
    locaux.reverse();
    expect(apres.annotations?.parcoursVisite?.locaux).not.toEqual(locaux);
  });

  it("conserve le parcours pendant une édition et garde la référence d'un local devenu indisponible", () => {
    const { modele, locaux } = temoin();
    const apres = enregistrerParcoursVisite(modele, { nom: "Parcours témoin", locaux });
    if (!apres) throw new Error("Parcours refusé");
    const edite = ajouterRectangle(apres, v3(15, 0, 0), v3(1, 0, 0), v3(0, 1, 0)).modele;
    expect(edite.annotations?.parcoursVisite).toEqual(apres.annotations?.parcoursVisite);
    const orphelin = modifierAnnotations(edite, (a) => { delete a.locaux[locaux[0]!]; }).modele;
    expect(lireModelePlanche(orphelin)?.annotations?.parcoursVisite).toEqual(apres.annotations?.parcoursVisite);
    expect(enregistrerParcoursVisite(orphelin, { nom: "Titre corrigé", locaux })).toBeNull();
  });

  it("transmet la création et le retrait avec le delta normal de Planche", () => {
    const { modele, locaux } = temoin();
    const apres = enregistrerParcoursVisite(modele, { nom: "Parcours témoin", locaux });
    if (!apres) throw new Error("Parcours refusé");
    const creation = differencePlanche(modele, apres);
    const retrait = differencePlanche(apres, modele);
    if (!creation || !retrait) throw new Error("Delta absent");
    expect(estDeltaPlanche(JSON.parse(JSON.stringify(creation)))).toBe(true);
    expect(estDeltaPlanche(JSON.parse(JSON.stringify(retrait)))).toBe(true);
    const ajout = appliquerDeltaPlanche(modele, creation);
    const suppression = appliquerDeltaPlanche(apres, retrait);
    expect(ajout.annotations?.parcoursVisite).toEqual(apres.annotations?.parcoursVisite);
    expect(suppression.annotations?.parcoursVisite).toBeUndefined();
    expect(differencePlanche(ajout, apres)).toBeNull();
    expect(differencePlanche(suppression, modele)).toBeNull();
  });

  it("refuse un parcours sans étapes, un nom vide et les données de caméra à la relecture", () => {
    const { modele, locaux } = temoin();
    const bon = { nom: "Parcours témoin", locaux };
    const mauvais = [
      { ...bon, locaux: [locaux[0]] },
      { ...bon, locaux: [locaux[0], null] },
      { ...bon, nom: " " },
      { ...bon, positions: [v3(0, 0, 0)] },
    ];
    for (const p of mauvais) {
      expect(estParcoursVisite(p)).toBe(false);
      expect(estDeltaPlanche({ annotations: { parcoursVisite: p } })).toBe(false);
      expect(lireModelePlanche({ ...modele, annotations: { ...modele.annotations, parcoursVisite: p } })).toBeNull();
    }
  });
});
