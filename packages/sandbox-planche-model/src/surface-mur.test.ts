import { describe, expect, it } from "vitest";
import { poserBaie } from "./baies.js";
import { chiffrer, lignesChiffrables, seuilBaiesDifferent } from "./chiffrage.js";
import { csvChiffragePublication } from "./chiffrage-sorties.js";
import { copier, deplacer, deplacerVersContexte, echelle, grouperVide, modeleVide, pousserTirer, transformer, contexte, type Id, type Modele } from "./geometrie-libre.js";
import { affecterMetreClasse, calculerMetreClasse, classementMetre, ecrireClassementMetre, definirSeuilBaies, estClassementMetre, surfaceClassee } from "./metre-classe.js";
import { inventorierOccurrencesMetrees } from "./metres.js";
import { poserMurs, type ParametresMur } from "./murs.js";
import { poserProprieteIfc } from "./proprietes-ifc.js";
import { REGLE_SURFACE } from "./surface-definition.js";
import { communDesMurs } from "./recouvrement-murs.js";
import { bilanMurs } from "./surface-mur.js";
import { v3, type Vec3 } from "./vecteur.js";

function ok<T extends { ok: boolean }>(r: T): Extract<T, { ok: true }> {
  if (!r.ok) throw Error(JSON.stringify(r));
  return r as Extract<T, { ok: true }>;
}
const P: ParametresMur = { epaisseur: 0.2, hauteur: 3, reference: "axe" };
const poser = (traces: readonly (readonly Vec3[])[], p: ParametresMur = P, m: Modele = modeleVide()) => ok(poserMurs(m, traces, p));
const occ = (m: Modele, mur: Id): Id => m.annotations!.murs![mur]!.occurrence;
const lire = (m: Modele, id: Id) => surfaceClassee(ok(inventorierOccurrencesMetrees(m, { portee: "tout" })).objets.find((o) => o.chemin.at(-1) === id)!);
const m2 = (m: Modele, mur: Id) => lire(m, occ(m, mur)).quantite;
const percer = (m: Modele, mur: Id, distance: number, largeur: number, hauteur: number, allege = 0.9) =>
  ok(poserBaie(m, mur, { genre: allege ? "fenetre" : "porte", distance, largeur, hauteur, allege, vantaux: 1, main: "gauche", cote: "gauche" })).modele;

describe("surface d'un mur dessiné, calculée à la main", () => {
  it("mur isolé de 5 × 3 m : une face, quelle que soit la référence ou la rotation", () => {
    for (const reference of ["axe", "interieur", "exterieur"] as const) {
      const r = poser([[v3(1, 2, 0), v3(5, 5, 0)]], { ...P, reference });
      expect(m2(r.modele, r.ids[0]!)).toBeCloseTo(15, 9);
    }
  });

  it("angle à l'axe : 4 m et 3 m d'axe sur 3 m de haut, soit 12 et 9 m² ; le même tracé d'un seul mur, 21 m²", () => {
    const [a, b, c] = [v3(0, 0, 0), v3(4, 0, 0), v3(4, 3, 0)];
    const deux = poser([[a, b], [b, c]]);
    // Face extérieure 4,1 × 3 et intérieure 3,9 × 3 : leur moyenne est celle de l'axe.
    expect(m2(deux.modele, deux.ids[0]!)).toBeCloseTo(12, 9);
    expect(m2(deux.modele, deux.ids[1]!)).toBeCloseTo(9, 9);
    const un = poser([[a, b, c]]);
    expect(m2(un.modele, un.ids[0]!)).toBeCloseTo(21, 9);
  });

  it("mur en T : le mur traversant garde 6 × 3 ; l'autre s'arrête sur sa face, (4 − 0,1) × 3 = 11,7 m²", () => {
    const r = poser([[v3(0, 0, 0), v3(6, 0, 0)], [v3(3, 0, 0), v3(3, 4, 0)]]);
    expect(m2(r.modele, r.ids[0]!)).toBeCloseTo(18, 9);
    expect(m2(r.modele, r.ids[1]!)).toBeCloseTo(11.7, 9);
  });

  it("mur fermé et mur en couches : la ligne du milieu, une seule fois", () => {
    const carre = [v3(0, 0, 0), v3(5, 0, 0), v3(5, 4, 0), v3(0, 4, 0), v3(0, 0, 0)];
    const f = poser([carre]);
    expect(m2(f.modele, f.ids[0]!)).toBeCloseTo(18 * 3, 9);
    const couches = [{ nom: "Porteur", epaisseur: 0.15 }, { nom: "Isolant", epaisseur: 0.05 }];
    const c = poser([[v3(0, 0, 0), v3(5, 0, 0)]], { ...P, couches });
    expect(m2(c.modele, c.ids[0]!)).toBeCloseTo(15, 9);
    // Une couche seule n'est pas la surface du mur.
    const couche = Object.keys(contexte(c.modele, occ(c.modele, c.ids[0]!)).occurrences)[0]!;
    expect(lire(c.modele, couche)).toEqual({ quantite: null, motif: "surface-mur-non-qualifiee" });
  });

  it("trumeau de 0,3 m de long et 0,5 m d'épaisseur : 0,3 × 3 = 0,9 m², jamais sa plus grande face", () => {
    const r = poser([[v3(2, 1, 0), v3(2.3, 1, 0)]], { ...P, epaisseur: 0.5 });
    expect(m2(r.modele, r.ids[0]!)).toBeCloseTo(0.9, 9);
  });

  it("deux murs qui se recouvrent : chacun dit la partie commune entière, le bilan des deux la compte une fois", () => {
    const r = poser([[v3(0, 0, 0), v3(5, 0, 0)], [v3(4.9, 0, 0), v3(8.9, 0, 0)]]), lus = r.ids.map((id) => lire(r.modele, occ(r.modele, id)));
    for (const x of lus) expect(bilanMurs([x])!.recouverts).toEqual({ n: 1, surface: 0.3, hors: true });
    expect(bilanMurs(lus)!.recouverts).toEqual({ n: 2, surface: 0.3 });
  });

  it("croix : le mur coupé perd l'épaisseur de l'autre ; nœud sans paire alignée : gardé, sa partie commune est dite", () => {
    const x = poser([[v3(0, 0, 0), v3(6, 0, 0)], [v3(3, -2, 0), v3(3, 2, 0)]]);
    expect(m2(x.modele, x.ids[0]!)).toBeCloseTo(18, 9);
    expect(m2(x.modele, x.ids[1]!)).toBeCloseTo((4 - 0.2) * 3, 9);
    const n = poser([[v3(0, 0, 0), v3(4, 0, 0)], [v3(0, 0, 0), v3(-2, 3, 0)], [v3(0, 0, 0), v3(-2, -3, 0)]]);
    const noeud = n.ids.map((id) => lire(n.modele, occ(n.modele, id)));
    expect(noeud.every((x) => x.quantite !== null && communDesMurs([x.mur!.recouvert]).surface > 0 && communDesMurs([x.mur!.recouvert]).surface < 0.03 * x.quantite)).toBe(true);
  });

  it("baies déduites : fenêtre, porte au pied, baie en limite du mur", () => {
    const r = poser([[v3(0, 0, 0), v3(5, 0, 0)]]), id = r.ids[0]!;
    expect(m2(percer(r.modele, id, 1, 1.2, 1), id)).toBeCloseTo(15 - 1.2, 9);
    expect(m2(percer(r.modele, id, 2, 0.9, 2.1, 0), id)).toBeCloseTo(15 - 1.89, 9);
    // En limite : à 1 cm du bout du mur.
    expect(m2(percer(r.modele, id, 0.01, 0.9, 2.1, 0), id)).toBeCloseTo(15 - 1.89, 9);
  });

  it("copié, déplacé, tourné, en miroir ou rangé : même surface ; étiré ou retouché : non évalué", () => {
    const r = poser([[v3(0, 0, 0), v3(5, 0, 0)]]), id = occ(r.modele, r.ids[0]!), q = lire(r.modele, id);
    const memes: [Modele, Id][] = [[deplacer(r.modele, [id], v3(1, 2, 3)).modele, id],
      [transformer(r.modele, [id], [0, -1, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]).modele, id],
      [transformer(r.modele, [id], [-1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]).modele, id]];
    const g = grouperVide(r.modele);
    memes.push([deplacerVersContexte(g.modele, [id], g.occurrence).modele, id]);
    const c = copier(r.modele, [id], v3(0, 9, 0)).modele;
    memes.push([c, Object.keys(c.racine.occurrences).find((x) => x !== id)!]);
    for (const [m, o] of memes) expect(lire(m, o).quantite).toBeCloseTo(q.quantite!, 9);
    expect(lire(transformer(r.modele, [id], echelle(v3(0, 0, 0), v3(2, 1, 1))).modele, id)).toEqual({ quantite: null, motif: "geometrie-modifiee", mur: null });
    const face = Object.values(contexte(r.modele, id).faces).find((f) => f.normale.z > 0.9)!.id;
    expect(lire(pousserTirer(r.modele, face, 0.5, { dans: id }).modele, id)).toEqual({ quantite: null, motif: "geometrie-modifiee", mur: null });
  });
});

describe("seuil des baies", () => {
  const r = poser([[v3(0, 0, 0), v3(8, 0, 0)]]), id = r.ids[0]!;
  const m = percer(percer(r.modele, id, 1, 1, 2), id, 4, 1.5, 2);
  const avec = (s: number | null) => lire(definirSeuilBaies(m, s)!, occ(m, id));

  it("vide : tout est déduit ; juste au-dessous, égal, juste au-dessus d'une baie de 2 m²", () => {
    expect(classementMetre(m).seuilBaies).toBeUndefined();
    expect(avec(null).quantite).toBeCloseTo(24 - 5, 9);
    expect(avec(1.99).quantite).toBeCloseTo(19, 9);
    expect(avec(2).quantite).toBeCloseTo(19, 9);
    expect(avec(2.01).quantite).toBeCloseTo(21, 9);
    expect(avec(2.01).mur).toMatchObject({ deduites: { n: 1, surface: 3 }, nonDeduites: { n: 1, surface: 2 }, sansMesure: 0, exterieur: null });
  });

  it("refuse zéro, un négatif ou un texte ; survit à la relecture et s'efface", () => {
    for (const s of [0, -1, NaN, 1001]) expect(definirSeuilBaies(m, s)).toBeNull();
    expect(estClassementMetre({ version: 1, categories: [], regles: [], affectations: [], seuilBaies: "2" })).toBe(false);
    const avecSeuil = definirSeuilBaies(m, 2)!;
    expect(classementMetre(avecSeuil).seuilBaies).toBe(2);
    expect(classementMetre(definirSeuilBaies(avecSeuil, null)!)).not.toHaveProperty("seuilBaies");
  });

  it("extérieur ou intérieur : seulement si le modèle le dit", () => {
    const o = occ(m, id);
    for (const v of [true, false]) {
      const dit = ok(poserProprieteIfc(m, o, { jeu: "Pset_WallCommon", nom: "IsExternal", genre: "booleen", valeur: v ? "oui" : "non" })).modele;
      expect(lire(dit, o).mur?.exterieur).toBe(v);
    }
    expect(calculerMetreClasse(m, { portee: "tout" }).ok).toBe(true);
  });
});

describe("bilan des murs et estimatif enregistré", () => {
  it("compte les baies, les côtés et les raisons ; ce qui n'est pas un mur n'y entre pas", () => {
    const mur = { deduites: { n: 1, surface: 2.5 }, nonDeduites: { n: 0, surface: 0 }, sansMesure: 0, exterieur: true };
    expect(bilanMurs([{ quantite: 3 }, { quantite: null, motif: "vides-non-lus" }])).toBeNull();
    const b = bilanMurs([{ quantite: 15.5, mur }, { quantite: 12, mur: { ...mur, recouvert: [{ paire: 7, surface: 0.03 }], sansTrace: true, deduites: { n: 0, surface: 0 }, exterieur: null } },
      { quantite: null, motif: "geometrie-modifiee", mur: null }, { quantite: null, motif: "geometrie-modifiee", mur: null }, { quantite: 4 }]);
    expect(b).toEqual({ evalues: 2, surface: 27.5, deduites: { n: 1, surface: 2.5 }, nonDeduites: { n: 0, surface: 0 }, sansMesure: 0,
      exterieurs: { n: 1, surface: 15.5 }, interieurs: { n: 0, surface: 0 }, nonPrecises: { n: 1, surface: 12 }, recouverts: { n: 1, surface: 0.03, hors: true }, coins: { n: 0, surface: 0 }, sansTrace: 1, nonEvalues: [{ motif: "geometrie-modifiee", n: 2 }] });
  });

  it("l'estimatif reprend les murs qui se recouvrent, pour ses m² seulement", () => {
    // Bout commun de 10 cm sur 3 m : 0,3 m², soit 2 % et 2,5 % des deux murs.
    const r = poser([[v3(0, 0, 0), v3(5, 0, 0)], [v3(4.9, 0, 0), v3(8.9, 0, 0)]]), chemins = r.ids.map((id) => [occ(r.modele, id)]);
    const classer = (unite: "m²" | "m³") => affecterMetreClasse(ecrireClassementMetre(r.modele, { version: 1, categories: [{ id: "c", lot: "GO", codeOuvrage: "M", libelle: "Murs", unite }], regles: [], affectations: [] })!, chemins, "c")!;
    const estimer = (m: Modele, portee: "metres" | "metre-classe", unite: "m²" | "m³") => chiffrer(lignesChiffrables(m, portee)!, [{ code: "M", unite, prixUnitaire: "10", source: "Témoin" }],
      lignesChiffrables(m, portee)!.map((l) => ({ id: l.id, unite, code: "M", lot: "GO" })), null)!.postes;
    expect(estimer(classer("m²"), "metre-classe", "m²")).toMatchObject([{ quantite: "27", mursRecouverts: { nombre: 2, surface: "0.3" } }]);
    expect(estimer(classer("m³"), "metre-classe", "m³")[0]).not.toHaveProperty("mursRecouverts");
    // Un poste par mur : chacun dit la partie commune entière, et que l'autre mur est ailleurs.
    expect(estimer(r.modele, "metres", "m²").map((p) => p.mursRecouverts)).toEqual([{ nombre: 1, surface: "0.3", hors: true }, { nombre: 1, surface: "0.3", hors: true }]);
    expect(estimer(r.modele, "metres", "m³").every((p) => !p.mursRecouverts)).toBe(true);
  });

  it("un estimatif garde son seuil dans le fichier et signale celui, différent, de la Planche", () => {
    const poste = { genre: "metres", libelle: "Murs", lot: "GO", unite: "m²", quantite: "42.5", code: "M", prixUnitaire: "10", sourcePrix: "Témoin", montant: "425", motif: null } as const;
    expect(seuilBaiesDifferent("metres", REGLE_SURFACE, 2, null, [poste])).toBe(true);
    expect(seuilBaiesDifferent("metres", REGLE_SURFACE, null, 2, [poste])).toBe(true);
    expect(seuilBaiesDifferent("metres", REGLE_SURFACE, 2, 2, [poste])).toBe(false);
    expect(seuilBaiesDifferent("metres", REGLE_SURFACE, 2, null, [{ ...poste, unite: "m³" }])).toBe(false);
    // Une règle antérieure a déjà son propre avis.
    expect(seuilBaiesDifferent("metres", undefined, undefined, 2, [poste])).toBe(false);
    const calcul = { postes: [poste], lots: [], coefficient: null, sousTotal: "425", total: "425", evalues: 1, nombre: 1 };
    const publication = { id: "1", portee: "metres", bordereau: "1", empreinteBordereau: "x", devise: "CHF", date: "2026-12-20", regleSurface: REGLE_SURFACE, calcul } as const;
    expect(csvChiffragePublication({ ...publication, seuilBaies: 2 })).toMatch(/"seuil_baies_m2";"murs_recouverts";"surface_en_commun_m2";"murs_longueur_deduite_de_la_forme";"murs_coin_partage";"surface_coins_comptee_une_fois_m2"\r\n.*"complet";"2";"";"";"";"";""\r\n$/);
    expect(csvChiffragePublication({ ...publication, seuilBaies: null })).toContain('"complet";"aucun"');
    expect(csvChiffragePublication(publication)).toContain('"complet";""');
    expect(csvChiffragePublication({ ...publication, calcul: { ...calcul, postes: [{ ...poste, mursRecouverts: { nombre: 2, surface: "0.3" }, mursSansTrace: 4, mursCoins: { nombre: 2, surface: "0.6" } }] } })).toMatch(/"complet";"";"2";"0.3";"4";"2";"0.6"\r\n$/);
  });
});
