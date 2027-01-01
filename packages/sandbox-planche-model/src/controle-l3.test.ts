import { describe, expect, it } from "vitest";
import {
  REGLAGES_CONTROLE_DEFAUT,
  changerReglagesControle,
  compterDefauts,
  constaterCritere,
  controlerSite,
  corrigerDefaut,
  etatDuSite,
  evaluerPieces,
  facesInterieures,
  fusionnerVolumes,
  indiceDefaut,
  lireReglesPieces,
  poserReglesPieces,
  coteDuPoint,
  pointsFondDao,
  preparerFondDao,
  souderEcartFondDao,
  releverDefauts,
  reglagesControle,
  supprimerFacesInterieures,
} from "./controle-l3.js";
import { REGLAGES_DEFAUT } from "./annotations.js";
import { type Modele, ajouterSegments, estSolide, grouper, modeleVide, modifierAnnotations, peindreFaces } from "./geometrie-libre.js";
import { activerVariante, creerVariante, recopierDansVariante, suivreVariante } from "./variantes.js";
import { type Vec3, v3 } from "./vecteur.js";

const boucle = (ps: Vec3[]) => ps.map((p, i) => [p, ps[(i + 1) % ps.length]!] as const);
const face = (m: Modele, ps: Vec3[]) => ajouterSegments(m, boucle(ps)).modele;
const boite = (m: Modele, x0: number, x1: number, avecGauche = true, avecDroite = true): Modele => {
  const v = (x: number, y: number, z: number) => v3(x, y, z);
  let r = m;
  for (const ps of [
    [v(x0, 0, 0), v(x1, 0, 0), v(x1, 3, 0), v(x0, 3, 0)],
    [v(x0, 0, 2.5), v(x1, 0, 2.5), v(x1, 3, 2.5), v(x0, 3, 2.5)],
    [v(x0, 0, 0), v(x1, 0, 0), v(x1, 0, 2.5), v(x0, 0, 2.5)],
    [v(x0, 3, 0), v(x1, 3, 0), v(x1, 3, 2.5), v(x0, 3, 2.5)],
    ...(avecGauche ? [[v(x0, 0, 0), v(x0, 3, 0), v(x0, 3, 2.5), v(x0, 0, 2.5)]] : []),
    ...(avecDroite ? [[v(x1, 0, 0), v(x1, 3, 0), v(x1, 3, 2.5), v(x1, 0, 2.5)]] : []),
  ])
    r = face(r, ps);
  return r;
};

describe("Cas 2, lot 3 : relevé du Contrôle", () => {
  it("modèle vide : aucun défaut ; tolérances d'origine, changées et refusées si négatives", () => {
    const m = modeleVide();
    expect(releverDefauts(m)).toEqual([]);
    expect(reglagesControle(m)).toEqual(REGLAGES_CONTROLE_DEFAUT);
    const m2 = changerReglagesControle(m, { planeite: 1 }).modele;
    expect(reglagesControle(m2).planeite).toBe(1);
    expect(() => changerReglagesControle(m, { confondus: -1 })).toThrow(RangeError);
  });

  it("sommets presque confondus : relevés sous le seuil, soudés en un geste", () => {
    const m = ajouterSegments(modeleVide(), [[v3(0, 0, 0), v3(4, 0, 0)], [v3(4.0006, 0, 0), v3(4, 3, 0)]]).modele;
    const d = releverDefauts(m).filter((x) => x.genre === "confondus");
    expect(d).toHaveLength(1);
    expect(d[0]!.valeur).toBeCloseTo(0.0006, 9);
    const r = corrigerDefaut(m, d[0]!).modele;
    expect(Object.keys(r.racine.sommets)).toHaveLength(3);
    expect(releverDefauts(r).filter((x) => x.genre === "confondus")).toHaveLength(0);
    // Au-delà du seuil : rien.
    const loin = ajouterSegments(modeleVide(), [[v3(0, 0, 0), v3(4, 0, 0)], [v3(4.01, 0, 0), v3(4, 3, 0)]]).modele;
    expect(releverDefauts(loin).filter((x) => x.genre === "confondus")).toHaveLength(0);
  });

  it("angle presque droit : relevé (89,7°), redressé à 90° en gardant la longueur ; un angle droit exact n'est pas relevé", () => {
    const a = (89.7 * Math.PI) / 180;
    const m = face(modeleVide(), [v3(0, 0, 0), v3(4, 0, 0), v3(4 + 3 * Math.cos(a), 3 * Math.sin(a), 0), v3(3 * Math.cos(a), 3 * Math.sin(a), 0)]);
    const d = releverDefauts(m).filter((x) => x.genre === "angle-droit");
    expect(d.length).toBeGreaterThan(0);
    expect(Math.abs(d[0]!.valeur - 90)).toBeCloseTo(0.3, 6);
    const r = corrigerDefaut(m, d[0]!).modele;
    expect(releverDefauts(r).filter((x) => x.genre === "angle-droit").length).toBeLessThan(d.length);
    expect(releverDefauts(face(modeleVide(), [v3(0, 0, 0), v3(4, 0, 0), v3(4, 3, 0), v3(0, 3, 0)])).filter((x) => x.genre === "angle-droit")).toHaveLength(0);
  });

  it("face presque verticale (1,2°) relevée et redressée ; presque horizontale aplanie", () => {
    const e = 3 * Math.tan((1.2 * Math.PI) / 180);
    const m = face(modeleVide(), [v3(0, 0, 0), v3(4, 0, 0), v3(4, e, 3), v3(0, e, 3)]);
    const d = releverDefauts(m).find((x) => x.genre === "presque-verticale")!;
    expect(d.valeur).toBeCloseTo(1.2, 6);
    const r = corrigerDefaut(m, d).modele;
    expect(releverDefauts(r).filter((x) => x.genre === "presque-verticale")).toHaveLength(0);
    const h = face(modeleVide(), [v3(0, 0, 0), v3(4, 0, 0), v3(4, 3, 0.05), v3(0, 3, 0.05)]);
    const dh = releverDefauts(h).find((x) => x.genre === "presque-horizontale")!;
    expect(dh).toBeDefined();
    const rh = corrigerDefaut(h, dh).modele;
    expect(Object.values(rh.racine.sommets).every((s) => Math.abs(s.position.z - 0.025) < 1e-9)).toBe(true);
  });

  it("faces superposées en double sous le seuil ; une est retirée", () => {
    let m = face(modeleVide(), [v3(0, 0, 0), v3(4, 0, 0), v3(4, 3, 0), v3(0, 3, 0)]);
    m = face(m, [v3(0, 0, 0.0004), v3(4, 0, 0.0004), v3(4, 3, 0.0004), v3(0, 3, 0.0004)]);
    const d = releverDefauts(m).filter((x) => x.genre === "face-double");
    expect(d).toHaveLength(1);
    expect(compterDefauts(releverDefauts(m)).superposition).toBe(1);
    const r = corrigerDefaut(m, d[0]!).modele;
    expect(Object.keys(r.racine.faces)).toHaveLength(1);
  });

  it("face percée et face pleine de même contour : jamais proposées comme doubles", () => {
    let m = face(modeleVide(), [v3(0, 0, 0), v3(4, 0, 0), v3(4, 3, 0), v3(0, 3, 0)]);
    m = face(m, [v3(1, 1, 0), v3(3, 1, 0), v3(3, 2, 0), v3(1, 2, 0)]);
    expect(Object.values(m.racine.faces).some((f) => f.trous.length === 1)).toBe(true);
    m = face(m, [v3(0, 0, 0.0004), v3(4, 0, 0.0004), v3(4, 3, 0.0004), v3(0, 3, 0.0004)]);
    expect(releverDefauts(m).filter((x) => x.genre === "face-double")).toHaveLength(0);
  });

  it("face percée presque horizontale : le trou est redressé avec le contour, la face reste plane", () => {
    const z = (y: number) => (0.05 * y) / 3;
    let m = face(modeleVide(), [v3(0, 0, z(0)), v3(4, 0, z(0)), v3(4, 3, z(3)), v3(0, 3, z(3))]);
    m = face(m, [v3(1, 1, z(1)), v3(3, 1, z(1)), v3(3, 2, z(2)), v3(1, 2, z(2))]);
    const percee = Object.values(m.racine.faces).find((f) => f.trous.length === 1)!;
    const d = releverDefauts(m).find((x) => x.genre === "presque-horizontale" && x.ids[0] === percee.id)!;
    expect(d.sommets).toHaveLength(8);
    const r = corrigerDefaut(m, d).modele;
    const zs = Object.values(r.racine.sommets).map((s) => s.position.z);
    expect(Math.max(...zs) - Math.min(...zs)).toBeLessThan(1e-9);
  });

  it("objets : sans balise, hors objet groupé, éloigné de l'origine", () => {
    let m = face(modeleVide(), [v3(0, 0, 0), v3(1, 0, 0), v3(1, 1, 0), v3(0, 1, 0)]);
    const hors = releverDefauts(m).find((x) => x.genre === "hors-objet")!;
    expect(hors.valeur).toBe(4);
    m = corrigerDefaut(m, hors).modele;
    expect(Object.keys(m.racine.aretes)).toHaveLength(0);
    expect(compterDefauts(releverDefauts(m))).toMatchObject({ sansBalise: 1, horsObjet: 0, eloignee: 0 });
    m = ajouterSegments(m, [[v3(2000, 0, 0), v3(2001, 0, 0)]]).modele;
    const loin = releverDefauts(m).find((x) => x.genre === "eloignee")!;
    expect(loin.valeur).toBeCloseTo(2001, 6);
  });

  it("parcours des défauts en boucle", () => {
    expect(indiceDefaut(0, -1, 1)).toBe(-1);
    expect(indiceDefaut(3, -1, 1)).toBe(0);
    expect(indiceDefaut(3, -1, -1)).toBe(2);
    expect(indiceDefaut(3, 2, 1)).toBe(0);
    expect(indiceDefaut(3, 0, -1)).toBe(2);
  });
});

describe("Cas 2, lot 3 : fond DAO, faces intérieures", () => {
  it("fond DAO : aplati, extrémités soudées, contour fermé en une face", () => {
    const m = ajouterSegments(modeleVide(), [
      [v3(0, 0, 0), v3(4, 0, 0)],
      [v3(4.002, 0, 0), v3(4, 3, 0.35)],
      [v3(4, 3, 0.35), v3(0, 3, 0)],
      [v3(0, 3, 0), v3(0, 0.001, 0)],
    ]).modele;
    expect(Object.keys(m.racine.faces)).toHaveLength(0);
    const r = preparerFondDao(m, { aplatir: true, souder: 0.005, faces: true });
    expect(r.bilan).toEqual({ aplatis: 2, soudures: 2, faces: 1 });
    expect(Object.values(r.modele.racine.sommets).every((s) => s.position.z === 0)).toBe(true);
    const sansFaces = preparerFondDao(m, { aplatir: true, souder: 0.005, faces: false });
    expect(sansFaces.bilan.faces).toBe(0);
    expect(Object.keys(sansFaces.modele.racine.aretes)).toHaveLength(4);
  });

  it("fond DAO : une géométrie déjà prête est gardée telle quelle ; une face aplatie garde sa matière", () => {
    const pret = face(modeleVide(), [v3(0, 0, 0), v3(4, 0, 0), v3(4, 3, 0), v3(0, 3, 0)]);
    const peint = peindreFaces(pret, Object.keys(pret.racine.faces), "beton").modele;
    const r = preparerFondDao(peint, { aplatir: true, souder: 0.005, faces: true });
    expect(r.modele).toBe(peint);
    expect(r.bilan).toEqual({ aplatis: 0, soudures: 0, faces: 0 });
    const haut = face(modeleVide(), [v3(0, 0, 0.2), v3(4, 0, 0.2), v3(4, 3, 0.2), v3(0, 3, 0.2)]);
    const hautPeint = peindreFaces(haut, Object.keys(haut.racine.faces), "beton").modele;
    const a = preparerFondDao(hautPeint, { aplatir: true, souder: null, faces: true });
    expect(a.bilan.aplatis).toBe(4);
    const faces = Object.values(a.modele.racine.faces);
    expect(faces).toHaveLength(1);
    expect(faces[0]!.materiauRecto).toBe("beton");
  });

  it("fond DAO (F06, lot 1) : aplatir sur une cote choisie", () => {
    const m = ajouterSegments(modeleVide(), [
      [v3(0, 0, 2.98), v3(4, 0, 3.12)],
      [v3(4, 0, 3.12), v3(4, 3, 3.06)],
      [v3(4, 3, 3.06), v3(0, 3, 3.0)],
      [v3(0, 3, 3.0), v3(0, 0, 2.98)],
    ]).modele;
    const r = preparerFondDao(m, { aplatir: true, cote: 3.06, souder: null, faces: true });
    expect(r.bilan).toEqual({ aplatis: 4, soudures: 0, faces: 1 });
    expect(Object.values(r.modele.racine.sommets).every((s) => Math.abs(s.position.z - 3.06) < 1e-9)).toBe(true);
    // Sans cote : z = 0, comme avant.
    expect(Object.values(preparerFondDao(m, { aplatir: true, souder: null, faces: true }).modele.racine.sommets).every((s) => s.position.z === 0)).toBe(true);
    expect(() => preparerFondDao(m, { aplatir: true, cote: Number.NaN, souder: null, faces: true })).toThrow(RangeError);
  });

  it("fond DAO (F06, lot 1) : seules les arêtes choisies sont préparées, une extrémité choisie se soude sur un sommet fixe", () => {
    // Un logement choisi (carré de 4 × 3, un coin à 4 mm et surélevé) et un trait voisin non choisi, surélevé, qui ne bouge pas.
    const m = ajouterSegments(modeleVide(), [
      [v3(0, 0, 0), v3(4, 0, 0)],
      [v3(4.004, 0, 0.1), v3(4, 3, 0)],
      [v3(4, 3, 0), v3(0, 3, 0)],
      [v3(0, 3, 0), v3(0, 0, 0)],
      [v3(10, 0, 0.5), v3(12, 0, 0.5)],
    ]).modele;
    const c = m.racine;
    const pos = (id: string) => c.sommets[id]!.position;
    const voisin = Object.values(c.aretes).find((a) => pos(a.a).x >= 10)!;
    const logement = Object.keys(c.aretes).filter((id) => id !== voisin.id);
    const r = preparerFondDao(m, { aplatir: true, souder: 0.005, faces: true, aretes: logement });
    expect(r.bilan).toEqual({ aplatis: 1, soudures: 1, faces: 1 });
    const zVoisin = Object.values(r.modele.racine.sommets).filter((s) => s.position.x >= 10).map((s) => s.position.z);
    expect(zVoisin).toEqual([0.5, 0.5]);
    // Une arête choisie dont une extrémité touche une arête non choisie : ce sommet est fixe, l'autre se soude sur lui.
    const n = ajouterSegments(modeleVide(), [
      [v3(0, 0, 0), v3(2, 0, 0)],
      [v3(2.003, 0, 0), v3(2.003, 2, 0)],
    ]).modele;
    const [a1, a2] = Object.values(n.racine.aretes).sort((x, y) => n.racine.sommets[x.a]!.position.x - n.racine.sommets[y.a]!.position.x);
    const rn = preparerFondDao(n, { aplatir: false, souder: 0.005, faces: false, aretes: [a2!.id] });
    expect(rn.bilan.soudures).toBe(1);
    const xs = Object.values(rn.modele.racine.sommets).map((s) => s.position.x).sort();
    // Le sommet fixe (2 ; 0) n'a pas bougé et porte désormais les deux arêtes ; l'autre bout choisi reste en place.
    expect(xs).toEqual([0, 2, 2.003]);
    expect(Object.keys(rn.modele.racine.aretes)).toHaveLength(2);
    expect(a1).toBeDefined();
    // Une extrémité choisie à 3 mm de l'intérieur d'une arête non choisie s'y soude ; l'arête non choisie est coupée, pas déplacée.
    const t = ajouterSegments(modeleVide(), [
      [v3(0, 0, 0), v3(4, 0, 0)],
      [v3(2, 0.003, 0), v3(2, 2, 0)],
    ]).modele;
    const montant = Object.values(t.racine.aretes).find((a) => t.racine.sommets[a.b]!.position.y > 1 || t.racine.sommets[a.a]!.position.y > 1)!;
    const rt = preparerFondDao(t, { aplatir: false, souder: 0.005, faces: false, aretes: [montant.id] });
    expect(rt.bilan.soudures).toBe(1);
    const ps = Object.values(rt.modele.racine.sommets).map((s) => s.position);
    expect(ps.some((p) => p.x === 2 && Math.abs(p.y) < 1e-12)).toBe(true);
    expect(ps.filter((p) => Math.abs(p.y) < 1e-12).map((p) => p.x).sort((a, b) => a - b)).toEqual([0, 2, 4]);
    expect(Object.keys(rt.modele.racine.aretes)).toHaveLength(3);
    expect(() => preparerFondDao(m, { aplatir: true, souder: null, faces: true, aretes: [] })).toThrow(RangeError);
    expect(() => preparerFondDao(m, { aplatir: true, souder: null, faces: true, aretes: ["inconnue"] })).toThrow(RangeError);
  });

  it("fond DAO (F06, lot 1) : la cote d'un point désigné se lit dans le repère de l'import", () => {
    const m = ajouterSegments(modeleVide(), [[v3(0, 0, 0), v3(4, 0, 0)]]).modele;
    expect(coteDuPoint(m, v3(1, 2, 3.06))).toBe(3.06);
    const g = grouper(m, Object.keys(m.racine.aretes));
    const occ = g.modele.racine.occurrences[g.occurrence]!;
    // Import posé 2 m plus haut : un point du monde à 3,06 m est à 1,06 m dans son repère.
    const haut = { ...g.modele, racine: { ...g.modele.racine, occurrences: { ...g.modele.racine.occurrences, [g.occurrence]: { ...occ, transformation: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 2, 0, 0, 0, 1] } } } } as Modele;
    expect(coteDuPoint(haut, v3(1, 2, 3.06), g.occurrence)).toBeCloseTo(1.06, 9);
    // Import dans un composant posé deux fois, la seconde 10 m plus haut : la cote suit l'instance éditée (chemin).
    const n = grouper(haut, [g.occurrence]);
    const parent = n.modele.racine.occurrences[n.occurrence]!;
    const autre = { ...parent, id: "autre", transformation: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 10, 0, 0, 0, 1] };
    const deux = { ...n.modele, racine: { ...n.modele.racine, occurrences: { ...n.modele.racine.occurrences, autre } } } as Modele;
    expect(coteDuPoint(deux, v3(1, 2, 13.06), g.occurrence, ["autre", g.occurrence])).toBeCloseTo(1.06, 9);
    expect(coteDuPoint(deux, v3(1, 2, 3.06), g.occurrence, [n.occurrence, g.occurrence])).toBeCloseTo(1.06, 9);
  });

  it("faces intérieures retirées : deux boîtes accolées deviennent une seule boîte", () => {
    let m = boite(modeleVide(), 0, 4, true, true);
    m = boite(m, 4, 8, false, true);
    expect(facesInterieures(m)).toHaveLength(1);
    const r = supprimerFacesInterieures(m);
    expect(r.faces).toBe(1);
    expect(Object.keys(r.modele.racine.faces)).toHaveLength(6);
    expect(Object.keys(r.modele.racine.aretes)).toHaveLength(12);
  });

  it("volumes adjacents fusionnés en un solide fermé ; un seul volume refusé", () => {
    let m = boite(modeleVide(), 0, 4);
    const ga = grouper(m, [...Object.keys(m.racine.faces), ...Object.keys(m.racine.aretes)]);
    m = boite(ga.modele, 4, 8);
    const libres = [...Object.keys(m.racine.faces), ...Object.keys(m.racine.aretes)];
    const gb = grouper(m, libres);
    m = gb.modele;
    const r = fusionnerVolumes(m, [ga.occurrence, gb.occurrence]);
    expect(estSolide(r.modele, r.occurrence)).toBe(true);
    expect(Object.keys(r.modele.racine.occurrences)).toEqual([r.occurrence]);
    expect(() => fusionnerVolumes(m, [ga.occurrence])).toThrow(RangeError);
  });
});

describe("Cas 2, lot 3 : pièces du permis et site", () => {
  const fichier = JSON.stringify({
    source: "Fichier d'essai, non contractuel",
    pieces: [
      { code: "PC1", libelle: "Plan de situation", attendus: [{ libelle: "Nord", critere: "nord" }, { libelle: "Repère", critere: "point-de-base" }] },
      { code: "PC2", libelle: "Plan de masse", attendus: [{ libelle: "Cotes", critere: "cotes" }, { libelle: "Inconnu", critere: "critere-inconnu" }] },
    ],
  });

  it("sans fichier : complétude non évaluée ; fichier sans source refusé", () => {
    expect(evaluerPieces(modeleVide(), null)).toBeNull();
    expect(lireReglesPieces("{}", "r.json")).toHaveProperty("erreur");
    expect(lireReglesPieces(JSON.stringify({ pieces: [] }), "r.json")).toHaveProperty("erreur");
    expect(lireReglesPieces("pas du json", "r.json")).toHaveProperty("erreur");
  });

  it("fichier archivé avec le modèle ; critère inconnu « non évaluable »", () => {
    const lu = lireReglesPieces(fichier, "regles.json");
    if (!("regles" in lu)) throw new Error(lu.erreur);
    const m = poserReglesPieces(modeleVide(), lu.regles).modele;
    expect(m.annotations?.reglages?.reglesPieces?.texte).toBe(fichier);
    const b = evaluerPieces(m, null)!;
    expect(b.map((x) => [x.code, x.presents, x.evaluables])).toEqual([["PC1", 0, 2], ["PC2", 0, 1]]);
    expect(b[1]!.attendus[1]!.etat).toBe("non-evaluable");
    expect(evaluerPieces(poserReglesPieces(m, null).modele, null)).toBeNull();
  });

  it("site avant émission : sans site lu, rattachement absent et parcelle non évaluée", () => {
    const lignes = controlerSite(modeleVide(), null);
    expect(lignes.find((l) => l.ligne === "rattache")!.etat).toBe("absent");
    expect(lignes.find((l) => l.ligne === "parcelle")!.etat).toBe("non-evaluable");
    const avec = controlerSite(modeleVide(), { rattache: true, parcelle: true, nord: true, altitude: false });
    expect(avec.map((l) => l.etat)).toEqual(["present", "present", "present", "non-evaluable", "absent"]);
    expect(constaterCritere(modeleVide(), "parcelle", null)).toBe("non-evaluable");
  });

  describe("nord et altitude non saisis (F1-013)", () => {
    const site = (nord: number | null, altitude: number | null) => ({ parcelle: null, observations: { nord: nord === null ? null : { valeur: nord }, altitudeReference: altitude === null ? null : { valeur: altitude } } });
    const etats = (m: Modele, s: ReturnType<typeof etatDuSite>) => Object.fromEntries(controlerSite(m, s).map((l) => [l.ligne, l.etat]));
    const situe = (e: { nord: number; nordStatut?: "declaree"; altitude?: number }): Modele => modifierAnnotations(modeleVide(), (a) => { a.reglages = { ...REGLAGES_DEFAUT, emplacement: { latitude: 33.5, longitude: -7.6, ...e } }; }).modele;

    it("un site rattaché sans nord ni altitude est « non évalué » ; 0 est une valeur", () => {
      expect(etats(modeleVide(), etatDuSite(site(null, null), null))).toMatchObject({ rattache: "present", parcelle: "absent", nord: "non-evaluable", altitude: "non-evaluable" });
      expect(etats(modeleVide(), etatDuSite(site(0, 0), null))).toMatchObject({ nord: "present", altitude: "present" });
    });

    it("le 0° laissé par l'ouverture d'un site sans nord n'est pas un nord ; un 0° déclaré l'est", () => {
      const sans = etatDuSite(site(null, null), null);
      expect(etats(situe({ nord: 0 }), sans)["nord"]).toBe("non-evaluable");
      expect(etats(situe({ nord: 0, nordStatut: "declaree" }), sans)["nord"]).toBe("present");
      expect(etats(situe({ nord: 0 }), etatDuSite(site(0, null), null))["nord"]).toBe("present");
      expect(etats(situe({ nord: 12, altitude: 0 }), null)).toMatchObject({ nord: "present", altitude: "present" });
    });

    it("le ±0,00 du projet vaut altitude, avec ou sans site ; sans lui ni site, rien n'est lu", () => {
      expect(etatDuSite(null, null)).toBeNull();
      expect(etats(modeleVide(), etatDuSite(null, 0))).toMatchObject({ rattache: "absent", parcelle: "non-evaluable", nord: "non-evaluable", altitude: "present" });
      expect(etats(modeleVide(), etatDuSite(site(null, null), 42.84))["altitude"]).toBe("present");
      expect(constaterCritere(modeleVide(), "parcelle", etatDuSite(null, 0))).toBe("non-evaluable");
    });

    it("une valeur non saisie manque à la pièce : elle ne la rend pas complète", () => {
      const lu = lireReglesPieces(fichier, "regles.json");
      if (!("regles" in lu)) throw new Error(lu.erreur);
      const [pc1] = evaluerPieces(poserReglesPieces(modeleVide(), lu.regles).modele, etatDuSite(site(null, null), null))!;
      expect([pc1!.presents, pc1!.evaluables, pc1!.attendus[0]!.etat]).toEqual([0, 2, "non-evalue"]);
    });
  });
});

describe("F06, lot 2 : bouts ouverts et écarts du fond DAO", () => {
  // Carré de 4 m ouvert : le côté gauche s'arrête 12 mm avant le coin (écart) ; un trait isolé en dépasse (bout ouvert).
  const v = (x: number, y: number) => v3(x, y, 0);
  const ouvert = (): Modele =>
    ajouterSegments(modeleVide(), [
      [v(0, 0.012), v(0, 4)],
      [v(0, 4), v(4, 4)],
      [v(4, 4), v(4, 0)],
      [v(4, 0), v(0.0, 0.0)],
      [v(4, 0), v(5, -1)],
    ]).modele;
  const o = { aplatir: true, souder: 0.005, faces: true } as const;

  it("relève un écart entre la tolérance et 10 fois elle, et un bout ouvert, sans rien modifier", () => {
    const m = ouvert();
    const pts = pointsFondDao(m, o);
    expect(pts.map((p) => p.genre).sort()).toEqual(["bout-ouvert", "ecart"]);
    const ecart = pts.find((p) => p.genre === "ecart")!;
    expect(ecart.valeur).toBeCloseTo(0.012, 9);
    expect(ecart.position.y).toBeCloseTo(0.006, 9);
    expect(pts.find((p) => p.genre === "bout-ouvert")!.position).toEqual(v(5, -1));
    expect(Object.keys(m.racine.faces)).toHaveLength(0);
  });

  it("un écart dans la tolérance n'est pas relevé (la préparation le soude) ; au-delà de 10 fois, c'est un bout ouvert", () => {
    expect(pointsFondDao(ouvert(), { ...o, souder: 0.02 }).filter((p) => p.genre === "ecart")).toHaveLength(0);
    const loin = pointsFondDao(ouvert(), { ...o, souder: 0.001 });
    expect(loin.filter((p) => p.genre === "ecart")).toHaveLength(0);
    expect(loin.filter((p) => p.genre === "bout-ouvert")).toHaveLength(3);
  });

  it("avec des arêtes choisies, seules leurs extrémités sont relevées", () => {
    const m = ouvert();
    const isole = Object.values(m.racine.aretes).find((a) => [a.a, a.b].some((s) => m.racine.sommets[s]!.position.x === 5))!;
    expect(pointsFondDao(m, { ...o, aretes: [isole.id] }).map((p) => p.genre)).toEqual(["bout-ouvert"]);
  });

  it("souder un écart réunit ses deux extrémités au milieu, en un pas, et ferme la face", () => {
    const m = ouvert();
    const ecart = pointsFondDao(m, o).find((p) => p.genre === "ecart")!;
    const r = souderEcartFondDao(m, ecart, o);
    expect(Object.keys(r.modele.racine.faces)).toHaveLength(1);
    const ps = Object.values(r.modele.racine.sommets).map((s) => s.position);
    expect(ps.some((p) => Math.abs(p.x) < 1e-12 && Math.abs(p.y - 0.006) < 1e-12)).toBe(true);
    expect(ps.some((p) => p.x === 0 && (p.y === 0 || p.y === 0.012))).toBe(false);
    expect(pointsFondDao(r.modele, o).map((p) => p.genre)).toEqual(["bout-ouvert"]);
    expect(Object.keys(souderEcartFondDao(m, ecart, { faces: false }).modele.racine.faces)).toHaveLength(0);
    const bout = pointsFondDao(m, o).find((p) => p.genre === "bout-ouvert")!;
    expect(() => souderEcartFondDao(m, bout, o)).toThrow(RangeError);
  });

  it("dans un import ouvert, les positions sont rendues dans le monde", () => {
    const m0 = ouvert();
    const gr = grouper(m0, [...Object.keys(m0.racine.aretes)]);
    const pts = pointsFondDao(gr.modele, o, gr.occurrence);
    expect(pts).toHaveLength(2);
  });

  it("la soudure par grille donne le même résultat sur un import de quelques milliers de traits", () => {
    const segs: [Vec3, Vec3][] = [];
    for (let i = 0; i < 2000; i++) segs.push([v(i * 0.1, 0), v(i * 0.1 + 0.0997, 0.0002)]);
    const m = ajouterSegments(modeleVide(), segs).modele;
    const t0 = Date.now();
    const r = preparerFondDao(m, { aplatir: true, souder: 0.005, faces: false });
    expect(Date.now() - t0).toBeLessThan(20000);
    expect(r.bilan.soudures).toBe(1999);
    // Délai du test aligné sur la borne mesurée ci-dessus (20 s) : la construction des 2 000 traits dépasse à elle seule
    // les 5 s par défaut sur un runner chargé (CI de #622, 5,7 s).
  }, 30000);
});

it("relevé du dessin : un objet recopié dans une variante n'est pas un double, un défaut de A n'est pas reproché à la base (X-372)", () => {
  const ok = <T extends { ok: boolean }>(r: T): Extract<T, { ok: true }> => { if (!r.ok) throw new Error(JSON.stringify(r)); return r as Extract<T, { ok: true }>; };
  const m0 = boite(modeleVide(), 0, 4), objet = grouper(m0, [...Object.keys(m0.racine.faces), ...Object.keys(m0.racine.aretes)]);
  const genres = (m: Modele) => releverDefauts(m).map((d) => d.genre);
  expect(genres(objet.modele)).toEqual(["sans-balise"]);
  const enA = ok(recopierDansVariante(ok(creerVariante(objet.modele, "A")).modele, [objet.occurrence])).modele;
  expect(genres(enA)).toEqual(["sans-balise"]);
  const v = (x: number, y: number) => v3(x, y, 0);
  const penche = suivreVariante(enA, ajouterSegments(enA, [[v(20, 0), v(24, 0)], [v(20, 0), v(20.01, 4)]]).modele);
  expect(genres(penche)).toContain("hors-objet");
  const enBase = ok(activerVariante(penche, null)).modele;
  expect(genres(enBase)).toEqual(["sans-balise"]);
});
