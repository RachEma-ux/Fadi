/**
 * (C2, volet D, D3a) Vues dérivées : plan d'étage par niveau (D7-F11-016), hauteurs locales (D7-S-003), sections
 * ouvertes signalées (D7-F11-003), objet selon l'échelle (D7-F11-065).
 */
import { describe, expect, it } from "vitest";
import { modifierBalise } from "./balises-l4.js";
import { lireModelePlanche } from "./delta.js";
import { ajouterFenetre, composerFeuille, creerFeuille, estFeuille, extraireDetail, lierFenetres, longueurRouleau, modifierFeuille, modifierFenetre, supprimerFenetre, svgFeuille } from "./feuilles.js";
import type { PlanDeCoupe } from "./annotations.js";
import { type Id, type Modele, ajouterRectangle, baliserEntites, modeleVide, modifierAnnotations, pousserTirer } from "./geometrie-libre.js";
import { controlerLisibilite } from "./lisibilite.js";
import { ajouterNiveau } from "./niveaux.js";
import { DESSUS_DEFAUT, axoParDefaut, estAxoVue, estPerspectiveVue, projeterAxonometrie, projeterCoupePerspective, verifierPerspective, baliseCacheeALEchelle, estCoupeVue, projeterCoupe, verifierCoupe, estPlanEtageVue, estZoneCoupe, hauteurCoupe, omettreDetails, projeterPlanEtage, verifierPlanEtage } from "./vues-derivees.js";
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

  it("le poché est découpé au bord de la zone, à quelques dixièmes de millimètre près comme au bord exact", () => {
    const { m, niveau } = etage();
    const surface = (p: ReturnType<typeof projeterPlanEtage>) =>
      p.poches.reduce((s, po) => s + Math.abs(po.boucles.reduce((t, b) => t + b.reduce((u, q, i) => { const r = b[(i + 1) % b.length]!; return u + (q.x * r.y - r.x * q.y) / 2; }, 0), 0)), 0);
    const entier = projeterPlanEtage(m, { niveau });
    const pts = entier.poches[0]!.boucles[0]!;
    const [x0, x1, y0, y1] = [Math.min(...pts.map((q) => q.x)), Math.max(...pts.map((q) => q.x)), Math.min(...pts.map((q) => q.y)), Math.max(...pts.map((q) => q.y))];
    const milieu = (x0 + x1) / 2;
    // Zone au-dessus de tout : rien n'y est coupé, seul le reste du mur est poché.
    for (const e of [0, 0.00013, -0.00013]) {
      const contour = [{ x: x0 + e, y: y0 - e }, { x: milieu + e, y: y0 - e }, { x: milieu + e, y: y1 + e }, { x: x0 + e, y: y1 + e }];
      const p = projeterPlanEtage(m, { niveau, zones: [{ contour, hauteur: 9 }] });
      expect(p.poches).toHaveLength(1);
      expect(surface(p)).toBeCloseTo(surface(entier) / 2, 2);
    }
    // Zone entièrement dans le mur : elle y fait un trou ; à la même hauteur que le niveau, la surface ne change pas.
    const q = (y1 - y0) / 4;
    const dans = [{ x: milieu - q, y: y0 + q }, { x: milieu + q, y: y0 + q }, { x: milieu + q, y: y1 - q }, { x: milieu - q, y: y1 - q }];
    const troue = projeterPlanEtage(m, { niveau, zones: [{ contour: dans, hauteur: 9 }] });
    expect(troue.poches[0]!.boucles).toHaveLength(2);
    const pareil = projeterPlanEtage(m, { niveau, zones: [{ contour: dans, hauteur: 1.1 }] });
    expect(surface(pareil)).toBeCloseTo(surface(entier), 9);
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

// ————————————————————————————————————————————————————————————— D3b

const plan = (id: string, x: number, y: number, demiU: number, nom: string): PlanDeCoupe => ({ id, origine: v3(x, y, 1), normale: v3(0, 1, 0), u: v3(1, 0, 0), w: v3(0, 0, 1), demiU, demiW: 3, actif: false, inverse: false, nom });

/** Boîte 4 × 3 × 2, petit bloc 1 × 1 × 1 posé dessus à cheval sur y = 1 ; plans A (y = 1, x 0..1) et B (y = 2, x 1..4). */
function coupes(): Modele {
  let m = boite(modeleVide(), 0, 0, 0, 4, 3, 2);
  m = boite(m, 0, 0.5, 2, 1, 1, 1);
  return modifierAnnotations(m, (a) => {
    a.plansDeCoupe["pa"] = plan("pa", 0.5, 1, 0.5, "A");
    a.plansDeCoupe["pb"] = plan("pb", 2.5, 2, 1.5, "B");
    a.plansDeCoupe["pz"] = { ...plan("pz", 0, 0, 1, "Z"), normale: v3(0, 0, 1), u: v3(1, 0, 0), w: v3(0, 1, 0) };
  }).modele;
}
const hauts = (p: ReturnType<typeof projeterCoupe>) => p.traits.filter((t) => t.classe === "coupe" && Math.min(t.a.y, t.b.y) > 2 + 1e-6).length;

describe("Coupe et décrochement (D7-F11-046)", () => {
  it("valide les plans : existants, parallèles et de même sens", () => {
    const m = coupes();
    expect(estCoupeVue({ plans: [] })).toBe(false);
    expect(verifierCoupe(m, { plans: ["pa", "pb"] as Id[] })).toBeNull();
    expect(verifierCoupe(m, { plans: ["pa", "pz"] as Id[] })).toBe("plans");
    expect(verifierCoupe(m, { plans: ["pa", "p9"] as Id[] })).toBe("plans");
  });

  it("à décrochement, chaque plan garde sa bande : le bloc coupé par A apparaît, B seul ne le voit pas coupé", () => {
    const m = coupes();
    expect(hauts(projeterCoupe(m, { plans: ["pb"] as Id[] }))).toBe(0);
    expect(hauts(projeterCoupe(m, { plans: ["pa"] as Id[] }))).toBeGreaterThan(0);
    const d = projeterCoupe(m, { plans: ["pa", "pb"] as Id[] });
    expect(hauts(d)).toBeGreaterThan(0);
    // Les morceaux se suivent : la boîte coupée garde toute sa longueur (4 m) le long de la coupe.
    const xs = d.traits.filter((t) => t.classe === "coupe").flatMap((t) => [t.a.x, t.b.x]);
    expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(4, 6);
  });
});

describe("Terrain naturel et fini (D7-F11-073)", () => {
  function avecTerrain(): { m: Modele; tn: Id } {
    const avant = new Set(Object.keys(coupes().racine.faces));
    let m = ajouterRectangle(coupes(), v3(-2, -2, -0.5), v3(8, 0, 0), v3(0, 7, 0)).modele;
    const faces = Object.keys(m.racine.faces).filter((f) => !avant.has(f)) as Id[];
    let tn = "" as Id;
    m = modifierAnnotations(m, (a, id) => {
      tn = id("b");
      a.balises[tn] = { id: tn, nom: "TN", couleur: "#808080", visible: true };
    }).modele;
    m = baliserEntites(m, faces, tn).modele;
    return { m, tn };
  }

  it("sans balise désignée, le terrain coupé est une section ouverte ; désigné, il est tracé en tirets", () => {
    const { m, tn } = avecTerrain();
    expect(projeterCoupe(m, { plans: ["pb"] as Id[] }).ouvertes?.length).toBe(1);
    const p = projeterCoupe(m, { plans: ["pb"] as Id[], tn });
    expect(p.ouvertes).toBeUndefined();
    const t = p.traits.filter((x) => x.balise === tn);
    expect(t.length).toBeGreaterThan(0);
    expect(t.every((x) => x.classe === "cache")).toBe(true);
    expect(projeterCoupe(m, { plans: ["pb"] as Id[], tf: tn }).traits.filter((x) => x.balise === tn).every((x) => x.classe === "coupe")).toBe(true);
    expect(verifierCoupe(m, { plans: ["pb"] as Id[], tn, tf: tn })).toBe("terrain");
    expect(verifierCoupe(m, { plans: ["pb"] as Id[], tn: "b99" as Id })).toBe("terrain");
  });
});

describe("Détail lié (D7-F11-060) et gabarit (D7-F11-232)", () => {
  function feuilleCoupe(gabarit?: { genre: "hauteur"; valeur: number; source: string }[]): { m: Modele; id: Id; w: string } {
    const f = creerFeuille(coupes(), { numero: "A02", nom: "Coupes" });
    if (!f.ok) throw new Error("feuille");
    const w = ajouterFenetre(f.modele, f.id, { scene: null, echelle: 50, coupe: null, x: 40, y: 30, nature: "coupe", coupeVue: { plans: ["pa", "pb"] as Id[], ...(gabarit ? { gabarit } : {}) } });
    if (!w.ok) throw new Error(w.erreur);
    return { m: w.modele, id: f.id, w: w.id };
  }

  it("crée une fenêtre liée à 1:5 rognée à son cadre, pose les deux repères, part avec sa source", () => {
    const { m, id, w } = feuilleCoupe();
    const c0 = composerFeuille(m, m.annotations!.feuilles![id]!, L);
    expect(c0.fenetres[0]!.titre).toContain("A + B");
    expect(c0.fenetres[0]!.repere).toBeDefined();
    const cadre = { min: { x: -1, y: 1.5 }, max: { x: 1, y: 3.2 } };
    const r = extraireDetail(m, id, w, cadre, { x: 200, y: 30 });
    if (!r.ok) throw new Error(r.erreur);
    const f = r.modele.annotations!.feuilles![id]!;
    const d = f.fenetres.find((x) => x.id === r.id)!;
    expect(d.echelle).toBe(5);
    expect(d.detail).toEqual({ source: w, cadre, repere: 1 });
    const c = composerFeuille(r.modele, f, L);
    const fd = c.fenetres.find((x) => x.id === r.id)!;
    expect(fd.titre).toBe("Détail 1, lié à 1");
    // Cadre de 2 × 1,7 m à 1:5 : 400 × 340 mm.
    expect(fd.largeur).toBeCloseTo(400, 6);
    expect(c.primitives.some((p) => p.genre === "texte" && p.texte === "A02")).toBe(true);
    expect(estFeuille(id, JSON.parse(JSON.stringify(f)))).toBe(true);
    expect(estFeuille(id, { ...f, fenetres: f.fenetres.filter((x) => x.id === r.id) })).toBe(false);
    expect(modifierFenetre(r.modele, id, w, { nature: undefined, coupeVue: undefined })).toEqual({ ok: false, erreur: "detail-source" });
    const s = supprimerFenetre(r.modele, id, w);
    expect(s.ok && s.modele.annotations!.feuilles![id]!.fenetres.length).toBe(0);
    // Le second détail prend le repère suivant ; un détail d'un détail est refusé.
    const r2 = extraireDetail(r.modele, id, w, cadre, { x: 200, y: 120 });
    expect(r2.ok && r2.modele.annotations!.feuilles![id]!.fenetres.find((x) => x.id === r2.id)!.detail!.repere).toBe(2);
    expect(extraireDetail(r.modele, id, r.id, cadre, { x: 0, y: 0 })).toEqual({ ok: false, erreur: "detail-source" });
  });

  it("source retirée : une fenêtre liée à son détail perd son lien, le document reste lisible", () => {
    const { m, id, w } = feuilleCoupe();
    const cadre = { min: { x: -1, y: 1.5 }, max: { x: 1, y: 3.2 } };
    const r = extraireDetail(m, id, w, cadre, { x: 200, y: 30 });
    if (!r.ok) throw new Error(r.erreur);
    const autre = ajouterFenetre(r.modele, id, { scene: null, echelle: 5, coupe: null, x: 40, y: 200 });
    if (!autre.ok) throw new Error(autre.erreur);
    const lie = lierFenetres(autre.modele, id, r.id, autre.id);
    if (!lie.ok) throw new Error(lie.erreur);
    const s = supprimerFenetre(lie.modele, id, w);
    if (!s.ok) throw new Error(s.erreur);
    const f = s.modele.annotations!.feuilles![id]!;
    expect(f.fenetres.map((x) => [x.id, x.lien])).toEqual([[autre.id, undefined]]);
    expect(estFeuille(id, JSON.parse(JSON.stringify(f)))).toBe(true);
    expect(lireModelePlanche(JSON.parse(JSON.stringify(s.modele)))).not.toBeNull();
  });

  it("rouleau : un détail lié est mesuré par sa source, la longueur couvre tout le détail", () => {
    const { m, id, w } = feuilleCoupe();
    const cadre = { min: { x: -1, y: 1.5 }, max: { x: 1, y: 3.2 } };
    const r = extraireDetail(m, id, w, cadre, { x: 800, y: 30 });
    if (!r.ok) throw new Error(r.erreur);
    const rl = modifierFeuille(r.modele, id, { rouleau: 594 });
    if (!rl.ok) throw new Error(rl.erreur);
    const f = rl.modele.annotations!.feuilles![id]!;
    // Détail de 2 m à 1:5 posé à x = 800 mm : le dessin va jusqu'à 1 200 mm.
    expect(longueurRouleau(rl.modele, f)).toBeGreaterThanOrEqual(1200);
  });

  it("gabarit : une ligne sans source est dessinée « non évaluée » en tirets, avec sa source sinon", () => {
    const sans = feuilleCoupe([{ genre: "hauteur", valeur: 2.5, source: "" }]);
    const c = composerFeuille(sans.m, sans.m.annotations!.feuilles![sans.id]!, L);
    expect(c.primitives.some((p) => p.genre === "texte" && p.texte.includes("Hauteur limite 2,5 m · non évaluée"))).toBe(true);
    const avec = feuilleCoupe([{ genre: "hauteur", valeur: 2.5, source: "Règlement saisi, art. 10" }]);
    const c2 = composerFeuille(avec.m, avec.m.annotations!.feuilles![avec.id]!, L);
    expect(c2.primitives.some((p) => p.genre === "texte" && p.texte.includes("art. 10"))).toBe(true);
  });
});

// ————————————————————————————————————————————————————————————— D3c

const lg = (ts: readonly { a: { x: number; y: number }; b: { x: number; y: number }; classe: string }[], c: string) => longueur(ts.filter((t) => t.classe === c));

describe("Axonométries (D7-F11-168)", () => {
  it("valide les réglages : angles et rapports de la série seulement", () => {
    expect(estAxoVue({ genre: "cavaliere", angle: 45, rapport: 0.5 })).toBe(true);
    expect(estAxoVue({ genre: "cavaliere", angle: 40, rapport: 0.5 })).toBe(false);
    expect(estAxoVue({ genre: "cavaliere", angle: 45 })).toBe(false);
    expect(estAxoVue({ genre: "planometrique", angle: 30, reduites: true })).toBe(true);
    expect(estAxoVue({ genre: "planometrique", angle: 60 })).toBe(false);
    expect(estAxoVue({ genre: "isometrique" })).toBe(true);
    expect(estAxoVue({ genre: "isometrique", angle: 30 })).toBe(false);
    expect(estAxoVue({ genre: "trimetrique" })).toBe(false);
    for (const g of ["cavaliere", "planometrique", "isometrique", "dimetrique"] as const) expect(estAxoVue(axoParDefaut(g))).toBe(true);
  });

  it("cavalière 45°, rapport 0,5 : façade vraie grandeur, fuyantes réduites, trois arêtes cachées", () => {
    const m = boite(modeleVide(), 0, 0, 0, 4, 3, 2);
    const p = projeterAxonometrie(m, { genre: "cavaliere", angle: 45, rapport: 0.5 });
    const f = 1.5 * Math.SQRT1_2;
    expect(p.cadre!.max.x - p.cadre!.min.x).toBeCloseTo(4 + f, 6);
    expect(p.cadre!.max.y - p.cadre!.min.y).toBeCloseTo(2 + f, 6);
    // Sommet arrière bas gauche caché : 4 (x) + 2 (z) + 1,5 (y réduit).
    expect(lg(p.traits, "cache")).toBeCloseTo(7.5, 1);
    expect(lg(p.traits, "vu")).toBeCloseTo(3 * 4 + 3 * 2 + 3 * 1.5, 1);
    expect(p.poches.length).toBe(0);
  });

  it("isométrique : axes vraie grandeur à 30°, le sommet de l'origine est caché", () => {
    const m = boite(modeleVide(), 0, 0, 0, 4, 3, 2);
    const p = projeterAxonometrie(m, { genre: "isometrique" });
    expect(p.cadre!.max.x - p.cadre!.min.x).toBeCloseTo(7 * Math.cos(Math.PI / 6), 6);
    expect(p.cadre!.max.y - p.cadre!.min.y).toBeCloseTo(5.5, 6);
    expect(lg(p.traits, "cache")).toBeCloseTo(9, 1);
  });

  it("planométrique 30°/60°, verticales 2/3 ; dimétrique : x réduit de moitié", () => {
    const m = boite(modeleVide(), 0, 0, 0, 4, 3, 2);
    const p = projeterAxonometrie(m, { genre: "planometrique", angle: 30, reduites: true });
    const c30 = Math.cos(Math.PI / 6);
    expect(p.cadre!.max.x - p.cadre!.min.x).toBeCloseTo(4 * c30 + 3 * 0.5, 6);
    expect(p.cadre!.max.y - p.cadre!.min.y).toBeCloseTo(4 * 0.5 + 3 * c30 + (2 * 2) / 3, 6);
    const d = projeterAxonometrie(m, { genre: "dimetrique" });
    expect(lg(d.traits, "vu") + lg(d.traits, "cache")).toBeCloseTo(4 * (4 * 0.5 + 3 + 2), 1);
  });

  it("à la feuille : titre du genre, échelle « sur les axes », aucune cote", () => {
    let m = boite(modeleVide(), 0, 0, 0, 4, 3, 2);
    const f = creerFeuille(m, { numero: "A03", nom: "Axo" });
    if (!f.ok) throw new Error("feuille");
    const w = ajouterFenetre(f.modele, f.id, { scene: null, echelle: 50, coupe: null, x: 30, y: 30, nature: "axonometrie", axo: { genre: "cavaliere", angle: 45, rapport: 0.5 } });
    if (!w.ok) throw new Error(w.erreur);
    m = w.modele;
    const c = composerFeuille(m, m.annotations!.feuilles![f.id]!, L);
    expect(c.fenetres[0]!.titre).toBe("Axonométrie cavalière 45°, rapport 0,5");
    expect(c.primitives.some((p) => p.genre === "texte" && p.texte === "1:50 sur x et z")).toBe(true);
    expect(ajouterFenetre(f.modele, f.id, { scene: null, echelle: 50, coupe: null, x: 30, y: 30, nature: "axonometrie", axo: { genre: "cavaliere", angle: 50, rapport: 0.5 } })).toEqual({ ok: false, erreur: "nature" });
    expect(ajouterFenetre(f.modele, f.id, { scene: null, echelle: 50, coupe: null, x: 30, y: 30, nature: "axonometrie" })).toEqual({ ok: false, erreur: "nature" });
  });
});

describe("Coupe perspective pochée (D7-F11-134, D8-F12-081)", () => {
  /** Boîte 4 × 3 × 2, scène en perspective devant (y = −10), plan à y = 1,5 qui garde le fond. */
  function scenePerspective(projection: "perspective" | "parallele" = "perspective"): Modele {
    const m = boite(modeleVide(), 0, 0, 0, 4, 3, 2);
    return modifierAnnotations(m, (a) => {
      a.scenes = { ...(a.scenes ?? {}), s1: { id: "s1", nom: "Vue", position: v3(2, -10, 1), cible: v3(2, 1.5, 1), champDeVision: 60, projection } };
      a.plansDeCoupe["pc"] = { ...plan("pc", 2, 1.5, 3, "C"), normale: v3(0, -1, 0) };
    }).modele;
  }

  it("valide : scène en perspective et plan existants", () => {
    expect(estPerspectiveVue({ scene: "s1", plan: "pc", aplat: "noir" })).toBe(true);
    expect(estPerspectiveVue({ scene: "s1", plan: "pc", aplat: "rouge" })).toBe(false);
    expect(verifierPerspective(scenePerspective(), { scene: "s1", plan: "pc", aplat: "noir" })).toBeNull();
    expect(verifierPerspective(scenePerspective("parallele"), { scene: "s1", plan: "pc", aplat: "noir" })).toBe("scene");
    expect(verifierPerspective(scenePerspective(), { scene: "s1", plan: "p9", aplat: "noir" })).toBe("plans");
  });

  it("la tranche à la distance de la cible garde sa vraie grandeur ; le fond fuit et rapetisse", () => {
    const p = projeterCoupePerspective(scenePerspective(), { scene: "s1", plan: "pc", aplat: "noir" });
    expect(p.poches.length).toBe(1);
    const pts = p.poches[0]!.boucles.flat();
    const xs = pts.map((q) => q.x);
    const ys = pts.map((q) => q.y);
    expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(4, 6);
    expect(Math.max(...ys) - Math.min(...ys)).toBeCloseTo(2, 6);
    // Arête du fond (y = 3, z = 2) : 4 m à 13 m de l'œil, vue à 11,5 / 13 de sa longueur.
    const fond = p.traits.filter((t) => Math.abs(t.a.y - t.b.y) < 1e-6 && Math.abs(t.a.y - (11.5 * 1) / 13) < 1e-3);
    expect(fond.length).toBeGreaterThan(0);
    expect(longueur(fond)).toBeCloseTo((4 * 11.5) / 13, 2);
  });

  it("à la feuille : aplat noir, titre sans échelle, échelle absente du cartouche", () => {
    const m0 = scenePerspective();
    const f = creerFeuille(m0, { numero: "A04", nom: "Perspective" });
    if (!f.ok) throw new Error("feuille");
    const w = ajouterFenetre(f.modele, f.id, { scene: null, echelle: 100, coupe: null, x: 30, y: 30, nature: "perspective", perspective: { scene: "s1", plan: "pc", aplat: "noir" } });
    if (!w.ok) throw new Error(w.erreur);
    const c = composerFeuille(w.modele, w.modele.annotations!.feuilles![f.id]!, L);
    expect(c.fenetres[0]!.titre).toBe("Coupe perspective · C");
    expect(c.primitives.some((p) => p.genre === "texte" && p.texte.includes("1:100"))).toBe(false);
    expect(c.echelles).toEqual([]);
    expect(svgFeuille(c)).toContain('fill="rgb(0,0,0)" fill-rule="evenodd"');
    const g = modifierFenetre(w.modele, f.id, w.id, { perspective: { scene: "s1", plan: "pc", aplat: "gris" } });
    if (!g.ok) throw new Error(g.erreur);
    expect(svgFeuille(composerFeuille(g.modele, g.modele.annotations!.feuilles![f.id]!, L))).not.toContain('fill="rgb(0,0,0)" fill-rule="evenodd"');
    const sp = modifierAnnotations(w.modele, (a) => {
      a.scenes!["s1"] = { ...a.scenes!["s1"]!, projection: "parallele" };
    }).modele;
    expect(modifierFenetre(sp, f.id, w.id, { perspective: { scene: "s1", plan: "pc", aplat: "gris" } })).toEqual({ ok: false, erreur: "perspective" });
  });
});
