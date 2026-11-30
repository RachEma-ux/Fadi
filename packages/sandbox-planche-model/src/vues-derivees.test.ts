/**
 * (C2, volet D, D3a) Vues dérivées : plan d'étage par niveau (D7-F11-016), hauteurs locales (D7-S-003), sections
 * ouvertes signalées (D7-F11-003), objet selon l'échelle (D7-F11-065).
 */
import { describe, expect, it } from "vitest";
import { modifierBalise } from "./balises-l4.js";
import { lireModelePlanche } from "./delta.js";
import { ajouterFenetre, composerFeuille, creerFeuille, modifierFenetre, svgFeuille } from "./feuilles.js";
import { type Id, type Modele, ajouterRectangle, modeleVide, modifierAnnotations, pousserTirer } from "./geometrie-libre.js";
import { controlerLisibilite } from "./lisibilite.js";
import { ajouterNiveau } from "./niveaux.js";
import { DESSUS_DEFAUT, baliseCacheeALEchelle, estPlanEtageVue, estZoneCoupe, hauteurCoupe, omettreDetails, projeterPlanEtage, verifierPlanEtage } from "./vues-derivees.js";
import { v3 } from "./vecteur.js";

const L = { projet: "Projet", phase: "Phase", titre: "Titre", date: "Date", numero: "N°", indice: "Indice", echelles: "Échelles", vueDessus: "Vue de dessus" };

/** Boîte posée en (x0, y0, z0), dimensions l × p × h. */
function boite(m: Modele, x0: number, y0: number, z0: number, l: number, p: number, h: number): Modele {
  const avant = new Set(Object.keys(m.racine.faces));
  const sol = ajouterRectangle(m, v3(x0, y0, z0), v3(l, 0, 0), v3(0, p, 0)).modele;
  const f = Object.keys(sol.racine.faces).find((k) => !avant.has(k)) as Id;
  return pousserTirer(sol, f, sol.racine.faces[f]!.normale.z > 0 ? h : -h).modele;
}

/** Mur 4 × 0,2 × 3 m, étagère haute 1 × 0,3 m entre 2,0 et 2,3 m, niveau « RDC » à 0. */
function etage(): { m: Modele; niveau: Id } {
  let m = boite(modeleVide(), 0, 0, 0, 4, 0.2, 3);
  m = boite(m, 1, 2, 2, 1, 0.3, 0.3);
  const n = ajouterNiveau(m, { nom: "RDC", altitude: 0, hauteur: 3 });
  if (!n.ok) throw new Error("niveau");
  return { m: n.modele, niveau: n.id };
}

const longueur = (ts: readonly { a: { x: number; y: number }; b: { x: number; y: number } }[]) => ts.reduce((s, t) => s + Math.hypot(t.b.x - t.a.x, t.b.y - t.a.y), 0);

describe("Plan d'étage (D7-F11-016)", () => {
  it("valide ses réglages et refuse un niveau absent ou des éléments hauts sous la coupe", () => {
    const { m, niveau } = etage();
    expect(estPlanEtageVue({ niveau })).toBe(true);
    expect(estPlanEtageVue({ niveau, hauteur: 0 })).toBe(false);
    expect(estPlanEtageVue({ niveau, autre: 1 })).toBe(false);
    expect(estZoneCoupe({ contour: [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 2, y: 0 }], hauteur: 1 })).toBe(false);
    expect(verifierPlanEtage(m, { niveau: "n99" as Id })).toBe("niveau");
    expect(verifierPlanEtage(m, { niveau, dessus: 1 })).toBe("dessus");
    expect(verifierPlanEtage(m, { niveau })).toBeNull();
    expect(hauteurCoupe(m, { niveau })).toBeCloseTo(1.1);
    expect(hauteurCoupe(m, { niveau, hauteur: 1.5 })).toBe(1.5);
  });

  it("coupe le mur à la hauteur du niveau et dessine l'étagère haute en tirets jusqu'à 2,80 m", () => {
    const { m, niveau } = etage();
    const p = projeterPlanEtage(m, { niveau });
    expect(p.poches.length).toBe(1);
    const caches = p.traits.filter((t) => t.classe === "cache");
    // Étagère 1 × 0,3 : son contour vu d'en dessous, en tirets (2,6 m).
    expect(longueur(caches)).toBeCloseTo(2.6, 3);
    // Le dessus du mur coupé n'est pas redessiné en tirets.
    expect(caches.every((t) => Math.min(t.a.y, t.b.y) >= 2 - 1e-6)).toBe(true);
    // Éléments hauts jusqu'à 1,9 m : l'étagère (2,0 m) n'apparaît plus.
    expect(projeterPlanEtage(m, { niveau, dessus: 1.9 }).traits.some((t) => t.classe === "cache")).toBe(false);
    expect(DESSUS_DEFAUT).toBe(2.8);
  });

  it("une zone à hauteur locale coupe l'étagère dans son contour, le reste garde la coupe du niveau", () => {
    const { m, niveau } = etage();
    const zone = { contour: [{ x: 0.5, y: 1.5 }, { x: 2.5, y: 1.5 }, { x: 2.5, y: 3 }, { x: 0.5, y: 3 }], hauteur: 2.15 };
    const p = projeterPlanEtage(m, { niveau, zones: [zone] });
    // Le mur (hors zone) reste coupé, l'étagère (dans la zone) est coupée à 2,15 m.
    expect(p.poches.length).toBe(2);
    expect(p.traits.some((t) => t.classe === "cache")).toBe(false);
    // Un trait du mur à cheval est découpé au bord de la zone.
    const z2 = { contour: [{ x: -1, y: -1 }, { x: 2, y: -1 }, { x: 2, y: 1 }, { x: -1, y: 1 }], hauteur: 2.9 };
    const q = projeterPlanEtage(m, { niveau, zones: [z2] });
    expect(q.traits.some((t) => Math.abs(t.a.x - 2) < 1e-6 || Math.abs(t.b.x - 2) < 1e-6)).toBe(true);
  });

  it("le bord d'une zone n'apparaît qu'à l'aperçu", () => {
    const { m, niveau } = etage();
    const f = creerFeuille(m, { numero: "A1", nom: "x" });
    if (!f.ok) throw new Error("feuille");
    const zone = { contour: [{ x: 0.5, y: 1.5 }, { x: 2.5, y: 1.5 }, { x: 2.5, y: 3 }, { x: 0.5, y: 3 }], hauteur: 2.15 };
    const w = ajouterFenetre(f.modele, f.id, { scene: null, echelle: 50, coupe: null, x: 40, y: 30, nature: "plan-etage", etage: { niveau, zones: [zone] } });
    if (!w.ok) throw new Error(w.erreur);
    const c = composerFeuille(w.modele, w.modele.annotations!.feuilles![f.id]!, L);
    expect(c.zonesCoupe?.[0]?.points).toHaveLength(4);
    expect(svgFeuille(c, { zonesCoupe: true })).toContain("data-zone-coupe");
    expect(svgFeuille(c)).not.toContain("data-zone-coupe");
  });

  it("niveau absent : plan vide, jamais une coupe supposée", () => {
    const { m } = etage();
    expect(projeterPlanEtage(m, { niveau: "n9" as Id })).toEqual({ traits: [], poches: [], cadre: null });
  });
});

describe("Fenêtre « Plan d'étage » sur la feuille", () => {
  function feuille(): { m: Modele; id: Id; niveau: Id } {
    const { m, niveau } = etage();
    const f = creerFeuille(m, { numero: "A101", nom: "Plans" });
    if (!f.ok) throw new Error("feuille");
    const w = ajouterFenetre(f.modele, f.id, { scene: null, echelle: 50, coupe: null, x: 40, y: 30, nature: "plan-etage", etage: { niveau } });
    if (!w.ok) throw new Error(w.erreur);
    return { m: w.modele, id: f.id, niveau };
  }

  it("titre au nom du niveau, nature gardée par le delta, retour à la scène sans réglage restant", () => {
    const { m, id } = feuille();
    const c = composerFeuille(m, m.annotations!.feuilles![id]!, L);
    expect(c.fenetres[0]!.titre).toContain("RDC");
    const relu = lireModelePlanche(JSON.parse(JSON.stringify(m)));
    expect(relu?.annotations?.feuilles?.[id]?.fenetres[0]?.nature).toBe("plan-etage");
    const w = m.annotations!.feuilles![id]!.fenetres[0]!;
    const r = modifierFenetre(m, id, w.id, { nature: undefined, etage: undefined });
    expect(r.ok).toBe(true);
    const apres = r.ok ? r.modele.annotations!.feuilles![id]!.fenetres[0]! : w;
    expect("nature" in apres || "etage" in apres).toBe(false);
  });

  it("refuse une nature inconnue, un plan d'étage sans niveau ou avec un niveau absent", () => {
    const { m, id } = feuille();
    const w = m.annotations!.feuilles![id]!.fenetres[0]!;
    expect(modifierFenetre(m, id, w.id, { nature: "toiture" as "plan-etage" })).toEqual({ ok: false, erreur: "nature" });
    expect(modifierFenetre(m, id, w.id, { etage: undefined })).toEqual({ ok: false, erreur: "niveau" });
    expect(modifierFenetre(m, id, w.id, { etage: { niveau: "n77" as Id } })).toEqual({ ok: false, erreur: "niveau" });
    expect(modifierFenetre(m, id, w.id, { detailOmis: 9 })).toEqual({ ok: false, erreur: "detail" });
  });

  it("détail omis selon l'échelle : l'étagère (1 m) disparaît à 1:5000 sous un seuil de 0,5 mm", () => {
    const { m, id } = feuille();
    const w = m.annotations!.feuilles![id]!.fenetres[0]!;
    const caches = (mm: Modele) => composerFeuille(mm, mm.annotations!.feuilles![id]!, L).primitives.filter((p) => p.genre === "trait" && p.classe === "cache").length;
    expect(caches(m)).toBeGreaterThan(0);
    const r = modifierFenetre(m, id, w.id, { echelle: 5000, detailOmis: 0.5 });
    expect(r.ok && caches(r.modele)).toBe(0);
  });
});

describe("Sections ouvertes (D7-F11-003)", () => {
  /** Une paroi sans épaisseur (une seule face verticale) : la coupe donne un segment qui ne se ferme pas. */
  function ouverte(): { m: Modele; id: Id } {
    let m = boite(modeleVide(), 0, 0, 0, 4, 0.2, 3);
    m = ajouterRectangle(m, v3(0, 2, 0), v3(3, 0, 0), v3(0, 0, 3)).modele;
    const n = ajouterNiveau(m, { nom: "RDC", altitude: 0, hauteur: 3 });
    if (!n.ok) throw new Error("niveau");
    const f = creerFeuille(n.modele, { numero: "A101", nom: "Plans" });
    if (!f.ok) throw new Error("feuille");
    const w = ajouterFenetre(f.modele, f.id, { scene: null, echelle: 50, coupe: null, x: 40, y: 30, nature: "plan-etage", etage: { niveau: n.id } });
    if (!w.ok) throw new Error(w.erreur);
    return { m: w.modele, id: f.id };
  }

  it("ne comble jamais un contour ouvert : il est rendu à part, tracé en rouge à l'aperçu et compté au contrôle", () => {
    const { m, id } = ouverte();
    const c = composerFeuille(m, m.annotations!.feuilles![id]!, L);
    expect(c.ouvertes?.length).toBe(1);
    expect(c.primitives.filter((p) => p.genre === "poche").length).toBe(1);
    expect(svgFeuille(c, { ouvertes: true })).toContain("data-section-ouverte");
    expect(svgFeuille(c)).not.toContain("data-section-ouverte");
    const d = controlerLisibilite([c]).filter((x) => x.genre === "section-ouverte");
    expect(d.length).toBe(1);
    expect(d[0]!.detail).toContain("RDC");
  });
});

describe("Objet selon l'échelle (D7-F11-065)", () => {
  it("omet les groupes de traits plus petits que le seuil papier, garde les autres", () => {
    const petit = [{ a: { x: 0, y: 0 }, b: { x: 0.01, y: 0 }, classe: "vu" as const }];
    const grand = [{ a: { x: 5, y: 5 }, b: { x: 6, y: 5 }, classe: "vu" as const }];
    expect(omettreDetails([...petit, ...grand], 1000 / 100, 0.2)).toEqual(grand);
    expect(omettreDetails([...petit, ...grand], 1000 / 100, 0)).toHaveLength(2);
  });

  it("une balise cachée au-delà de son échelle maximale, réglage porté par le delta", () => {
    let balise = "" as Id;
    const m0 = modifierAnnotations(modeleVide(), (a, id) => {
      balise = id("b");
      a.balises[balise] = { id: balise, nom: "Mobilier", couleur: "#808080", visible: true };
    }).modele;
    const m = modifierBalise(m0, balise, { echelleMax: 100 }).modele;
    expect(baliseCacheeALEchelle(m, balise, 100)).toBe(false);
    expect(baliseCacheeALEchelle(m, balise, 200)).toBe(true);
    expect(() => modifierBalise(m0, balise, { echelleMax: 20000 })).toThrow();
    expect(lireModelePlanche(JSON.parse(JSON.stringify(m)))?.annotations?.balises[balise]?.echelleMax).toBe(100);
    expect(baliseCacheeALEchelle(modifierBalise(m, balise, { echelleMax: null }).modele, balise, 5000)).toBe(false);
  });
});
