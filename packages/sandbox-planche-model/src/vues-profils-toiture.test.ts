/**
 * (C2, volet D, D3d) Profils en long et en travers (D7-F11-220), plan de toiture (D7-F11-208).
 */
import { describe, expect, it } from "vitest";
import { ajouterFenetre, composerFeuille, creerFeuille } from "./feuilles.js";
import { type Id, type Modele, ajouterRectangle, ajouterSegments, modeleVide, modifierAnnotations, pousserTirer } from "./geometrie-libre.js";
import { v3, type Vec3 } from "./vecteur.js";
import { analyserToiture, estProfilVue, estToitureVue, pointsDuChemin, projeterProfil, projeterToiture, verifierProfil, verifierToiture } from "./vues-profils-toiture.js";

const L = { projet: "Projet", phase: "Phase", titre: "Titre", date: "Date", numero: "N°", indice: "Indice", echelles: "Échelles", vueDessus: "Vue de dessus" };

/** Bloc 10 × 4 × 1 m et chemin en deux segments sur le dessus, à y = 2 : (1,2,1) → (5,2,1) → (9,2,1). */
function terrain(): { m: Modele; chemin: Id[] } {
  const sol = ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(10, 0, 0), v3(0, 4, 0)).modele;
  const f = Object.keys(sol.racine.faces)[0] as Id;
  let m = pousserTirer(sol, f, sol.racine.faces[f]!.normale.z > 0 ? 1 : -1).modele;
  const avant = new Set(Object.keys(m.racine.aretes));
  m = ajouterSegments(m, [[v3(1, 2, 1), v3(5, 2, 1)], [v3(5, 2, 1), v3(9, 2, 1)]]).modele;
  const pos = (id: Id) => m.racine.sommets[id]!.position;
  const chemin = (Object.keys(m.racine.aretes) as Id[]).filter((id) => !avant.has(id)).filter((id) => {
    const a = m.racine.aretes[id]!;
    return [pos(a.a), pos(a.b)].every((p: Vec3) => Math.abs(p.y - 2) < 1e-9 && Math.abs(p.z - 1) < 1e-9 && p.x >= 1 - 1e-9 && p.x <= 9 + 1e-9);
  });
  return { m, chemin };
}

describe("Profil en long et en travers (D7-F11-220)", () => {
  it("valide le chemin : une seule chaîne d'arêtes du modèle", () => {
    const { m, chemin } = terrain();
    expect(chemin.length).toBe(2);
    expect(estProfilVue({ chemin })).toBe(true);
    expect(estProfilVue({ chemin: [] })).toBe(false);
    expect(estProfilVue({ chemin, travers: { pas: 0, largeur: 2 } })).toBe(false);
    expect(estProfilVue({ chemin, reference: " " })).toBe(false);
    expect(pointsDuChemin(m, chemin)!.map((p) => p.x)).toEqual([1, 5, 9]);
    expect(verifierProfil(m, { chemin })).toBeNull();
    expect(verifierProfil(m, { chemin: [...chemin, "a999" as Id] })).toBe("chemin");
    // Deux arêtes disjointes : pas une chaîne.
    const disjointes = (Object.keys(m.racine.aretes) as Id[]).filter((id) => !chemin.includes(id)).slice(0, 2);
    expect(pointsDuChemin(m, [chemin[0]!, ...disjointes.filter((id) => { const a = m.racine.aretes[id]!; return ![m.racine.aretes[chemin[0]!]!.a, m.racine.aretes[chemin[0]!]!.b].includes(a.a) && ![m.racine.aretes[chemin[0]!]!.a, m.racine.aretes[chemin[0]!]!.b].includes(a.b); }).slice(0, 1)])).toBeNull();
  });

  it("déroule le chemin : distances cumulées, z relatif, altitude « non évaluée » sans Emplacement", () => {
    const { m, chemin } = terrain();
    const p = projeterProfil(m, { chemin });
    expect(p.tableau.map((l) => [l.point, l.distance, l.z, l.altitude])).toEqual([[1, 0, 1, null], [2, 4, 1, null], [3, 8, 1, null]]);
    // Coupe du bloc le long du chemin : dessous à z = 0 sur 8 m.
    const dessous = p.plan.traits.filter((t) => t.classe === "vu" && Math.abs(t.a.y) < 1e-9 && Math.abs(t.b.y) < 1e-9);
    expect(dessous.reduce((s, t) => s + Math.abs(t.b.x - t.a.x), 0)).toBeCloseTo(8, 6);
    expect(p.plan.traits.filter((t) => t.classe === "coupe").length).toBe(2);
    const avec = modifierAnnotations(m, (a) => void (a.reglages = { ...a.reglages!, emplacement: { latitude: 46.2, longitude: 6.1, nord: 0, altitude: 400 } })).modele;
    expect(projeterProfil(avec, { chemin }).tableau.map((l) => l.altitude)).toEqual([401, 401, 401]);
  });

  it("profils en travers tous les 4 m sur 6 m : trois stations, le bloc coupé sur ses 4 m de large", () => {
    const { m, chemin } = terrain();
    const p = projeterProfil(m, { chemin, travers: { pas: 4, largeur: 6 } });
    expect(p.habillage.textes.filter((t) => t.cle === "travers").length).toBe(3);
    const dessus = p.plan.traits.filter((t) => t.classe === "vu" && t.a.x > 8 + 1e-6 && Math.abs(t.a.y - 1) < 1e-9 && Math.abs(t.b.y - 1) < 1e-9);
    expect(dessus.reduce((s, t) => s + Math.abs(t.b.x - t.a.x), 0)).toBeCloseTo(12, 6);
  });

  it("à la feuille : titre, tableau avec la référence saisie, altitude non évaluée", () => {
    const { m, chemin } = terrain();
    const f = creerFeuille(m, { numero: "P01", nom: "Profils" });
    if (!f.ok) throw new Error("feuille");
    const w = ajouterFenetre(f.modele, f.id, { scene: null, echelle: 100, coupe: null, x: 30, y: 30, nature: "profil", profil: { chemin, reference: "NF02" } });
    if (!w.ok) throw new Error(w.erreur);
    const c = composerFeuille(w.modele, w.modele.annotations!.feuilles![f.id]!, L);
    expect(c.fenetres[0]!.titre).toBe("Profil en long");
    const textes = c.primitives.filter((p) => p.genre === "texte").map((p) => (p as { texte: string }).texte);
    expect(textes).toContain("Altitude (m) (NF02)");
    expect(textes.filter((x) => x === "non évaluée").length).toBe(3);
    expect(textes).toContain("P3");
    expect(ajouterFenetre(f.modele, f.id, { scene: null, echelle: 100, coupe: null, x: 30, y: 30, nature: "profil", profil: { chemin: ["a999" as Id] } })).toEqual({ ok: false, erreur: "chemin" });
  });
});

/** Toit à deux pans 4 × 6 m, égouts à 2 m, faîtage à 3 m. */
const deuxPans = (): Modele =>
  ajouterSegments(modeleVide(), [[v3(0, 0, 2), v3(0, 6, 2)], [v3(2, 0, 3), v3(2, 6, 3)], [v3(4, 0, 2), v3(4, 6, 2)], [v3(0, 0, 2), v3(2, 0, 3)], [v3(2, 0, 3), v3(4, 0, 2)], [v3(0, 6, 2), v3(2, 6, 3)], [v3(2, 6, 3), v3(4, 6, 2)]]).modele;
/** Croupe : pyramide 4 × 4 m, égouts à 0, sommet à 1 m. */
const pyramide = (): Modele =>
  ajouterSegments(modeleVide(), [[v3(0, 0, 0), v3(4, 0, 0)], [v3(4, 0, 0), v3(4, 4, 0)], [v3(4, 4, 0), v3(0, 4, 0)], [v3(0, 4, 0), v3(0, 0, 0)], [v3(0, 0, 0), v3(2, 2, 1)], [v3(4, 0, 0), v3(2, 2, 1)], [v3(4, 4, 0), v3(2, 2, 1)], [v3(0, 4, 0), v3(2, 2, 1)]]).modele;

describe("Plan de toiture (D7-F11-208)", () => {
  it("lit les pentes sur la géométrie et nomme faîtage et égouts", () => {
    const t = analyserToiture(deuxPans());
    expect(t.faces.length).toBe(2);
    expect(t.faces.every((f) => Math.abs(f.pente - 0.5) < 1e-9)).toBe(true);
    expect(t.faces.map((f) => f.descente.x).sort()).toEqual([-1, 1]);
    expect(t.aretes.filter((a) => a.genre === "faitage").length).toBe(1);
    expect(t.aretes.filter((a) => a.genre === "egout").length).toBe(2);
  });

  it("croupe : quatre arêtiers saillants", () => {
    const t = analyserToiture(pyramide());
    expect(t.faces.length).toBe(4);
    expect(t.aretes.filter((a) => a.genre === "aretier").length).toBe(4);
    expect(t.aretes.filter((a) => a.genre === "egout").length).toBe(4);
  });

  it("une face sans pente lisible (plate) n'est pas annotée", () => {
    const plat = ajouterRectangle(modeleVide(), v3(0, 0, 3), v3(4, 0, 0), v3(0, 4, 0)).modele;
    expect(analyserToiture(plat).faces.length).toBe(0);
  });

  it("pentes en % ou en degrés ; balise des descentes vérifiée ; à la feuille, titre et étiquettes", () => {
    const m = deuxPans();
    expect(projeterToiture(m, { unite: "pourcent" }).habillage.textes.filter((x) => x.cle === "pourcent").map((x) => x.valeurs!["v"])).toEqual(["50", "50"]);
    expect(projeterToiture(m, { unite: "degres" }).habillage.textes.filter((x) => x.cle === "degres").map((x) => x.valeurs!["v"])).toEqual(["26.6", "26.6"]);
    expect(estToitureVue({ unite: "pourcent" })).toBe(true);
    expect(estToitureVue({ unite: "pente" })).toBe(false);
    expect(verifierToiture(m, { unite: "pourcent", descentes: "b9" as Id })).toBe("balise");
    const f = creerFeuille(m, { numero: "T01", nom: "Toiture" });
    if (!f.ok) throw new Error("feuille");
    const w = ajouterFenetre(f.modele, f.id, { scene: null, echelle: 100, coupe: null, x: 30, y: 30, nature: "toiture", toiture: { unite: "pourcent" } });
    if (!w.ok) throw new Error(w.erreur);
    const c = composerFeuille(w.modele, w.modele.annotations!.feuilles![f.id]!, L);
    expect(c.fenetres[0]!.titre).toBe("Plan de toiture");
    const textes = c.primitives.filter((p) => p.genre === "texte").map((p) => (p as { texte: string }).texte);
    expect(textes.filter((x) => x === "50 %").length).toBe(2);
    expect(textes).toContain("faîtage");
    expect(textes.filter((x) => x === "égout").length).toBe(2);
    expect(ajouterFenetre(f.modele, f.id, { scene: null, echelle: 100, coupe: null, x: 30, y: 30, nature: "toiture", toiture: { unite: "pourcent", descentes: "b9" as Id } })).toEqual({ ok: false, erreur: "descentes" });
  });
});
