/**
 * Cas 4, lot C2, volet P, étape 6 : proposition de présentation par l'assistant (point 62). Chiffres lus dans la
 * Planche, nombres des textes tirés du modèle, contrôle d'une proposition, bilan, accord en un pas.
 */
import { describe, expect, it } from "vitest";
import { poserBaie, type SaisieBaie } from "./baies.js";
import { type Modele, ajouterRectangle, modeleVide } from "./geometrie-libre.js";
import { creerLocal } from "./locaux.js";
import { poserMurs } from "./murs.js";
import { ajouterNiveau } from "./niveaux.js";
import { accepterPlanDeVol, planDeVolDe, proposerPlanDeVol } from "./plan-de-vol.js";
import { interrupteurAmbiance, reglagesPresentationDe } from "./presentation.js";
import {
  ESSAIS_MAX,
  type PropositionPresentation,
  ambianceProposee,
  appliquerProposition,
  bilanProposition,
  chiffresDuModele,
  controlerProposition,
  nombreTireDuModele,
  nombresDuTexte,
  nombresNonTires,
  planDeVolPropose,
} from "./proposition-presentation.js";
import { v3 } from "./vecteur.js";

const ok = <T extends { ok: boolean }>(r: T): Extract<T, { ok: true }> => {
  if (!r.ok) throw new Error(JSON.stringify(r));
  return r as Extract<T, { ok: true }>;
};
const nouvelles = (avant: Modele, apres: Modele) => Object.keys(apres.racine.faces).filter((f) => !avant.racine.faces[f]);
function local(m: Modele, numero: string, nom: string, x: number, y: number, l: number, p: number, z: number): Modele {
  const r = ajouterRectangle(m, v3(x, y, z), v3(l, 0, 0), v3(0, p, 0)).modele;
  return ok(creerLocal(r, nouvelles(m, r)[0]!, { numero, nom })).modele;
}
const porte: SaisieBaie = { genre: "porte", distance: 1, largeur: 0.9, hauteur: 2.1, allege: 0, vantaux: 1, main: "gauche", cote: "gauche" };

/** Maison d'essai : RDC (Entrée 3 × 5, Séjour 9 × 5) et R+1 (Chambre 6 × 5), une porte ; plan de vol accepté. */
function maison(): Modele {
  let m = ok(ajouterNiveau(modeleVide(), { nom: "RDC", altitude: 0, hauteur: 3 })).modele;
  m = ok(ajouterNiveau(m, { nom: "R+1", altitude: 3, hauteur: 3 })).modele;
  m = local(m, "0.02", "Séjour", 3, 0, 9, 5, 0);
  m = local(m, "0.01", "Entrée", 0, 0, 3, 5, 0);
  m = local(m, "1.01", "Chambre", 0, 0, 6, 5, 3);
  const w = ok(poserMurs(m, [[v3(0, 0, 0), v3(12, 0, 0)]], { epaisseur: 0.2, hauteur: 2.8, reference: "axe" }));
  m = ok(poserBaie(w.modele, w.ids[0]!, porte)).modele;
  return accepterPlanDeVol(m, proposerPlanDeVol(m).plan);
}
const prop = (o: Partial<PropositionPresentation> = {}): PropositionPresentation => ({ demande: "Plus de temps dans le séjour", essai: 1, plans: [], ...o });

describe("proposition de présentation : chiffres et nombres des textes", () => {
  it("lit les chiffres de la Planche (surfaces calculées, côtés, niveaux, baies, murs)", () => {
    const c = chiffresDuModele(maison());
    const sejour = c.locaux.find((l) => l.nom === "Séjour")!;
    expect(sejour.surface).toBe(45);
    expect(sejour.dimensions).toEqual([5, 9]);
    expect(c.niveaux.map((n) => [n.nom, n.altitude])).toEqual([["R+1", 3], ["RDC", 0]]);
    expect(c.baies).toEqual([expect.objectContaining({ genre: "porte", largeur: 0.9, hauteur: 2.1 })]);
    expect(c.murs).toEqual([expect.objectContaining({ epaisseur: 0.2, hauteur: 2.8 })]);
  });
  it("un nombre se lit comme il s'affiche : passage à la ligne, signe collé, unité et échelle en lettres", () => {
    const valeurs = { surface: [2, 45, 140], volume: [], longueur: [9, 45], compte: [2, 3] };
    const refuses = (t: string) => nombresDuTexte(t).filter((n) => !nombreTireDuModele(n, valeurs)).length;
    for (const t of ["Salle de 2\n140 m²", "Salle de 2\r\n140 m²", "2 '\n140 m²", "2\u2028140 m²", "-45 m²", "\u221245 m²", "2-45 m²", "2\u201345 m²",
      "45 acres", "45 pieds", "45 pouces", "45 feet", "45 yards", "45 mille", "45 millions de mètres carrés", "45 milliards", "45 thousand", "45 kilomètres", "45 kilome\u0300tres", "3 mètres carrés", "3 mètres", "9 square metres", "45 mètres cubes"])
      expect(refuses(t), t).toBeGreaterThan(0);
    for (const t of ["45 ㎡\n3 baies", "45 mètres carrés", "45 me\u0300tres carrés", "45 square meters", "9 mètres de long", "9 metres", "- 45 m²", "Rez-de-chaussée, 45 m²", "3 pièces"])
      expect(refuses(t), t).toBe(0);
  });

  it("un nombre se lit en entier, séparateurs compris ; ce qui se lit de deux façons ne vaut rien", () => {
    const valeurs = (t: string, noms: string[] = []) => nombresDuTexte(t, noms).map((n) => n.valeur);
    for (const t of ["2 045 m²", "2\u00a0045 m²", "2\u202f045 m²", "2\u2009045 m²", "2'045 m²", "2’045 m²", "2  045 m²", "2·045 m²"]) expect(valeurs(t), t).toEqual([2045]);
    expect(valeurs("1 234 567,5 m³")).toEqual([1234567.5]);
    for (const t of ["2 45 m²", "045 m²", "2,045,000 m²", "4e5 m²", "４５ m²", "٤٥ m²", "⁴⁵ m²", "𝟒𝟓 m²", "①", "½ m", "45 ha", "45 km", "45 %"]) expect(valeurs(t).every(Number.isNaN), t).toBe(true);
    // Le numéro d'un local collé à un nombre n'en retire pas les milliers.
    expect(valeurs("Séjour de 2 045 m²", ["2"])).toEqual([2045]);
    expect(valeurs("Chambre 2 045 m²", ["Chambre 2"])).toEqual([2045]);
    expect(valeurs("Chambre 2 : 45 ㎡\n3 baies, 9 × 5 m", ["Chambre 2"])).toEqual([45, 3, 9, 5]);
  });
  it("relève les nombres d'un texte, unités converties, noms et numéros retirés", () => {
    expect(nombresDuTexte("Séjour de 45,0 m², porte de 90 cm", []).map((n) => [n.ecrit, n.valeur, n.decimales, n.genre])).toEqual([["45,0 m²", 45, 1, "surface"], ["90 cm", 0.9, 2, "longueur"]]);
    expect(nombresDuTexte("Au R+1, le local 1.01", ["R+1", "1.01"])).toEqual([]);
    // Un numéro de local n'est retiré qu'entier : « 1 » ne tronque ni « 140 m² » ni « 2,1 m ».
    expect(nombresDuTexte("Local 1 : séjour de 140 m², hauteur 2,1 m", ["1"]).map((n) => n.ecrit)).toEqual(["140 m²", "2,1 m"]);
  });
  it("accepte une valeur du modèle à la précision écrite, refuse une valeur inventée", () => {
    const m = maison();
    expect(nombresNonTires(m, "Le séjour, 45 m² sur 9 × 5 m, ouvre sur l'entrée (15,0 m²) au RDC.")).toEqual([]);
    expect(nombresNonTires(m, "Trois locaux, 2 niveaux, une porte de 2,10 m ; 90 m² en tout ; mur de 20 cm.")).toEqual([]);
    expect(nombresNonTires(m, "La chambre 1.01 au R+1 fait 30 m².")).toEqual([]);
    expect(nombresNonTires(m, "Séjour lumineux de 48 m²").map((n) => n.ecrit)).toEqual(["48 m²"]);
    expect(nombresNonTires(m, "Séjour de 45,3 m²").map((n) => n.ecrit)).toEqual(["45,3 m²"]);
    expect(nombresNonTires(m, "Plafond à 2,6 m").map((n) => n.ecrit)).toEqual(["2,6 m"]);
    // Le genre compte : 16 m est le périmètre de l'entrée, pas une surface.
    expect(nombresNonTires(m, "Entrée de 16 m de tour")).toEqual([]);
    expect(nombresNonTires(m, "Entrée de 16 m²").map((n) => n.ecrit)).toEqual(["16 m²"]);
  });
});

describe("proposition de présentation : contrôle, bilan, accord", () => {
  it("contrôle chaque champ et nomme le motif", () => {
    const m = maison();
    const n = planDeVolDe(m)!.plans.length;
    const motifs = (p: unknown) => controlerProposition(m, p).map((x) => x.motif);
    expect(motifs(null)).toEqual(["format"]);
    expect(motifs(prop({ demande: " " , plans: [{ plan: 0, duree: 2 }] }))).toEqual(["demande"]);
    expect(motifs(prop({ essai: ESSAIS_MAX + 1, plans: [{ plan: 0, duree: 2 }] }))).toEqual(["essai"]);
    expect(motifs(prop({ plans: [{ plan: n, duree: 2 }] }))).toEqual(["plan-inconnu"]);
    expect(motifs(prop({ plans: [{ plan: 0, duree: 2 }, { plan: 0, duree: 3 }] }))).toEqual(["doublon"]);
    expect(motifs(prop({ plans: [{ plan: 0, duree: 0 }] }))).toEqual(["duree"]);
    expect(motifs(prop({ plans: [{ plan: 0, position: { x: NaN, y: 0, z: 0 } }] }))).toEqual(["position"]);
    const p0 = planDeVolDe(m)!.plans[0]!;
    expect(motifs(prop({ plans: [{ plan: 0, cible: p0.position }] }))).toEqual(["cible"]);
    expect(motifs(prop({ plans: [{ plan: 0, texte: "x".repeat(281) }] }))).toEqual(["texte-long"]);
    expect(controlerProposition(m, prop({ plans: [{ plan: 1, texte: "Séjour de 50 m²" }] }))).toEqual([{ motif: "texte-valeur", plan: 1, detail: "50 m²" }]);
    expect(motifs(prop({ ambiance: { lune: false } as never }))).toEqual(["ambiance"]);
    expect(motifs(prop({ ambiance: { halo: false }, hypotheses: [""] }))).toEqual(["hypothese"]);
    expect(motifs(prop({ plans: [{ plan: 0, duree: p0.duree }], ambiance: { halo: true } }))).toEqual(["vide"]);
    expect(motifs(prop({ plans: [{ plan: 0, duree: 2 }], ambiance: { halo: false }, hypotheses: ["Visite du soir"] }))).toEqual([]);
  });
  it("sans plan de vol accepté, un changement de plan est refusé ; l'ambiance seule reste possible", () => {
    const m = accepterPlanDeVol(maison(), { plans: [], champDeVision: 50 });
    expect(controlerProposition(m, prop({ plans: [{ plan: 0, duree: 2 }] })).map((x) => x.motif)).toEqual(["plan-absent"]);
    expect(planDeVolPropose(m, prop())).toBeNull();
    expect(controlerProposition(m, prop({ ambiance: { etiquettes: false } }))).toEqual([]);
  });
  it("bilan : ce qui change vraiment, part de la durée avant et après", () => {
    const m = maison();
    const pv = planDeVolDe(m)!;
    const i = pv.plans.findIndex((x) => x.nature === "local");
    const p = prop({ plans: [{ plan: i, duree: pv.plans[i]!.duree * 3, texte: "Séjour, 45 m²", position: v3(5, 2, 1.55) }], ambiance: { halo: false, environnement: true } });
    const b = bilanProposition(m, p);
    expect(b.plans).toHaveLength(1);
    expect(b.plans[0]!.champs).toEqual(["duree", "station", "visee", "texte"]);
    expect(b.plans[0]!.partApres).toBeGreaterThan(b.plans[0]!.partAvant);
    expect(b.ambiance).toEqual([{ interrupteur: "halo", allume: false }]);
    expect(b.changements).toBe(5);
    expect(ambianceProposee(m, p).halo).toBe(false);
  });
  it("accepte en un seul modèle (plan de vol et ambiance), refuse sans rien écrire", () => {
    const m = maison();
    const pv = planDeVolDe(m)!;
    const cible = v3(6, 3, 1.1);
    const r = ok(appliquerProposition(m, prop({ plans: [{ plan: 1, cible, texte: "Entrée de 15 m²" }], ambiance: { halo: false } })));
    expect(planDeVolDe(r.modele)!.plans[1]).toMatchObject({ cible, texte: "Entrée de 15 m²", position: pv.plans[1]!.position });
    expect(interrupteurAmbiance(reglagesPresentationDe(r.modele), "halo")).toBe(false);
    expect(planDeVolDe(r.modele)!.plans.length).toBe(pv.plans.length);
    const refus = appliquerProposition(m, prop({ plans: [{ plan: 1, texte: "Entrée de 16 m²" }] }));
    expect(refus.ok).toBe(false);
    // Retirer un texte : `null`.
    const r2 = ok(appliquerProposition(r.modele, prop({ plans: [{ plan: 1, texte: null }] })));
    expect(planDeVolDe(r2.modele)!.plans[1]!.texte).toBeUndefined();
  });
});
