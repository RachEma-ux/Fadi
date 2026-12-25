import { describe, expect, it } from "vitest";
import { lireModelePlanche } from "./delta.js";
import { composerFeuille, creerFeuille, modifierFenetre, pdfFeuilles, relirePdf, svgFeuille } from "./feuilles.js";
import { type Modele, ajouterRectangle, modeleVide, modifierAnnotations } from "./geometrie-libre.js";
import { creerLocal, supprimerLocal } from "./locaux.js";
import { ajouterNiveau } from "./niveaux.js";
import { CATEGORIES_PLAN_MAX, motifCategories, planSurfaces } from "./plan-surfaces.js";
import { saisirSurface } from "./planche-c3-surfaces.js";
import { poserPlanSurfaces } from "./poser-plan-surfaces.js";
import { v3 } from "./vecteur.js";

const LIB = { projet: "Projet", phase: "Phase", titre: "Titre", date: "Date", numero: "N°", indice: "Indice", echelles: "Échelles", vueDessus: "Dessus" };
const NOUVELLE = { numero: "01", nom: "Surfaces", projet: "Essai" };

const ok = <T extends { ok: boolean }>(x: T): Extract<T, { ok: true }> => {
  if (!x.ok) throw new Error(JSON.stringify(x).slice(0, 120));
  return x as Extract<T, { ok: true }>;
};

/** Locaux rectangulaires côte à côte de 4 m de profondeur, au même niveau. */
function etage(...largeurs: number[]): Modele {
  let m = ok(ajouterNiveau(modeleVide(), { nom: "RDC", altitude: 0, hauteur: 3 })).modele;
  let x = 0;
  largeurs.forEach((l, i) => {
    const avant = new Set(Object.keys(m.racine.faces));
    m = ajouterRectangle(m, v3(x, 0, 0), v3(l, 0, 0), v3(0, 4, 0)).modele;
    const face = Object.keys(m.racine.faces).find((f) => !avant.has(f))!;
    m = ok(creerLocal(m, face, { numero: String(101 + i), nom: ["Séjour", "Cuisine", "Cave"][i] ?? `Pièce ${i}` })).modele;
    x += l + 0.2;
  });
  return m;
}
const idLocal = (m: Modele, numero: string) => Object.values(m.annotations!.locaux!).find((l) => l.numero === numero)!.id;
const part = (m: Modele, cle: string, numero: string, categorie: string, pourcentage = 100): Modele =>
  saisirSurface(m, cle, { genre: "part", categorie, source: "Convention d'essai", local: idLocal(m, numero), pourcentage })!;
const niveauDe = (m: Modele) => Object.keys(m.annotations!.niveaux!)[0]!;
const textes = (m: Modele, feuille: string) => composerFeuille(m, m.annotations!.feuilles![feuille]!, LIB).primitives.flatMap((p) => (p.genre === "texte" ? [p.texte] : []));

describe("plan des surfaces posé sur une feuille", () => {
  const base = () => part(part(part(etage(5, 3, 2), "surface-a", "101", "SDP"), "surface-b", "102", "SDP", 50), "surface-c", "102", "SU");

  it("zones, parts et locaux sans règle : la légende reprend le tableau, et les contours le confirment", () => {
    const m = base();
    const p = planSurfaces(m, { niveau: niveauDe(m) })!;
    expect(p.concorde).toBe(true);
    expect(p.zones.map((z) => [z.numero, z.rangs])).toEqual([["101", [0]], ["102", [0, 1]], ["103", []]]);
    expect(p.legende.map((l) => [l.categorie, l.surface && Math.round(l.surface * 100) / 100, l.locaux.map((x) => x.numero)])).toEqual([["SDP", 26, ["101", "102"]], ["SU", 12, ["102"]], [null, 8, ["103"]]]);
  });

  it("une part de 0 % ne hachure pas le local, la catégorie garde sa ligne", () => {
    const m = part(part(etage(5), "surface-a", "101", "SDP"), "surface-b", "101", "SU", 0);
    const p = planSurfaces(m, { niveau: niveauDe(m) })!;
    expect(p.zones[0]!.rangs).toEqual([0]);
    expect(p.legende.map((l) => [l.categorie, l.surface])).toEqual([["SDP", 20], ["SU", 0]]);
  });

  it("à l'échelle, étiqueté, relu après enregistrement ; il suit le dessin sans rien garder", () => {
    const m = base();
    const r = ok(poserPlanSurfaces(m, { niveau: niveauDe(m), echelle: 100, feuille: NOUVELLE }, LIB));
    const lu = lireModelePlanche(JSON.parse(JSON.stringify(r.modele)))!;
    const f = lu.annotations!.feuilles![r.feuille]!;
    expect([f.format, f.sens, f.fenetres[0]!.planSurfaces]).toEqual([3, "paysage", { niveau: niveauDe(m) }]);
    const c = composerFeuille(lu, f, LIB);
    const w = c.fenetres[0]!;
    expect([w.titre, w.vide, w.depasse, w.largeur]).toEqual(["Plan des surfaces · RDC", false, false, 104]);
    expect(textes(lu, r.feuille)).toEqual(expect.arrayContaining(["101 Séjour", "20,00 m²", "SDP · 26,00 m²", "101, 102 (50 %)", "SU · 12,00 m²", "Sans règle saisie · 8,00 m²"]));
    // Le local 102 porte les deux hachures ; le 103, aucune. Deux vignettes de légende.
    expect(c.primitives.flatMap((p) => (p.genre === "poche" ? [p.motif?.id] : []))).toEqual(["surfaces-0", "surfaces-0-1", "surfaces-0", "surfaces-1"]);
    expect(svgFeuille(c)).toContain('fill="url(#surfaces-0-1-1)"');
    expect(relirePdf(pdfFeuilles([c], "Surfaces"))?.echelles).toEqual(["1:100"]);
    const change = saisirSurface(lu, "surface-b", null)!;
    expect(textes(change, r.feuille)).toContain("SDP · 20,00 m²");
    // Le 102 compte dans deux catégories : la légende dit que les totaux ne s'additionnent pas, et se tait dès qu'il n'y en a plus.
    expect(textes(lu, r.feuille).join(" ")).toContain("Un local compté dans plusieurs catégories figure dans chaque total : ces totaux ne s’additionnent pas.");
    expect(textes(change, r.feuille).join(" ")).not.toContain("plusieurs catégories");
  });

  it("un local supprimé dont la règle reste : la catégorie est non évaluée, sur le plan aussi, et la part manquante est dite", () => {
    const m0 = part(part(part(etage(5, 3), "surface-a", "101", "SDP"), "surface-b", "102", "SDP"), "surface-c", "101", "SU");
    const m = ok(supprimerLocal(m0, idLocal(m0, "102"))).modele;
    const p = planSurfaces(m, { niveau: niveauDe(m) })!;
    expect(p.legende.map((l) => [l.categorie, l.surface, l.locaux.map((x) => x.numero)])).toEqual([["SDP", null, ["101", null]], ["SU", 20, ["101"]]]);
    expect(p.complet).toBe(false);
    const r = ok(poserPlanSurfaces(m, { niveau: niveauDe(m), echelle: 100, feuille: NOUVELLE }, LIB));
    expect(textes(r.modele, r.feuille)).toEqual(expect.arrayContaining(["SDP · non évaluée", "101, local supprimé", "SU · 20,00 m²"]));
    // La règle retirée, le total revient.
    expect(planSurfaces(saisirSurface(m, "surface-b", null)!, { niveau: niveauDe(m) })).toMatchObject({ complet: true, legende: [{ surface: 20 }, { surface: 20 }] });
  });

  it("l'étiquette tient dans son local, ou se réduit au numéro écrit à côté", () => {
    const m = part(etage(5, 0.4), "surface-a", "102", "SDP");
    const r = ok(poserPlanSurfaces(m, { niveau: niveauDe(m), echelle: 100, feuille: NOUVELLE }, LIB));
    const t = textes(r.modele, r.feuille);
    expect(t).toContain("102");
    expect(t).not.toContain("102 Cuisine");
  });

  it("le format suit l'échelle, une feuille existante garde ses vues, et chaque refus laisse le dessin intact", () => {
    const m = part(etage(30), "surface-a", "101", "SDP");
    const n = niveauDe(m);
    const grand = ok(poserPlanSurfaces(m, { niveau: n, echelle: 50, feuille: NOUVELLE }, LIB));
    expect(grand.modele.annotations!.feuilles![grand.feuille]!.format).toBe(1);
    expect(poserPlanSurfaces(m, { niveau: n, echelle: 5, feuille: NOUVELLE }, LIB)).toEqual({ ok: false, erreur: "format" });
    expect(poserPlanSurfaces(m, { niveau: null, echelle: 100, feuille: NOUVELLE }, LIB)).toEqual({ ok: false, erreur: "vide" });
    expect(poserPlanSurfaces(m, { niveau: "absent", echelle: 100, feuille: NOUVELLE }, LIB)).toEqual({ ok: false, erreur: "illisible" });
    let courant = ok(creerFeuille(m, { numero: "A1", nom: "Deux plans" }));
    const feuille = courant.id;
    for (let i = 0; i < 2; i++) courant = { ...courant, modele: ok(poserPlanSurfaces(courant.modele, { niveau: n, echelle: 200, feuille }, LIB)).modele };
    const [a, b] = composerFeuille(courant.modele, courant.modele.annotations!.feuilles![feuille]!, LIB).fenetres;
    expect(b!.x >= a!.x + a!.largeur || b!.y >= a!.y + a!.hauteur).toBe(true);
    expect(poserPlanSurfaces(courant.modele, { niveau: n, echelle: 100, feuille }, LIB)).toEqual({ ok: false, erreur: "place" });
  });

  it("niveau supprimé : vue périmée ; nature et réglage vont ensemble ; les hachures restent distinctes", () => {
    const m = base();
    const r = ok(poserPlanSurfaces(m, { niveau: niveauDe(m), echelle: 100, feuille: NOUVELLE }, LIB));
    const sans = modifierAnnotations(r.modele, (a) => void delete a.niveaux[niveauDe(m)]).modele;
    expect(composerFeuille(sans, sans.annotations!.feuilles![r.feuille]!, LIB).fenetres[0]).toMatchObject({ perimee: true, vide: true });
    expect(modifierFenetre(r.modele, r.feuille, r.fenetre, { planSurfaces: undefined }).ok).toBe(false);
    expect(new Set(Array.from({ length: CATEGORIES_PLAN_MAX }, (_, i) => JSON.stringify(motifCategories([i]).familles))).size).toBe(CATEGORIES_PLAN_MAX);
  });

  it("un local sans numéro est désigné par son nom, sans nom par un tiret", () => {
    const m = etage(3, 2), ids = Object.keys(m.annotations!.locaux!), niveau = Object.keys(m.annotations!.niveaux!)[0]!;
    const anonyme = modifierAnnotations(m, (a) => {
      a.locaux[ids[0]!] = { ...a.locaux[ids[0]!]!, numero: "" };
      a.locaux[ids[1]!] = { ...a.locaux[ids[1]!]!, numero: "", nom: "" };
    }).modele;
    const p = planSurfaces(anonyme, { niveau } as never)!;
    expect(p.zones.map((z) => [z.numero, z.nom])).toEqual([["Séjour", ""], ["—", ""]]);
    expect(p.legende[0]!.locaux.map((l) => l.numero)).toEqual(["Séjour", "—"]);
  });
});
