import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { calculerCalepinage, calepiner, calepinageDe, csvDecompteCalepinage, departSurFace, MOTIFS_CALEPINAGE, modifierCalepinage, PLAFOND_CALEPINAGE, tirage, type ReglagesCalepinage } from "./calepinage.js";
import { lireModelePlanche } from "./delta.js";
import { ajouterRectangle, ajouterSegments, contexte, modeleVide, modifierAnnotations, type Modele } from "./geometrie-libre.js";
import { geometrieVisible } from "./inference.js";
import { v3, type Vec3 } from "./vecteur.js";

/** Face rectangulaire L × H dans le plan z = 0 (valeurs d'essai). */
const rectangle = (L: number, H: number): { m: Modele; face: string } => {
  const m = ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(L, 0, 0), v3(0, H, 0)).modele;
  return { m, face: Object.keys(m.racine.faces)[0]! };
};
/** Face en L de 5,2 × 4 avec un retrait de 1,6 × 1,4 et un trou carré de 0,5 (valeurs d'essai). */
const enL = (): { m: Modele; face: string; aire: number } => {
  const ext: Vec3[] = [v3(0, 0, 0), v3(5.2, 0, 0), v3(5.2, 2.6, 0), v3(3.6, 2.6, 0), v3(3.6, 4, 0), v3(0, 4, 0)];
  const trou: Vec3[] = [v3(1, 1, 0), v3(1.5, 1, 0), v3(1.5, 1.5, 0), v3(1, 1.5, 0)];
  const segs = [ext, trou].flatMap((b) => b.map((p, i) => [p, b[(i + 1) % b.length]!] as const));
  let m = ajouterSegments(modeleVide(), segs).modele;
  const faces = Object.values(m.racine.faces);
  const grande = faces.find((f) => f.trous.length === 1)!;
  return { m, face: grande.id, aire: 5.2 * 4 - 1.6 * 1.4 - 0.25 };
};
const base = (x: Partial<ReglagesCalepinage> = {}): ReglagesCalepinage => ({ motif: "droit", longueur: 1, largeur: 0.5, joint: 0, angle: 0, matieres: [], repartition: "une", graine: 1, ...x });
const avecMatieres = (m: Modele, ids: string[]) => modifierAnnotations(m, (a) => {
  for (const id of ids) a.materiaux[id] = { id, nom: `Essai ${id}`, couleur: "#888888" };
}).modele;

describe("F12 lot 4 — calepinage : décompte", () => {
  it("compte les éléments entiers et coupés d'une face rectangulaire (cas comptés à la main)", () => {
    const { m, face } = rectangle(4, 3);
    const a = calculerCalepinage(m, face, base());
    expect(a.ok && [a.decompte.entiers, a.decompte.coupes]).toEqual([24, 0]);
    // Joint 1 cm : 3 entiers + 1 coupé par rangée sur 5 rangées entières, la 6e rangée coupée (4 éléments).
    const b = calculerCalepinage(m, face, base({ joint: 0.01 }));
    if (!b.ok) throw new Error(b.erreur);
    expect([b.decompte.entiers, b.decompte.coupes]).toEqual([15, 9]);
    expect(b.decompte.surfacePosee).toBeCloseTo(3.97 * 2.95, 9);
    expect(b.decompte.surfaceJoints).toBeCloseTo(12 - 3.97 * 2.95, 9);
    expect(b.decompte.surfaceFace).toBeCloseTo(12, 12);
  });

  it("joint nul : la surface posée égale la surface de la face pour chaque motif, sur une face en L trouée, angle 30 °", () => {
    const { m, face, aire } = enL();
    for (const motif of MOTIFS_CALEPINAGE) {
      const r = base({ motif, longueur: motif === "hexagone" ? 0.3 : 0.6, largeur: 0.2, decalage: 1 / 3, angleMotif: 40, angle: 30, depart: v3(0.13, 0.07, 0) });
      const c = calculerCalepinage(m, face, r);
      if (!c.ok) throw new Error(`${motif} : ${c.erreur}`);
      expect(c.decompte.surfaceFace, motif).toBeCloseTo(aire, 9);
      expect(c.decompte.surfacePosee, motif).toBeCloseTo(aire, 6);
      expect(c.decompte.coupes, motif).toBeGreaterThan(0);
      expect(c.decompte.entiers, motif).toBeGreaterThan(0);
    }
  });

  it("chaque élément découpé reste dans la face (hors du trou et du retrait)", () => {
    const { m, face } = enL();
    const c = calculerCalepinage(m, face, base({ motif: "decale", longueur: 0.6, largeur: 0.3, joint: 0.004, decalage: 0.5, angle: 17 }));
    if (!c.ok) throw new Error(c.erreur);
    const tol = 1e-9;
    for (const e of c.elements)
      for (const b of e.boucles)
        for (const p of b) {
          expect(p.x >= -tol && p.y >= -tol && p.x <= 5.2 + tol && p.y <= 4 + tol).toBe(true);
          expect(p.x > 3.6 + tol && p.y > 2.6 + tol).toBe(false);
          expect(p.x > 1 + tol && p.x < 1.5 - tol && p.y > 1 + tol && p.y < 1.5 - tol).toBe(false);
        }
  });
});

describe("F12 lot 4 — calepinage : matières et hasard reproductible", () => {
  it("répartit une, en alternance, au hasard ; même graine, même répartition", () => {
    const { m: m0, face } = rectangle(3, 2);
    const m = avecMatieres(m0, ["m1", "m2", "m3"]);
    const alt = calculerCalepinage(m, face, base({ matieres: ["m1", "m2"], repartition: "alternance" }));
    if (!alt.ok) throw new Error(alt.erreur);
    expect(alt.decompte.parMatiere["m1"]!.entiers).toBe(6);
    expect(alt.decompte.parMatiere["m2"]!.entiers).toBe(6);
    const h = (graine: number) => {
      const c = calculerCalepinage(m, face, base({ matieres: ["m1", "m2", "m3"], repartition: "hasard", graine }));
      if (!c.ok) throw new Error(c.erreur);
      return c.elements.map((e) => e.materiau).join();
    };
    expect(h(4812)).toBe(h(4812));
    expect(h(4812)).not.toBe(h(4813));
    expect(tirage(4812, 3, 5)).toBe(tirage(4812, 3, 5));
    const p = calculerCalepinage(m, face, base({ matieres: ["m1", "m2"], repartition: "hasard", proportions: [1, 0] }));
    expect(p.ok && Object.keys(p.decompte.parMatiere)).toEqual(["m1"]);
  });
});

describe("F12 lot 4 — calepinage : refus motivés", () => {
  it("refuse sans rien calculer : réglages non valables, matière inconnue, plafond annoncé avec l'estimation", () => {
    const { m, face } = rectangle(4, 3);
    const err = (x: Partial<ReglagesCalepinage>) => {
      const c = calculerCalepinage(m, face, base(x));
      return c.ok ? null : c.erreur;
    };
    expect(err({ longueur: 0 })).toBe("longueur");
    expect(err({ largeur: Number.NaN })).toBe("largeur");
    expect(err({ joint: 0.5 })).toBe("joint");
    expect(err({ joint: -0.001 })).toBe("joint");
    expect(err({ motif: "decale" })).toBe("decalage");
    expect(err({ motif: "hongrie" })).toBe("angle-motif");
    expect(err({ motif: "chevron", longueur: 0.2, largeur: 0.3 })).toBe("largeur");
    expect(err({ matieres: ["inconnue"] })).toBe("matiere");
    expect(err({ epaisseur: 0 })).toBe("epaisseur");
    expect(calculerCalepinage(m, "f-absente", base()).ok).toBe(false);
    const c = calculerCalepinage(m, face, base({ longueur: 0.05, largeur: 0.03 }));
    expect(c.ok === false && c.erreur === "plafond" && c.estimation! > PLAFOND_CALEPINAGE).toBe(true);
  });

  it("aucune dimension de revêtement n'est écrite dans le code (tout est saisi)", () => {
    const src = readFileSync(new URL("./calepinage.ts", import.meta.url), "utf8");
    expect(src).not.toMatch(/longueur:\s*\d|largeur:\s*\d|joint:\s*\d/);
  });
});

describe("F12 lot 4 — calepinage : pose, modification, lecture", () => {
  it("pose un groupe sans toucher la face, garde réglages et décompte, se relit, se modifie, couvre la face dans la vue", () => {
    const { m, face } = rectangle(4, 3);
    const r = calepiner(m, face, base({ joint: 0.01 }), "Calepinage · Sol");
    if (!r.ok) throw new Error(r.erreur);
    expect(r.modele.racine.faces[face]).toEqual(m.racine.faces[face]);
    const meta = calepinageDe(r.modele, r.occurrence)!;
    expect(meta.face).toBe(face);
    expect(meta.reglages.depart).toEqual(v3(0, 0, 0));
    expect([meta.decompte.entiers, meta.decompte.coupes]).toEqual([15, 9]);
    const groupe = contexte(r.modele, r.occurrence);
    expect(Object.keys(groupe.faces)).toHaveLength(24);
    // La vue ne dessine pas la face sous le revêtement plat.
    const vis = geometrieVisible(r.modele);
    expect(vis.faces.some((f) => f.id === face)).toBe(false);
    expect(vis.faces).toHaveLength(24);
    // Relecture (document enregistré) : les métadonnées passent le contrôle.
    expect(lireModelePlanche(JSON.parse(JSON.stringify(r.modele)))).not.toBeNull();
    // Modifier le calepinage : même groupe, nouveau contenu, nouveaux réglages.
    const n = modifierCalepinage(r.modele, r.occurrence, base({ joint: 0 }));
    if (!n.ok) throw new Error(n.erreur);
    expect(n.occurrence).toBe(r.occurrence);
    expect(Object.keys(contexte(n.modele, r.occurrence).faces)).toHaveLength(24);
    expect(calepinageDe(n.modele, r.occurrence)!.reglages.joint).toBe(0);
    expect(Object.keys(n.modele.racine.occurrences)).toHaveLength(1);
  });

  it("relecture Codex : face étirée tournée refusée vite (emplacements bornés), plafond tenu sur le résultat réel", () => {
    // 100 × 0,1 m, carreaux de 5 cm, 45° : peu de surface (≈ 4 000 éléments estimés) mais une boîte immense.
    const { m, face } = rectangle(100, 0.1);
    const t0 = Date.now();
    const a = calculerCalepinage(m, face, base({ longueur: 0.05, largeur: 0.05, angle: 45 }));
    expect(a.ok === false && a.erreur).toBe("etendue");
    expect(Date.now() - t0).toBeLessThan(1000);
    // Sans angle, la même face passe sous le plafond d'emplacements ; le résultat réel reste sous le plafond d'éléments.
    const b = calculerCalepinage(m, face, base({ longueur: 0.05, largeur: 0.05 }));
    expect(b.ok && b.decompte.entiers + b.decompte.coupes).toBe(4000);
    // Estimation 4 960 sous le plafond, résultat réel 71 × 71 = 5 041 (bordures coupées) → refus.
    const { m: m2, face: f2 } = rectangle(4.93, 4.93);
    const c = calculerCalepinage(m2, f2, base({ longueur: 0.07, largeur: 0.07 }));
    expect(c.ok === false && c.erreur === "plafond" && c.estimation! > PLAFOND_CALEPINAGE).toBe(true);
  });

  it("relecture Codex : un calepinage sur une balise masquée rend sa face d'origine dans la vue", () => {
    const { m, face } = rectangle(4, 3);
    const r = calepiner(m, face, base({ joint: 0.01 }), "Calepinage · Sol");
    if (!r.ok) throw new Error(r.erreur);
    const cache = modifierAnnotations(r.modele, (a) => {
      a.balises["b1"] = { id: "b1", nom: "Revêtements", couleur: "#888888", visible: false };
    }).modele;
    const avecBalise = { ...cache, racine: { ...cache.racine, occurrences: { ...cache.racine.occurrences, [r.occurrence]: { ...cache.racine.occurrences[r.occurrence]!, balise: "b1" } } } };
    const vis = geometrieVisible(avecBalise);
    expect(vis.faces.some((f) => f.id === face)).toBe(true);
    expect(vis.faces).toHaveLength(1);
  });

  it("joint nul : les éléments partagent leurs arêtes ; épaisseur saisie : éléments en relief, face d'origine dessinée", () => {
    const { m, face } = rectangle(2, 1);
    const r = calepiner(m, face, base({ motif: "decale", decalage: 0.5 }), "Calepinage");
    if (!r.ok) throw new Error(r.erreur);
    const g = contexte(r.modele, r.occurrence);
    // Rangées décalées : les sommets d'une rangée tombent au milieu des arêtes de l'autre (jonctions en T découpées).
    const aretes = Object.values(g.aretes).length;
    const parFace = Object.values(g.faces).reduce((s, f) => s + f.exterieur.length, 0);
    expect(aretes).toBeLessThan(parFace);
    const e = calepiner(m, face, base({ epaisseur: 0.01, joint: 0.01 }), "Calepinage");
    if (!e.ok) throw new Error(e.erreur);
    // Deux rangées de deux éléments (2 × 1 avec joint) : quatre prismes de six faces.
    expect(Object.keys(contexte(e.modele, e.occurrence).faces)).toHaveLength(4 * 6);
    // Joint nul : les côtés intérieurs partagés sont retirés (une seule boîte de 2 × 1 découpée en 4 dessus et 4 dessous).
    const j0 = calepiner(m, face, base({ epaisseur: 0.01 }), "Calepinage");
    if (!j0.ok) throw new Error(j0.erreur);
    expect(Object.keys(contexte(j0.modele, j0.occurrence).faces)).toHaveLength(4 + 4 + 8);
    expect(geometrieVisible(e.modele).faces.some((f) => f.id === face)).toBe(true);
  });

  it("CSV du décompte : une ligne par matière, total et surfaces, virgule décimale, sans géométrie", () => {
    const { m: m0, face } = rectangle(2, 1);
    const m = avecMatieres(m0, ["m1", "m2"]);
    const r = calepiner(m, face, base({ matieres: ["m1", "m2"], repartition: "alternance" }), "Calepinage");
    if (!r.ok) throw new Error(r.erreur);
    const csv = csvDecompteCalepinage(calepinageDe(r.modele, r.occurrence)!, (id) => r.modele.annotations!.materiaux[id]!.nom);
    expect(csv.split("\n")[0]).toBe("matiere;motif;longueur_m;largeur_m;joint_m;angle_deg;entiers;coupes;total");
    expect(csv).toContain("Essai m1;droit;1,0000;0,5000;0,0000;0,00;2;0;2");
    expect(csv).toContain("total;droit;1,0000;0,5000;0,0000;0,00;4;0;4");
    expect(csv).toContain("surface_posee_m2;2,000");
  });

  it("départ d'un clic : accroché au sommet, puis à l'arête, sinon le point visé ; hors de la face ou dans le trou, rien", () => {
    const { m, face } = enL();
    const bas = v3(0, 0, -1);
    expect(departSurFace(m, face, v3(0.05, 0.03, 10), bas, 0.1)).toEqual(v3(0, 0, 0));
    expect(departSurFace(m, face, v3(2, 0.04, 10), bas, 0.1)).toEqual(v3(2, 0, 0));
    expect(departSurFace(m, face, v3(2, 2, 10), bas, 0.1)).toEqual(v3(2, 2, 0));
    expect(departSurFace(m, face, v3(4.5, 3.5, 10), bas, 0.1)).toBeNull();
    expect(departSurFace(m, face, v3(1.25, 1.25, 10), bas, 0.1)).toBeNull();
    expect(departSurFace(m, face, v3(2, 2, 10), v3(1, 0, 0), 0.1)).toBeNull();
  });
});
