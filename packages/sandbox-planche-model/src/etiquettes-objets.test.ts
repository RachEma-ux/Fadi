/** F4-010 : étiquettes d'objets de la présentation, de la Planche au lecteur, y compris dans la copie montrée aux membres. */
import { describe, expect, it } from "vitest";
import { poserBaie, type SaisieBaie } from "./baies.js";
import { dansOuverture, objetsDeLaScene } from "./etiquettes-objets.js";
import { REGLAGES_DEFAUT } from "./annotations.js";
import { ajouterRectangle, modeleVide, modifierAnnotations, type Modele } from "./geometrie-libre.js";
import { lireSceneLecteur, objetDuPlan } from "./lecteur-presentation.js";
import { creerLocal } from "./locaux.js";
import { poserMurs } from "./murs.js";
import { ajouterNiveau } from "./niveaux.js";
import { accepterPlanDeVol, proposerPlanDeVol } from "./plan-de-vol.js";
import { presentationSansPosition } from "./presentation-sans-position.js";
import { ambiancePubliee } from "./publication-presentation.js";
import { decomposerGlb, glbDeScene, preparerScenePresentation } from "./scene-presentation.js";
import { v3 } from "./vecteur.js";

const ok = <T extends { ok: boolean }>(r: T): Extract<T, { ok: true }> => {
  if (!r.ok) throw new Error(JSON.stringify(r));
  return r as Extract<T, { ok: true }>;
};
const baie = (genre: SaisieBaie["genre"], distance: number, largeur: number, hauteur: number, allege = 0): SaisieBaie => ({ genre, distance, largeur, hauteur, allege, vantaux: 1, main: "gauche", cote: "gauche" });

/** Entrée (0 à 3 m) et Séjour (3 à 12 m) derrière un mur au sud : une porte dans l'entrée, une baie dans le séjour. */
function maison(nord?: number): Modele {
  let m = ok(ajouterNiveau(modeleVide(), { nom: "RDC", altitude: 0, hauteur: 3 })).modele;
  for (const [numero, nom, x, l] of [["0.01", "Entrée", 0, 3], ["0.02", "Séjour", 3, 9]] as const) {
    const r = ajouterRectangle(m, v3(x, 0, 0), v3(l, 0, 0), v3(0, 5, 0)).modele;
    m = ok(creerLocal(r, Object.keys(r.racine.faces).find((f) => !m.racine.faces[f])!, { numero, nom })).modele;
  }
  const w = ok(poserMurs(m, [[v3(0, 0, 0), v3(12, 0, 0)]], { epaisseur: 0.2, hauteur: 2.8, reference: "axe" }));
  m = ok(poserBaie(w.modele, w.ids[0]!, baie("porte", 1, 0.9, 2.1))).modele;
  m = ok(poserBaie(m, w.ids[0]!, baie("fenetre", 4, 7.2, 2.43))).modele;
  if (nord !== undefined) m = modifierAnnotations(m, (a) => void (a.reglages = { ...REGLAGES_DEFAUT, ...a.reglages, emplacement: { latitude: 0, longitude: 0, nord } })).modele;
  return accepterPlanDeVol(m, proposerPlanDeVol(m).plan);
}
const lire = (m: Modele) => lireSceneLecteur(preparerScenePresentation(m, { nom: "Maison" }).complete.json)!;

describe("étiquettes d'objets de la présentation", () => {
  it("porte d'entrée dehors, baie dans son local avec ses dimensions", () => {
    const m = maison();
    const sejour = Object.values(m.annotations!.locaux!).find((l) => l.nom === "Séjour")!;
    const [entree, fenetre, ...reste] = objetsDeLaScene(m);
    expect(reste).toEqual([]);
    expect(entree!.objet).toMatchObject({ nature: "entree", genre: "porte", niveau: null, facade: null });
    expect([entree!.point.x, entree!.point.y, entree!.point.z]).toEqual([1.45, 0, 1.05].map((x) => expect.closeTo(x, 9)));
    expect(fenetre!.objet).toMatchObject({ nature: "baie", genre: "fenetre", largeur: 7.2, hauteur: 2.43, local: sejour.id });
    expect(fenetre!.point.x).toBeCloseTo(7.6, 9);
    expect(fenetre!.point.y).toBeCloseTo(0, 9);
    expect(fenetre!.point.z).toBeCloseTo(1.215, 9);
    // La menuiserie de l'ouverture ne la cache pas ; le mur autour, si.
    expect([v3(3.5, 0.05, 1), v3(3.7, 0, 0), v3(0, 0, 1.3), v3(0, 1, 0)].map((q) => dansOuverture(fenetre!.objet, q))).toEqual([true, false, false, false]);
  });

  it("façade nommée d'après le nord déclaré seulement", () => {
    const facade = (nord?: number) => objetsDeLaScene(maison(nord))[0]!.objet.facade;
    expect([facade(), facade(0), facade(90), facade(180), facade(270)]).toEqual([null, "sud", "est", "nord", "ouest"]);
  });

  it("montrées au bon plan : entrée à l'arrivée et à l'approche, baie dans son local", () => {
    const s = lire(maison());
    const plans = (nature: "entree" | "baie") => s.plans.filter((p) => objetDuPlan(p, s.objets.find((o) => o.nature === nature)!)).map((p) => p.nom ?? p.nature);
    expect(plans("entree")).toEqual(["arrivee", "entree"]);
    expect(plans("baie")).toEqual(["Séjour"]);
    expect(objetDuPlan(undefined, s.objets[0]!)).toBe(false);
  });

  it("gardées dans la copie sans position ; une coordonnée saisie comme nom de niveau y est refusée", () => {
    const m = maison(0);
    const scenes = preparerScenePresentation(m, { nom: "Maison" });
    const p = { nom: "Maison", scenes: { complete: glbDeScene(scenes.complete), allegee: glbDeScene(scenes.allegee) }, ambiance: ambiancePubliee(undefined), sons: {} };
    const r = presentationSansPosition(p);
    if (!r.ok) throw new Error(r.motif);
    expect(lireSceneLecteur(decomposerGlb(r.scenes.complete).json)!.objets).toEqual(lire(m).objets);
    const j = structuredClone(scenes.complete.json) as { nodes: { extras?: { fadi?: { objet?: { niveau: string } } } }[] };
    j.nodes.find((n) => n.extras?.fadi?.objet)!.extras!.fadi!.objet!.niveau = "46.519630, 6.632270";
    expect(presentationSansPosition({ ...p, scenes: { ...p.scenes, complete: glbDeScene({ json: j, bin: scenes.complete.bin }) } })).toMatchObject({ ok: false, motif: "texte-coordonnees" });
  });
});
