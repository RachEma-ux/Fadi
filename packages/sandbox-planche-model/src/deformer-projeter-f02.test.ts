/**
 * F02, lot 5 (point 85, 30 novembre 2026) : « Projeter sur une face » (groupe d'arêtes ou arêtes dans la face, direction
 * perpendiculaire ou de la vue, coupe au bord) et « Déformer » (effiler droit / en S / renflé, tordre, cisailler, tranches,
 * point fixe, objets et composants), refus motivés.
 */
import { describe, expect, it } from "vitest";
import { type Id, type Modele, ajouterFaceContour, ajouterRectangle, ajouterSegments, contexte, estSolide, grouper, modeleVide, volume } from "./geometrie-libre.js";
import {
  ERREUR_DEFORMER_ECHELLE,
  ERREUR_DEFORMER_RIEN,
  ERREUR_DEFORMER_VALEUR,
  ERREUR_DEFORMER_EPAISSEUR,
  ERREUR_DEFORMER_TRANCHES,
  type ReglagesDeformer,
  axeParDefaut,
  deformer,
  partProfil,
} from "./deformer-f02.js";
import { ERREUR_PROJETER_PARALLELE, ERREUR_PROJETER_RIEN, ERREUR_PROJETER_SELECTION, projeterSurFace } from "./projeter-face-f02.js";
import { appuiVers, boite, clicVers, echap, glisserVers, partie, relacheVers, saisie, touche } from "./outils/essais-modification.js";
import { machineDeformer } from "./outils/deformer.js";
import { machineProjeterFace } from "./outils/projeter-face.js";
import type { ContexteOutil } from "./outils/machine.js";
import { entreeOutil } from "./registre-sandbox.js";
import { type Vec3, v3 } from "./vecteur.js";

const tous = (m: Modele): Id[] => {
  const c = contexte(m);
  return [...Object.keys(c.faces), ...Object.keys(c.aretes), ...Object.keys(c.occurrences)];
};
const sommets = (m: Modele): Vec3[] => Object.values(contexte(m).sommets).map((s) => s.position);
const pres = (ps: Vec3[], p: Vec3, tol = 1e-9) => ps.some((q) => Math.abs(q.x - p.x) + Math.abs(q.y - p.y) + Math.abs(q.z - p.z) < tol);
function volumeTotal(m: Modele): number | null {
  const c = contexte(m);
  const g = grouper(m, [...Object.keys(c.faces), ...Object.keys(c.aretes)]);
  return estSolide(g.modele, g.occurrence) ? volume(g.modele, g.occurrence) : null;
}
const R = (r: Partial<ReglagesDeformer>): ReglagesDeformer => ({ mode: "effiler", profil: "droit", axe: "z", glissement: "x", valeur: 0.5, tranches: 12, ...r });

describe("F02 lot 5 — Projeter sur une face", () => {
  /** Pan de toit 4 × 3 en pente (26,6°) et un contour 1,6 × 1 au-dessus, à z = 3. */
  function scene(): { m: Modele; pan: Id; contour: Id[] } {
    let m = ajouterFaceContour(modeleVide(), [v3(0, 0, 0), v3(4, 0, 0), v3(4, 3, 1.5), v3(0, 3, 1.5)], v3(0, -1.5, 3)).modele;
    const pan = Object.keys(contexte(m).faces)[0]!;
    const r = ajouterSegments(m, [[v3(1.2, 1, 3), v3(2.8, 1, 3)], [v3(2.8, 1, 3), v3(2.8, 2, 3)], [v3(2.8, 2, 3), v3(1.2, 2, 3)], [v3(1.2, 2, 3), v3(1.2, 1, 3)]]);
    m = r.modele;
    const c = contexte(m);
    const contour = Object.values(c.aretes).filter((a) => c.sommets[a.a]!.position.z > 2.9).map((a) => a.id);
    return { m, pan, contour };
  }

  it("perpendiculaire, en groupe : 4 arêtes posées sur le pan dans un groupe, le pan intact, un pas", () => {
    const { m, pan, contour } = scene();
    const r = projeterSurFace(m, contour, pan, { direction: "face", resultat: "groupe" });
    expect(r.extra.projetees).toBe(4);
    expect(r.extra.coupees).toBe(0);
    expect(r.extra.aire).toBeCloseTo(4 * Math.hypot(3, 1.5), 9);
    expect(r.extra.pente).toBeCloseTo((Math.atan(0.5) * 180) / Math.PI, 9);
    const c = contexte(r.modele);
    // Le pan reste tel quel (le contour du dessus, fermé, porte sa propre face).
    expect(Object.keys(c.faces)).toEqual(Object.keys(contexte(m).faces));
    expect(c.faces[pan]).toEqual(contexte(m).faces[pan]);
    const occ = c.occurrences[r.extra.occurrence!]!;
    const def = r.modele.definitions[occ.definition]!;
    expect(Object.keys(def.contenu.aretes)).toHaveLength(4);
    // Groupe d'arêtes seulement : le contour fermé ne porte pas de face (relecture Codex, #639).
    expect(Object.keys(def.contenu.faces)).toHaveLength(0);
    // Chaque point est sur le plan du pan : -y/√5 + 2z/√5 = 0.
    for (const s of Object.values(def.contenu.sommets)) expect(-s.position.y + 2 * s.position.z).toBeCloseTo(0, 9);
  });

  it("arêtes posées le long du bord de la face : gardées toutes les quatre (relecture Codex, #639)", () => {
    let m = ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(2, 0, 0), v3(0, 2, 0)).modele;
    const sol = Object.keys(contexte(m).faces)[0]!;
    m = ajouterSegments(m, [[v3(0, 0, 1), v3(2, 0, 1)], [v3(2, 0, 1), v3(2, 2, 1)], [v3(2, 2, 1), v3(0, 2, 1)], [v3(0, 2, 1), v3(0, 0, 1)]]).modele;
    const c = contexte(m);
    const carre = Object.values(c.aretes).filter((x) => c.sommets[x.a]!.position.z > 0.5).map((x) => x.id);
    const r = projeterSurFace(m, carre, sol, { direction: "face", resultat: "groupe" });
    expect(r.extra.projetees).toBe(4);
    expect(r.extra.coupees).toBe(0);
  });

  it("dans la face : les arêtes découpent le pan (2 faces)", () => {
    const { m, pan, contour } = scene();
    const r = projeterSurFace(m, contour, pan, { direction: "face", resultat: "dans" });
    expect(Object.keys(contexte(r.modele).faces)).toHaveLength(Object.keys(contexte(m).faces).length + 1);
  });

  it("direction de la vue (verticale) : les points tombent à la verticale ; une arête qui sort est coupée au bord", () => {
    const { m, pan } = scene();
    const m2 = ajouterSegments(m, [[v3(3, 2, 3), v3(6, 2, 3)]]).modele;
    const c = contexte(m2);
    const longue = Object.values(c.aretes).find((a) => c.sommets[a.b]!.position.x > 5 || c.sommets[a.a]!.position.x > 5)!.id;
    const r = projeterSurFace(m2, [longue], pan, { direction: "vue", vue: v3(0, 0, -1), resultat: "groupe" });
    expect(r.extra.coupees).toBe(1);
    const def = r.modele.definitions[contexte(r.modele).occurrences[r.extra.occurrence!]!.definition]!;
    const ps = Object.values(def.contenu.sommets).map((s) => s.position);
    expect(pres(ps, v3(3, 2, 1))).toBe(true);
    expect(pres(ps, v3(4, 2, 1))).toBe(true);
  });

  it("refus motivés : rien de sélectionné, vue parallèle à la face, rien ne tombe sur la face", () => {
    const { m, pan, contour } = scene();
    expect(() => projeterSurFace(m, [], pan, { direction: "face", resultat: "groupe" })).toThrow(ERREUR_PROJETER_SELECTION);
    expect(() => projeterSurFace(m, contour, pan, { direction: "vue", vue: v3(1, 0, 0), resultat: "groupe" })).toThrow(ERREUR_PROJETER_PARALLELE);
    const loin = ajouterSegments(m, [[v3(10, 10, 5), v3(11, 10, 5)]]).modele;
    const c = contexte(loin);
    const a = Object.values(c.aretes).find((x) => c.sommets[x.a]!.position.x > 9)!.id;
    expect(() => projeterSurFace(loin, [a], pan, { direction: "face", resultat: "groupe" })).toThrow(ERREUR_PROJETER_RIEN);
  });
});

describe("F02 lot 5 — Déformer", () => {
  it("axe par défaut : le plus long de la boîte ; profils : droit, en S, renflé", () => {
    expect(axeParDefaut(boite(1, 1, 3), tous(boite(1, 1, 3)))).toBe("z");
    expect(axeParDefaut(boite(4, 1, 1), tous(boite(4, 1, 1)))).toBe("x");
    expect(partProfil("droit", 0.5)).toBe(0.5);
    expect(partProfil("s", 0.5)).toBe(0.5);
    expect(partProfil("s", 0.25)).toBeCloseTo(0.15625, 12);
    expect(partProfil("renfle", 0.5)).toBe(0.75);
  });

  it("effiler droit à 50 % : le dessus d'une boîte 1 × 1 × 3 devient 0,5 × 0,5, centré, sans tranche ; solide fermé", () => {
    const m = boite(1, 1, 3);
    const r = deformer(m, tous(m), R({}));
    const ps = sommets(r.modele);
    expect(pres(ps, v3(0.25, 0.25, 3))).toBe(true);
    expect(pres(ps, v3(0.75, 0.75, 3))).toBe(true);
    expect(pres(ps, v3(0, 0, 0))).toBe(true);
    expect(r.extra.tranches).toBe(1);
    expect(volumeTotal(r.modele)).toBeCloseTo((3 / 3) * (1 + 0.25 + 0.5), 9);
  });

  it("effiler en S : 12 tranches, arêtes de coupe adoucies, échelle 50 % au sommet", () => {
    const m = boite(1, 1, 3);
    const r = deformer(m, tous(m), R({ profil: "s" }));
    expect(r.extra.tranches).toBe(12);
    const c = contexte(r.modele);
    expect(Object.values(c.aretes).filter((a) => a.adoucie).length).toBe(11 * 4);
    expect(pres(sommets(r.modele), v3(0.25, 0.25, 3))).toBe(true);
    expect(volumeTotal(r.modele)).not.toBeNull();
  });

  it("tordre de 90° : le dessus a tourné d'un quart de tour autour de l'axe, 12 tranches", () => {
    const m = boite(1, 1, 3);
    const r = deformer(m, tous(m), R({ mode: "tordre", valeur: 90 }));
    const ps = sommets(r.modele);
    // (0 ; 0 ; 3) → autour de (0,5 ; 0,5) de 90° : (1 ; 0 ; 3).
    expect(pres(ps, v3(1, 0, 3), 1e-9)).toBe(true);
    expect(pres(ps, v3(0, 0, 0))).toBe(true);
    expect(r.extra.tranches).toBe(12);
  });

  it("cisailler de 0,60 m selon le rouge : l'extrémité glisse, le bas reste ; volume conservé", () => {
    const m = boite(1, 1, 3);
    const r = deformer(m, tous(m), R({ mode: "cisailler", valeur: 0.6, glissement: "x" }));
    const ps = sommets(r.modele);
    expect(pres(ps, v3(0.6, 0, 3))).toBe(true);
    expect(pres(ps, v3(1.6, 1, 3))).toBe(true);
    expect(volumeTotal(r.modele)).toBeCloseTo(3, 9);
  });

  it("point fixe au sommet : c'est le bas qui s'effile", () => {
    const m = boite(1, 1, 3);
    const r = deformer(m, tous(m), R({ pointFixe: v3(0.5, 0.5, 3) }));
    const ps = sommets(r.modele);
    expect(pres(ps, v3(0, 0, 3))).toBe(true);
    expect(pres(ps, v3(0.25, 0.25, 0))).toBe(true);
  });

  it("groupe : sa définition est déformée (toutes ses occurrences)", () => {
    const b = boite(1, 1, 3);
    const g = grouper(b, tous(b));
    const r = deformer(g.modele, [g.occurrence], R({}));
    const def = r.modele.definitions[g.definition]!;
    const ps = Object.values(def.contenu.sommets).map((s) => s.position);
    expect(pres(ps, v3(0.25, 0.25, 3))).toBe(true);
  });

  it("groupe imbriqué : la géométrie du groupe intérieur est aussi tranchée (relecture Codex, #639)", () => {
    const b = boite(1, 1, 3);
    const g1 = grouper(b, tous(b));
    const g2 = grouper(g1.modele, [g1.occurrence]);
    const r = deformer(g2.modele, [g2.occurrence], R({ mode: "tordre", valeur: 90 }));
    const def = r.modele.definitions[g1.definition]!;
    expect(Object.keys(def.contenu.sommets)).toHaveLength(52);
    expect(pres(Object.values(def.contenu.sommets).map((x) => x.position), v3(1, 0, 3), 1e-9)).toBe(true);
  });

  it("refus motivés : échelle nulle, sans épaisseur le long de l'axe, tranches hors de 1 à 512 — rien n'est modifié", () => {
    const m = boite(1, 1, 3);
    expect(() => deformer(m, tous(m), R({ valeur: 0 }))).toThrow(ERREUR_DEFORMER_ECHELLE);
    const plat = ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(1, 0, 0), v3(0, 1, 0)).modele;
    expect(() => deformer(plat, tous(plat), R({}))).toThrow(ERREUR_DEFORMER_EPAISSEUR("z"));
    expect(ERREUR_DEFORMER_EPAISSEUR("z")).toBe("Déformer : l'objet n'a pas d'épaisseur le long de l'axe choisi (bleu). Choisissez un autre axe.");
    expect(() => deformer(m, tous(m), R({ mode: "tordre", valeur: 30, tranches: 0 }))).toThrow(ERREUR_DEFORMER_TRANCHES);
  });
});

describe("F02 lot 5 — outils", () => {
  it("Projeter sur une face (Maj+Q, S) : clic sur le pan, aperçu, Entrée : un pas, le groupe est sélectionné ; Échap quitte", () => {
    expect(entreeOutil("projeter-face").raccourci).toBe("Ctrl+Maj+Espace, Maj+Q, S");
    expect(entreeOutil("projeter-face").pictogramme).toMatchObject({ source: "fadi", nom: "projeter-face" });
    let m = ajouterFaceContour(modeleVide(), [v3(0, 0, 0), v3(4, 0, 0), v3(4, 3, 1.5), v3(0, 3, 1.5)], v3(0, -1.5, 3)).modele;
    m = ajouterSegments(m, [[v3(1.2, 1, 3), v3(2.8, 1, 3)], [v3(2.8, 1, 3), v3(2.8, 2, 3)], [v3(2.8, 2, 3), v3(1.2, 2, 3)], [v3(1.2, 2, 3), v3(1.2, 1, 3)]]).modele;
    const c = contexte(m);
    const contour = Object.values(c.aretes).filter((a) => c.sommets[a.a]!.position.z > 2.9).map((a) => a.id);
    expect(partie(machineProjeterFace, m, [], ",").vue().consigne).toBe(ERREUR_PROJETER_SELECTION);
    const p = partie(machineProjeterFace, m, contour, ",");
    expect(p.vue().consigne).toBe("Projeter sur une face : cliquez la face cible ; aperçu en bleu. Entrée ou Projeter : appliquer.");
    p.jouer(clicVers(v3(0.5, 0.5, 0.25)));
    const v = p.vue();
    expect(v.projeterFace).toMatchObject({ direction: "face", resultat: "groupe", faceChoisie: true, projetees: 4, coupees: 0, pret: true });
    expect(v.apercu.pointilles).toHaveLength(4);
    p.jouer(touche("Entree"));
    expect(p.operations).toEqual(["Projeter sur une face"]);
    expect(Object.keys(contexte(p.modele).occurrences)).toEqual(p.selection);
    expect(p.vue().note).toBe("Projeter sur une face : 4 arête(s) projetée(s), 0 coupée(s) au bord.");
    p.jouer(echap);
    expect(machineProjeterFace.traiter(p.etat, echap, p.ctx()).outilPrecedent).toBe(true);
  });

  it("Déformer (Maj+Q, D) : effiler à 50 % par Mesures, un pas ; tordre au panneau : 12 tranches", () => {
    expect(entreeOutil("deformer").raccourci).toBe("Ctrl+Maj+Espace, Maj+Q, D");
    const m = boite(1, 1, 3);
    expect(partie(machineDeformer, m, [], ",").vue().consigne).toBe(ERREUR_DEFORMER_RIEN);
    const p = partie(machineDeformer, m, tous(m), ",");
    expect(p.vue().consigne).toBe("Déformer : effiler selon bleu (Z), point fixe en bas ; glissez la poignée ou tapez l'échelle (%). Entrée : appliquer.");
    expect(p.vue().deformer).toMatchObject({ mode: "effiler", axe: "z", axeParDefaut: true, glissement: "x", tranches: "12", tranchesEffectives: 1, pret: false });
    expect(p.vue().references).toHaveLength(1);
    p.jouer(saisie("50 %"));
    expect(p.operations).toEqual(["Déformer"]);
    expect(pres(sommets(p.modele), v3(0.25, 0.25, 3))).toBe(true);
    const q = partie(machineDeformer, boite(1, 1, 3), tous(boite(1, 1, 3)), ",");
    q.configurer("mode", "tordre").configurer("valeur", "90");
    expect(q.vue().deformer).toMatchObject({ mode: "tordre", tranchesEffectives: 12, pret: true });
    expect(q.vue().apercu.pointilles!.length).toBeGreaterThan(40);
    q.configurer("tranches", "0");
    expect(q.vue().consigne).toBe(ERREUR_DEFORMER_TRANCHES);
  });

  it("Déformer : poignée glissée (50 %), puis clic pour le point fixe ; refus nommé d'une valeur illisible", () => {
    const m = boite(1, 1, 3);
    const p = partie(machineDeformer, m, tous(m), ".");
    const ctx = (): ContexteOutil => ({ ...p.ctx(), projeterEcran: (q) => ({ x: q.x * 100, y: q.y * 100 }) });
    // Poignée : bout de l'axe (z = 3), au bord de la boîte le long du rouge : (1 ; 0,5 ; 3).
    let e = machineDeformer.traiter(p.etat, appuiVers(v3(1, 0.5, 3), undefined, { x: 100, y: 50 }), ctx()).etat;
    expect(e.glisse).toBe(true);
    e = machineDeformer.traiter(e, glisserVers(v3(0.75, 0.5, 3), undefined, { x: 75, y: 50 }), ctx()).etat;
    expect(e.valeurs.effiler).toBe("50 %");
    e = machineDeformer.traiter(e, relacheVers(v3(0.75, 0.5, 3), undefined, { x: 75, y: 50 }), ctx()).etat;
    e = machineDeformer.traiter(e, clicVers(v3(0.75, 0.5, 3)), ctx()).etat;
    expect(e.pointFixe).toBeNull();
    e = machineDeformer.traiter(e, clicVers(v3(0.5, 0.5, 3)), ctx()).etat;
    expect(e.pointFixe).not.toBeNull();
    p.etat = e;
    expect(p.vue().deformer?.pointFixeClique).toBe(true);
    p.jouer(saisie("abc"));
    expect(p.vue().erreur).toBe(ERREUR_DEFORMER_VALEUR);
    expect(p.operations).toEqual([]);
  });
});
