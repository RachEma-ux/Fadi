/** Famille F17 « Analyses », lot 5 : ombre ajoutée sur les voisins, avant et après projet (moteur du lot 3 réutilisé). */
import { describe, expect, it } from "vitest";
import { MAX_POINTS_ANALYSE, PALETTE_ANALYSE } from "./analyse-solaire.js";
import { ensoleillement } from "./ensoleillement.js";
import { type Id, type Modele, ajouterRectangle, grouper, modeleVide, pousserTirer } from "./geometrie-libre.js";
import { type DemandeOmbreVoisins, HYPOTHESES_OMBRE_VOISINS, calculerOmbreVoisins, classesOmbreAjoutee, comparerSeuilVoisins, facesVoisins, ombreVoisins } from "./ombre-voisins.js";
import { maillagesPlanche } from "./representation.js";
import { positionSoleil } from "./soleil-l5.js";
import { v3 } from "./vecteur.js";

const LIEU = { annee: 2026, latitude: 46.2, longitude: 6.15, nord: 0 };
const JOUR = (mois: number, jour: number, pasMinutes = 10) => ({ du: { mois, jour }, au: { mois, jour }, pasJours: 1, de: 0, a: 24, pasMinutes });
const RAD = Math.PI / 180;

/** Pose une boîte (x0, y0, largeur, profondeur, hauteur) et la groupe : rend le modèle et l'occurrence. */
function poserBoite(m: Modele, x0: number, y0: number, a: number, b: number, h: number, nom: string): { modele: Modele; objet: Id } {
  const avant = new Set([...Object.keys(m.racine.faces), ...Object.keys(m.racine.aretes)]);
  const r = ajouterRectangle(m, v3(x0, y0, 0), v3(a, 0, 0), v3(0, b, 0)).modele;
  const f = Object.keys(r.racine.faces).find((k) => !avant.has(k)) as Id;
  const p = pousserTirer(r, f, h).modele;
  const neufs = [...Object.keys(p.racine.faces), ...Object.keys(p.racine.aretes)].filter((k) => !avant.has(k)) as Id[];
  const g = grouper(p, neufs, { nom });
  return { modele: g.modele, objet: g.occurrence };
}

/** Voisin 10 × 4 × 6 m au nord (y de 20 à 24) ; projet : tour 10 × 4 × 30 m posée au sud (y de 10 à 14) ou au nord. */
function scene(projetAuSud = true) {
  const v = poserBoite(modeleVide(), 0, 20, 10, 4, 6, "Voisin");
  const p = poserBoite(v.modele, 0, projetAuSud ? 10 : 30, 10, 4, 30, "Projet");
  return { m: p.modele, voisin: v.objet, projet: p.objet };
}

const demande = (s: ReturnType<typeof scene>, periodes = [JOUR(12, 21)]): DemandeOmbreVoisins => ({
  voisins: facesVoisins(s.m, { objets: new Set([s.voisin]) }),
  projet: new Set([s.projet]),
  maillages: maillagesPlanche(s.m),
  pas: 2,
  periodes,
  lieu: LIEU,
});


describe("F17, lot 5 — ombre ajoutée sur les voisins", () => {
  it("faces voisines désignées par objet : toutes sauf celle tournée vers le bas ; par face : celles choisies", () => {
    const s = scene();
    const fs = facesVoisins(s.m, { objets: new Set([s.voisin]) });
    expect(fs).toHaveLength(5);
    expect(fs.every((f) => f.chemin[0] === s.voisin && f.normale.z > -0.999)).toBe(true);
    expect(facesVoisins(s.m, { faces: new Set([fs[0]!.cle]) })).toHaveLength(1);
  });

  it("tour au sud, 21 décembre : la façade sud du voisin perd du soleil sur toute son aire ; la façade nord rien", () => {
    const s = scene();
    const r = ombreVoisins(demande(s));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const p = r.resultat.periodes[0]!;
    const i = demande(s).voisins.findIndex((f) => f.normale.y < -0.99);
    const j = demande(s).voisins.findIndex((f) => f.normale.y > 0.99);
    const fs = p.faces[i]!;
    // Avant : façade sud dégagée, le soleil d'hiver reste devant elle du lever au coucher → durée du jour (à la main).
    const d = positionSoleil({ annee: 2026, mois: 12, jour: 21, heure: 12, latitude: 46.2 }).declinaison * RAD;
    const duree = (2 * Math.acos(-Math.tan(46.2 * RAD) * Math.tan(d))) / RAD / 15;
    expect(Math.abs(fs.avant - duree)).toBeLessThan(0.2);
    expect(fs.apres).toBeLessThan(fs.avant);
    expect(fs.ajoutee).toBeGreaterThan(2);
    expect(fs.ajoutee).toBeCloseTo(fs.avant - fs.apres, 9);
    expect(fs.aireOmbreAjoutee).toBeCloseTo(fs.aire, 6);
    expect(p.faces[j]!.ajoutee).toBe(0);
    expect(p.faces[j]!.aireOmbreAjoutee).toBe(0);
    expect(p.aireOmbreAjoutee).toBeGreaterThanOrEqual(fs.aire - 1e-6);
    expect(p.ajoutee.flat().every((v) => v >= 0)).toBe(true);
    expect(r.resultat.conformite).toBe("non-evaluee");
    expect(r.resultat.hypotheses).toBe(HYPOTHESES_OMBRE_VOISINS);
    expect(r.resultat.projet).toEqual([s.projet]);
  });

  it("contrôle négatif : la même tour posée au nord n'ajoute aucune ombre en hiver", () => {
    const r = ombreVoisins(demande(scene(false)));
    expect(r.ok && r.resultat.periodes[0]!.aireOmbreAjoutee).toBe(0);
  });

  it("aucun second moteur : avant et après sont exactement le lot 3 sans puis avec les maillages du projet", () => {
    const s = scene();
    const d = demande(s);
    const r = ombreVoisins(d);
    if (!r.ok) throw new Error(r.refus);
    const sans = ensoleillement({ faces: d.voisins, maillages: d.maillages.filter((x) => x.id !== s.projet), pas: d.pas, periode: d.periodes[0]!, lieu: LIEU });
    const avec = ensoleillement({ faces: d.voisins, maillages: d.maillages, pas: d.pas, periode: d.periodes[0]!, lieu: LIEU });
    expect(sans.ok && sans.resultat.valeurs).toEqual(r.resultat.periodes[0]!.avant.valeurs);
    expect(avec.ok && avec.resultat.valeurs).toEqual(r.resultat.periodes[0]!.apres.valeurs);
  });

  it("plusieurs dates : un résultat par période ; avancement sur les deux passes de chaque période, résultat à la fin", () => {
    const s = scene();
    const g = calculerOmbreVoisins(demande(s, [JOUR(3, 21, 30), JOUR(12, 21, 30)]));
    let dernier = { faits: 0, total: 0 };
    for (;;) {
      const x = g.next();
      if (x.done) {
        expect(x.value.ok && x.value.resultat.periodes).toHaveLength(2);
        break;
      }
      expect(x.value.faits).toBeGreaterThan(dernier.faits);
      dernier = x.value;
    }
    expect(dernier.faits).toBe(dernier.total);
    expect(dernier.total % 4).toBe(0);
  });

  it("carte de différence : légende commune (cinq classes, palette du socle) en heures par jour, zéro hors classes", () => {
    const r = ombreVoisins(demande(scene()));
    if (!r.ok) throw new Error(r.refus);
    const p = r.resultat.periodes[0]!;
    const c = classesOmbreAjoutee(p)!;
    expect(c.compte).toHaveLength(PALETTE_ANALYSE.length);
    // Classes posées sur les seuls points qui perdent du soleil : les autres sont « sans ombre ajoutée ».
    expect(c.min).toBeGreaterThan(0);
    expect(c.max).toBeLessThanOrEqual(24);
    expect(c.compte.reduce((a, b) => a + b, 0)).toBe(p.ajoutee.flat().filter((v) => v > 0).length);
    expect(p.ajoutee.flat().some((v) => v === 0)).toBe(true);
    const nord = ombreVoisins(demande(scene(false)));
    expect(nord.ok && classesOmbreAjoutee(nord.resultat.periodes[0]!)).toBeNull();
  });

  it("seuil : comparé seulement avec sa source, sur l'état après, jamais « conforme »", () => {
    const r = ombreVoisins(demande(scene()));
    if (!r.ok) throw new Error(r.refus);
    const p = r.resultat.periodes[0]!;
    expect(comparerSeuilVoisins(p, { heuresParJour: 2, source: "  " })).toEqual({ ok: false, refus: "source" });
    const c = comparerSeuilVoisins(p, { heuresParJour: 2, source: "Règlement saisi par l'utilisateur, art. 1" });
    expect(c.ok && c.comparaison.statut).toBe("comparaison-seuil-saisi");
    expect(c.ok && c.comparaison.faces).toHaveLength(p.faces.length);
  });

  it("refus motivés : Emplacement, voisins, projet, chevauchement, périodes, plafonds de points et d'instants", () => {
    const s = scene();
    const d = demande(s);
    expect(ombreVoisins({ ...d, lieu: null })).toEqual({ ok: false, refus: "emplacement" });
    expect(ombreVoisins({ ...d, voisins: [] })).toEqual({ ok: false, refus: "voisins" });
    expect(ombreVoisins({ ...d, projet: new Set() })).toEqual({ ok: false, refus: "projet" });
    expect(ombreVoisins({ ...d, projet: new Set(["inconnu"]) })).toEqual({ ok: false, refus: "projet" });
    expect(ombreVoisins({ ...d, projet: new Set([s.voisin]) })).toEqual({ ok: false, refus: "chevauchement" });
    expect(ombreVoisins({ ...d, periodes: [] })).toEqual({ ok: false, refus: "periodes" });
    expect(ombreVoisins({ ...d, periodes: [{ ...JOUR(6, 21), de: 18, a: 8 }] })).toEqual({ ok: false, refus: "heures" });
    const trop = ombreVoisins({ ...d, pas: 0.1 });
    expect(!trop.ok && trop.refus).toBe("trop");
    expect(!trop.ok && (trop.total ?? 0) > MAX_POINTS_ANALYSE).toBe(true);
    // Chaque période passe seule le plafond d'instants (8 760 instants), leur somme non (26 280 > 20 000).
    const an = { du: { mois: 1, jour: 1 }, au: { mois: 12, jour: 31 }, pasJours: 1, de: 0, a: 24, pasMinutes: 60 };
    expect(ombreVoisins({ ...d, periodes: [an, an, an] })).toEqual({ ok: false, refus: "trop" });
  });
});
