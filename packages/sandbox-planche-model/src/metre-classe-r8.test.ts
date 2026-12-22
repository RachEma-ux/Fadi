import { expect, it } from "vitest";
import { poserBaie } from "./baies.js";
import { poserDalle } from "./dalles.js";
import { appliquerDeltaPlanche, differencePlanche, empreintePlanche, lireModelePlanche } from "./delta.js";
import { poserEscalier } from "./escaliers.js";
import { poserGardeCorps } from "./garde-corps.js";
import { ajouterRectangle, deplacerVersContexte, effacerEntites, grouperVide, modeleVide, type Modele } from "./geometrie-libre.js";
import { poserMenuiserie } from "./menuiseries-generees.js";
import { ecrireClassementMetre, preparerReglesMetre } from "./metre-classe.js";
import { inventorierOccurrencesMetrees } from "./metres.js";
import { poserMurs } from "./murs.js";
import { ajouterNiveau, modifierSolFini } from "./niveaux.js";
import { poserObjetEscalierV2 } from "./objet-escalier-v2.js";
import { poserRampe } from "./rampes.js";
import { poserToiture } from "./toitures.js";
import { v3 } from "./vecteur.js";

function ok<T extends { ok: boolean }>(r: T): Extract<T, { ok: true }> {
  if (!r.ok) throw Error(JSON.stringify(r));
  return r as Extract<T, { ok: true }>;
}
function niveaux(hauteur: number) {
  const a = ok(ajouterNiveau(modeleVide(), { nom: "Rez", altitude: 0, hauteur }));
  const b = ok(ajouterNiveau(a.modele, { nom: "Étage", altitude: hauteur, hauteur: 3 }));
  const m = ok(modifierSolFini(ok(modifierSolFini(b.modele, a.id, 0)).modele, b.id, 0)).modele;
  return { m, depart: a.id, arrivee: b.id };
}
const origine = v3(0, 0, 0);
const contour = [origine, v3(4, 0, 0), v3(4, 3, 0), v3(0, 3, 0)];
const mur = () => ok(poserMurs(modeleVide(), [[origine, v3(5, 0, 0)]], { epaisseur: 0.3, hauteur: 2.7, reference: "axe" }));
// Objets issus des outils de pose. Les dimensions ne servent qu'aux essais.
const familles = [
  ["mur", "murs", "mur", () => mur().modele],
  ["dalle", "dalles", "dalle", () => ok(poserDalle(modeleVide(), contour, [], { epaisseur: 0.2, usage: "plancher", decalage: 0 }, null)).modele],
  ["toiture", "toitures", "toiture", () => ok(poserToiture(modeleVide(), contour, { type: "plate", pente: null, epaisseur: 0.3, decalage: 0 }, null)).modele],
  ["escalier droit", "escaliers", "escalier", () => {
    const { m, depart, arrivee } = niveaux(2.8);
    return ok(poserEscalier(m, v3(0.6, 3.6, 0), v3(0.6, 0, 0), { depart, arrivee, largeur: 1.2, contremarches: 15, paillasse: 0.18 })).modele;
  }],
  ["escalier V2", "escaliersV2", "escalier", () => {
    const { m, depart, arrivee } = niveaux(3.2);
    return ok(poserObjetEscalierV2(m, { hauteurM: 3.2, contremarches: 16, gironM: 0.3, largeurM: 1, epaisseurM: 0.1,
      materiau: "bois", contexte: "interieur", type: "courbe", rayonInterieurM: 1.5, sens: "gauche" },
    { xM: 10, yM: -4, angleRad: 0, depart, arrivee })).modele;
  }],
  ["garde-corps", "gardeCorps", "garde-corps", () => ok(poserGardeCorps(modeleVide(),
    { genre: "trace", points: [origine, v3(3, 0, 0)] }, { hauteur: 1, pas: 1.5, barreau: 0.02, vide: 0.11, mainCourante: 0.04 }, null)).modele],
  ["rampe", "rampes", "rampe", () => {
    const { m, depart, arrivee } = niveaux(0.6);
    return ok(poserRampe(m, [v3(0, 0.6, 0), v3(6, 0.6, 0), v3(6.8, 5, 0)],
      { depart, arrivee, largeur: 1.2, pente: 0.05, palier: 1.4, epaisseur: 0.2 })).modele;
  }],
  ["menuiserie générée", "menuiseriesGenerees", "menuiserie", () => {
    const w = mur();
    const id = w.ids[0]!;
    const b = ok(poserBaie(w.modele, id, { genre: "fenetre", distance: 1, largeur: 1, hauteur: 1.25, allege: 0.95,
      vantaux: 1, main: "gauche", cote: "gauche" }));
    return ok(poserMenuiserie(b.modele, id, b.id, { dormant: 0.07, profondeur: 0.07, ouvrant: 0.06, vitrage: 0.024,
      seuil: 0.02, pose: "tableau", decalage: 0.1, colonnes: 2, rangees: 3, petitBois: 0.03 })).modele;
  }],
] as const;

const tout = { portee: "tout" } as const;
function genreDe(m: Modele, id: string) {
  const objet = ok(inventorierOccurrencesMetrees(m, tout)).objets.find(o => o.chemin.at(-1) === id);
  expect(objet).toBeDefined();
  return objet!.genreMetier;
}
for (const [nom, table, genre, poser] of familles) {
  it.each([[false, false], [false, true], [true, false], [true, true]])(
    `R8 · ${nom} · déplacement=%s, ID recyclé=%s`, (deplace, recycle) => {
      const m = poser();
      const id = Object.values(m.annotations![table]!)[0]!.occurrence;
      const source = ecrireClassementMetre(m, {
        version: 1, categories: [{ id: "c", lot: "Essai", codeOuvrage: "A", libelle: nom, unite: "u" }],
        affectations: [{ chemin: [id], categorieId: "c" }],
        regles: [{ id: "r", categorieId: "c", critere: "genre", valeur: genre, active: true }],
      })!;
      const cible = grouperVide(source);
      const avant = deplace ? deplacerVersContexte(cible.modele, [id], cible.occurrence).modele : source;
      expect(genreDe(avant, id)).toBe(genre);
      const retire = effacerEntites(avant, [id], deplace ? { dans: cible.occurrence } : {}).modele;
      const g = grouperVide(retire);
      const plateau = ajouterRectangle(g.modele, origine, v3(1, 0, 0), v3(0, 1, 0), { dans: g.occurrence }).modele;
      const { [g.occurrence]: neuf, ...autres } = plateau.racine.occurrences;
      expect(neuf!.definition).not.toBe(m.racine.occurrences[id]!.definition);
      const fin = recycle ? { ...plateau, racine: { ...plateau.racine, occurrences: { ...autres, [id]: { ...neuf!, id } } } } : plateau;
      const relu = lireModelePlanche(JSON.parse(JSON.stringify(fin)))!;
      const rejoue = appliquerDeltaPlanche(avant, JSON.parse(JSON.stringify(differencePlanche(avant, fin))));
      for (const resultat of [fin, relu, rejoue]) {
        expect(empreintePlanche(resultat)).toBe(empreintePlanche(fin));
        expect(resultat.annotations!.classementMetre!.affectations).toMatchObject([{ chemin: [id], orpheline: true }]);
        expect(preparerReglesMetre(resultat, tout)).toMatchObject({ ok: true, propositions: [] });
        expect(genreDe(resultat, recycle ? id : g.occurrence)).toBeUndefined();
      }
    });
}
