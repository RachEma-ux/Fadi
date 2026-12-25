/**
 * Feuilles de dessin (cas 4 du catalogue des extensions, étape 6 : D7-F11-013, D7-F11-012, D7-F11-011) : formats ISO 216
 * calculés, édition, composition à l'échelle, SVG, PDF vectoriel relu.
 */
import { describe, expect, it } from "vitest";
import type { PlanDeCoupe } from "./annotations.js";
import { lireModelePlanche } from "./delta.js";
import { COULEURS_STATUT_TRAVAUX, type CompositionFeuille, FENETRES_MAX, ajouterFenetre, composerFeuille, hachuresTropDenses, creerFeuille, dimensionsFeuille, estFeuille, formatA, modifierFenetre, modifierFeuille, nomFichierFeuille, numeroFeuilleSuivant, pdfFeuilles, relirePdf, supprimerFenetre, supprimerFeuille, svgFeuille } from "./feuilles.js";
import { type Id, type Modele, type StatutTravaux, ajouterRectangle, creerGroupeDepuisFaces, modeleVide, modifierAnnotations, pousserTirer } from "./geometrie-libre.js";
import { dxfFeuille } from "./dxf-feuilles.js";
import { DEMI_TEINTE, reglerTablePlumes } from "./sorties.js";
import { v3 } from "./vecteur.js";
import { creerJeuDeVues, installerTrioDeVues } from "./feuille-trio.js";

const L = { projet: "Projet", phase: "Phase", titre: "Titre", date: "Date", numero: "N°", indice: "Indice", echelles: "Échelles", vueDessus: "Vue de dessus" };

function boite(): Modele {
  const sol = ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(4, 0, 0), v3(0, 3, 0)).modele;
  const f = Object.keys(sol.racine.faces)[0] as Id;
  return pousserTirer(sol, f, sol.racine.faces[f]!.normale.z > 0 ? 2 : -2).modele;
}
const coupe: PlanDeCoupe = { id: "c1", origine: v3(0, 0, 1), normale: v3(0, 0, 1), u: v3(1, 0, 0), w: v3(0, 1, 0), demiU: 3, demiW: 3, actif: true, inverse: false, nom: "RDC" };

function feuilleAvecVue(): { m: Modele; id: Id } {
  const base = modifierAnnotations(boite(), (a) => void (a.plansDeCoupe["c1"] = coupe)).modele;
  const f = creerFeuille(base, { numero: "A101", nom: "Plan RDC" });
  if (!f.ok) throw new Error("feuille");
  const w = ajouterFenetre(f.modele, f.id, { scene: null, echelle: 50, coupe: null, x: 40, y: 30 });
  if (!w.ok) throw new Error("fenêtre");
  return { m: w.modele, id: f.id };
}

describe("Formats ISO 216", () => {
  it("A0 à A4 calculés : 841 × 1189 … 210 × 297 mm", () => {
    expect([0, 1, 2, 3, 4].map((r) => formatA(r))).toEqual([
      { court: 841, long: 1189 },
      { court: 594, long: 841 },
      { court: 420, long: 594 },
      { court: 297, long: 420 },
      { court: 210, long: 297 },
    ]);
    expect(dimensionsFeuille({ format: 3, sens: "paysage" })).toEqual({ largeur: 420, hauteur: 297 });
    expect(dimensionsFeuille({ format: 4, sens: "portrait" })).toEqual({ largeur: 210, hauteur: 297 });
  });
});

describe("Édition des feuilles", () => {
  it("D5 : un jeu A3 contient trois feuilles distinctes ordonnées et préserve les feuilles existantes", () => {
    const { m, id } = feuilleAvecVue();
    const f = m.annotations!.feuilles![id]!;
    const noms = ["Axonométrie", "Plan", "Coupe"] as const;
    const avant = JSON.stringify(m);
    const r = creerJeuDeVues(m, "c1", L, noms, "Projet pilote");
    if (!r.ok) throw new Error(r.erreur);
    const nouvelles = Object.values(r.modele.annotations!.feuilles!).filter((a) => a.id !== id);
    expect(nouvelles.map((a) => a.nom)).toEqual(noms);
    expect(nouvelles.map((a) => a.numero)).toEqual(["1", "2", "3"]);
    expect(nouvelles.every((a) => a.fenetres.length === 1 && a.format === 3 && a.cartouche.projet === "Projet pilote")).toBe(true);
    expect(r.modele.annotations?.feuilles?.[id]).toEqual(f);
    expect(JSON.stringify(m)).toBe(avant);
    expect(creerJeuDeVues(m, "inconnu", L, noms, "Projet pilote")).toEqual({ ok: false, erreur: "plans" });
    expect(creerJeuDeVues(m, "c1", L, [noms[0], noms[1], "X".repeat(81)], "Projet pilote")).toEqual({ ok: false, erreur: "nom" });
    expect(Object.keys(m.annotations!.feuilles!)).toEqual([id]);
  });
  it("D5 : compose sur une feuille vide un trio vectoriel 3D, plan et coupe, sans modifier la source", () => {
    const m = modifierAnnotations(boite(), (a) => void (a.plansDeCoupe["c1"] = coupe)).modele;
    const r = creerFeuille(m, { numero: "D5", nom: "Présentation", cartouche: { projet: "Lot 118" } });
    if (!r.ok) throw new Error(r.erreur);
    const avant = JSON.stringify(r.modele);
    const trio = installerTrioDeVues(r.modele, r.id, "c1", L);
    if (!trio.ok) throw new Error(trio.erreur);
    const f = trio.modele.annotations!.feuilles![r.id]!;
    expect(f.fenetres.map((w) => w.nature)).toEqual(["axonometrie", undefined, "coupe"]);
    expect(f.fenetres[2]?.coupeVue?.plans).toEqual(["c1"]);
    expect(new Set(f.fenetres.map((w) => w.echelle)).size).toBe(1);
    expect(f.cartouche.projet).toBe("Lot 118");
    const compose = composerFeuille(trio.modele, f, L);
    for (const [i, w] of compose.fenetres.entries()) {
      expect(w.depasse || w.vide).toBe(false);
      if (i < 2) expect(w.x + w.largeur).toBeLessThan(compose.fenetres[i + 1]!.x);
    }
    expect(JSON.stringify(r.modele)).toBe(avant);
    expect(trio.modele.racine).toEqual(r.modele.racine);
    expect(installerTrioDeVues(trio.modele, r.id, "c1", L)).toEqual({ ok: false, erreur: "position" });
    expect(installerTrioDeVues(r.modele, r.id, "c2", L)).toEqual({ ok: false, erreur: "plans" });
  });
  it("D5 : une coupe source disparue ne devient pas une vue de dessus", () => {
    const { m, id } = feuilleAvecVue();
    const courant = m.annotations!.feuilles![id]!;
    const mod = modifierFenetre(m, id, courant.fenetres[0]!.id, { nature: "coupe", coupeVue: { plans: ["c1"] } });
    if (!mod.ok) throw new Error(mod.erreur);
    const f = mod.modele.annotations!.feuilles![id]!;
    expect(composerFeuille(mod.modele, f, L).fenetres[0]?.perimee).toBeUndefined();
    const sansSource = modifierAnnotations(mod.modele, (a) => { delete a.plansDeCoupe["c1"]; }).modele;
    const avant = JSON.stringify(sansSource);
    const compo = composerFeuille(sansSource, f, L);
    expect(compo.fenetres[0]).toMatchObject({ perimee: true, vide: true, titre: "Vue périmée : source indisponible" });
    expect(compo.primitives.filter((p) => p.genre === "poche")).toHaveLength(0);
    expect(svgFeuille(compo)).toContain("Vue périmée");
    expect(JSON.stringify(sansSource)).toBe(avant);
  });
  it("D5 : une référence de scène explicite manquante est distincte du dessus par défaut", () => {
    const { m, id } = feuilleAvecVue();
    const f = m.annotations!.feuilles![id]!;
    const absente = { ...f.fenetres[0]!, scene: "s99" };
    const composite = composerFeuille(m, { ...f, fenetres: [absente, { ...f.fenetres[0]!, id: "v2" }] }, L);
    expect(composite.fenetres.map((w) => w.perimee ?? false)).toEqual([true, false]);
    expect(svgFeuille(composite)).toContain(L.vueDessus);
  });
  it("D5 : initialise le cartouche de la nouvelle feuille sans inventer la phase ni la date", () => {
    const base = modeleVide();
    const r = creerFeuille(base, { numero: "A1", nom: "RDC", cartouche: { projet: "  Lot 118  " } });
    if (!r.ok) throw new Error(r.erreur);
    const feuille = r.modele.annotations!.feuilles![r.id]!;
    expect(feuille.cartouche).toEqual({ projet: "Lot 118", phase: "", date: "" });
    expect(svgFeuille(composerFeuille(r.modele, feuille, L))).toContain("Lot 118");
    expect(lireModelePlanche(JSON.parse(JSON.stringify(r.modele)))?.annotations?.feuilles?.[r.id]?.cartouche).toEqual(feuille.cartouche);
    expect(base.annotations?.feuilles?.[r.id]).toBeUndefined();
  });
  it("D5 : refuse un cartouche hors limite sans créer de nouvelle feuille", () => {
    const m = modeleVide();
    expect(creerFeuille(m, { numero: "A1", nom: "RDC", cartouche: { projet: "x".repeat(81) } })).toEqual({ ok: false, erreur: "cartouche" });
    expect(Object.keys(m.annotations?.feuilles ?? {})).toHaveLength(0);
  });
  it("créer, modifier, fenêtres, supprimer ; persistance validée", () => {
    const m0 = boite();
    expect(numeroFeuilleSuivant(m0)).toBe("1");
    expect(creerFeuille(m0, { numero: " ", nom: "x" })).toEqual({ ok: false, erreur: "numero" });
    const { m, id } = feuilleAvecVue();
    expect(numeroFeuilleSuivant(m)).toBe("1");
    const f = m.annotations!.feuilles![id]!;
    expect([f.format, f.sens, f.indice, f.cartouche]).toEqual([3, "paysage", "", { projet: "", phase: "", date: "" }]);
    expect(f.fenetres.map((w) => w.id)).toEqual(["v1"]);
    expect(ajouterFenetre(m, id, { scene: null, echelle: 20000, coupe: null, x: 0, y: 0 })).toEqual({ ok: false, erreur: "echelle" });
    // (C2, D1a) 1:33 est hors série mais acceptée (l’interface demande une confirmation) ; 1:20 000 sort des bornes.
    expect(ajouterFenetre(m, id, { scene: null, echelle: 33, coupe: null, x: 0, y: 0 }).ok).toBe(true);
    expect(ajouterFenetre(m, id, { scene: "s9", echelle: 50, coupe: null, x: 0, y: 0 })).toEqual({ ok: false, erreur: "scene" });
    const mod = modifierFeuille(m, id, { indice: "B", format: 2, cartouche: { projet: "Maison", phase: "PC", date: "27.11.2026" } });
    if (!mod.ok) throw new Error("modif");
    expect(mod.modele.annotations!.feuilles![id]!.cartouche.projet).toBe("Maison");
    expect(lireModelePlanche(JSON.parse(JSON.stringify(mod.modele)))?.annotations?.feuilles?.[id]?.indice).toBe("B");
    const faux = JSON.parse(JSON.stringify(mod.modele));
    faux.annotations.feuilles[id].format = 7;
    expect(lireModelePlanche(faux)).toBeNull();
    const fw = modifierFenetre(mod.modele, id, "v1", { echelle: 100 });
    if (!fw.ok) throw new Error("fenêtre");
    expect(fw.modele.annotations!.feuilles![id]!.fenetres[0]!.echelle).toBe(100);
    const sw = supprimerFenetre(fw.modele, id, "v1");
    if (!sw.ok) throw new Error("suppr");
    expect(sw.modele.annotations!.feuilles![id]!.fenetres).toEqual([]);
    const sf = supprimerFeuille(sw.modele, id);
    expect(sf.ok && sf.modele.annotations?.feuilles?.[id]).toBeFalsy();
    expect(estFeuille("k1", { ...f, id: "k1", fenetres: [{ ...f.fenetres[0]!, id: "x" }] })).toBe(false);
  });

  it("nom de fichier selon le motif, caractères sûrs", () => {
    const { m, id } = feuilleAvecVue();
    const f = { ...m.annotations!.feuilles![id]!, indice: "B" };
    expect(nomFichierFeuille("{numero}-{nom}-{indice}", f)).toBe("A101-Plan_RDC-B.pdf");
    expect(nomFichierFeuille("{projet}", f)).toBe("feuille.pdf");
  });
});

describe("Composition, SVG et PDF", () => {
  it("vue de dessus à 1:50 posée à (40, 30) : 80 × 60 mm, poché, cadre ISO 5457, cartouche", () => {
    const { m, id } = feuilleAvecVue();
    const c = composerFeuille(m, m.annotations!.feuilles![id]!, L);
    expect([c.largeur, c.hauteur]).toEqual([420, 297]);
    expect(c.fenetres[0]).toMatchObject({ x: 40, y: 30, largeur: 80, hauteur: 60, echelle: 50, depasse: false, vide: false, titre: "Vue de dessus" });
    expect(c.primitives[0]).toEqual({ genre: "cadre", x: 20, y: 10, largeur: 390, hauteur: 277, epaisseur: 0.7, calque: "habillage" });
    expect(c.primitives.some((p) => p.genre === "poche")).toBe(true);
    const coupes = c.primitives.filter((p) => p.genre === "trait" && p.epaisseur === 0.5);
    expect(coupes.length).toBe(4);
    expect(c.primitives.some((p) => p.genre === "texte" && p.texte === "A101")).toBe(true);
    // Champs vides du cartouche : aucun texte inventé.
    expect(c.primitives.filter((p) => p.genre === "texte" && p.gris !== true).map((p) => (p as { texte: string }).texte)).toEqual(["1 — Vue de dessus", "1:50", "Plan RDC", "1:50", "A101"]);
    const svg = svgFeuille(c, { surligne: "v1" });
    expect(svg).toContain('width="420mm" height="297mm"');
    expect(svg).toContain("rgb(26,95,214)");
    const loin = modifierFenetre(m, id, "v1", { x: 380 });
    expect(loin.ok && composerFeuille(loin.modele, loin.modele.annotations!.feuilles![id]!, L).fenetres[0]!.depasse).toBe(true);
  });

  it("PDF : une page par feuille à sa taille exacte, relu ; tracé en millimètres", () => {
    const { m, id } = feuilleAvecVue();
    const f = m.annotations!.feuilles![id]!;
    const a4 = { ...f, format: 4 as const, sens: "portrait" as const };
    const octets = pdfFeuilles([composerFeuille(m, f, L), composerFeuille(m, a4, L)], "Jeu — essai");
    const texte = new TextDecoder("latin1").decode(octets);
    expect(texte.startsWith("%PDF-1.6")).toBe(true);
    expect(texte).toContain("/Count 2");
    expect(texte).toContain("2.8346 0 0 -2.8346 0");
    expect(texte).toContain("/Title <FEFF004A0065007500202014002000650073007300610069>");
    expect(texte).toContain("(1 \\227 Vue de dessus) Tj");
    expect(relirePdf(octets)).toEqual({ pages: [{ largeur: 420, hauteur: 297 }, { largeur: 210, hauteur: 297 }], echelles: ["1:50", "1:50"], sansAjustement: true });
    // (C2, D1b) Fenêtre déclarée : 1 pt = 25,4 / 72 mm papier = 0,017638889 m réels à 1:50.
    expect(texte).toContain("/Type /Viewport /BBox [113.3858 ");
    expect(texte).toContain("/X [<< /Type /NumberFormat /U (m) /C 0.01763889 /D 100 >>]");
    // Table des renvois : chaque objet à sa position.
    const xref = Number(/startxref\n(\d+)/.exec(texte)![1]);
    expect(texte.slice(xref, xref + 4)).toBe("xref");
    const premier = Number(/xref\n0 \d+\n0000000000 65535 f \n(\d{10})/.exec(texte)![1]);
    expect(texte.slice(premier, premier + 7)).toBe("1 0 obj");
    expect(relirePdf(new Uint8Array([1, 2, 3]))).toBeNull();
  });

  it("relecture #495 : décalage dx et origine des tirets gardés dans le PDF et le SVG de la feuille", () => {
    const poche = (dx: number): CompositionFeuille => ({
      largeur: 100,
      hauteur: 100,
      fenetres: [],
      echelles: [],
      primitives: [{ genre: "poche", boucles: [[{ x: 10, y: 10 }, { x: 30, y: 10 }, { x: 30, y: 12 }, { x: 10, y: 12 }]], motif: { id: "h1" as Id, nom: "t", source: { genre: "saisie" }, familles: [{ angle: 0, x0: 0, y0: 0, dx, dy: 1, tirets: [1, -1] }] } }],
    });
    const pdf = (c: CompositionFeuille) => new TextDecoder("latin1").decode(pdfFeuilles([c], "t"));
    expect(pdf(poche(0))).not.toBe(pdf(poche(0.5)));
    // Ligne de rang k : phase = (l0 − k·dx) modulo la période 2 ; l0 = 9 (bord de poche − 1).
    expect(pdf(poche(0.5))).toContain("[1 1] 0 d");
    expect(pdf(poche(0.5))).toContain("[1 1] 1.5 d");
    expect(svgFeuille(poche(0.5), {})).toContain('width="2"');
    expect(svgFeuille(poche(0.5), {})).toContain("skewX(26.565)");
  });

  it("relecture #495 : hachure trop dense signalée, jamais omise en silence", () => {
    const c: CompositionFeuille = {
      largeur: 100,
      hauteur: 100,
      fenetres: [],
      echelles: [],
      primitives: [{ genre: "poche", boucles: [[{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 60 }, { x: 0, y: 60 }]], motif: { id: "h1" as Id, nom: "t", source: { genre: "saisie" }, familles: [{ angle: 0, x0: 0, y0: 0, dx: 0, dy: 0.01, tirets: [] }] } }],
    };
    expect(hachuresTropDenses([c])).toBe(1);
    expect(() => pdfFeuilles([c], "t")).toThrow();
  });
});

describe("relecture #495 : borne des fenêtres", () => {
  it("la 33e fenêtre est refusée avant de toucher au modèle, qui reste relisible", () => {
    let { m, id } = feuilleAvecVue();
    const v = m.annotations!.feuilles![id]!.fenetres[0]!;
    while (m.annotations!.feuilles![id]!.fenetres.length < FENETRES_MAX) {
      const r = ajouterFenetre(m, id, { ...v, x: 10, y: 10 });
      if (!r.ok) throw new Error(r.erreur);
      m = r.modele;
    }
    const r = ajouterFenetre(m, id, { ...v, x: 10, y: 10 });
    expect(r).toEqual({ ok: false, erreur: "limite" });
    expect(lireModelePlanche(JSON.parse(JSON.stringify(m)))).not.toBeNull();
  });
});

describe("(C2, D1b) Mire et PDF mesurable", () => {
  it("mire de 100 mm au-dessus du cartouche, retirable ; valeur reçue contrôlée", () => {
    const { m, id } = feuilleAvecVue();
    const f = m.annotations!.feuilles![id]!;
    const c = composerFeuille(m, f, L);
    // A3 paysage : cartouche de 180 mm calé à droite du cadre (x = 410 - 180), 27 mm au-dessus du bas du cadre.
    expect(c.mire).toEqual({ x: 230, y: 287 - 27 - 5, longueur: 100 });
    const traits = c.primitives.filter((p) => p.genre === "trait" && p.a.y <= 255 && p.a.y >= 252 && p.a.x >= 230 && p.a.x <= 330);
    expect(traits.length).toBe(12);
    const sans = modifierFeuille(m, id, { mire: false });
    if (!sans.ok) throw new Error("mire");
    expect(composerFeuille(sans.modele, sans.modele.annotations!.feuilles![id]!, L).mire).toBeNull();
    expect(estFeuille(id, { ...f, mire: "oui" })).toBe(false);
    expect(estFeuille(id, { ...f, mire: false })).toBe(true);
  });

  it("une fenêtre vide n'est pas déclarée ; sans fenêtre, pas de /VP", () => {
    const { m, id } = feuilleAvecVue();
    const f = m.annotations!.feuilles![id]!;
    const vide = new TextDecoder("latin1").decode(pdfFeuilles([composerFeuille(m, { ...f, fenetres: [] }, L)], "x"));
    expect(vide).not.toContain("/VP");
    expect(vide).toContain("/PrintScaling /None");
  });
});

describe("Couleur du statut des travaux (C01-189)", () => {
  type Sortie = NonNullable<Parameters<typeof modifierFeuille>[2]["sortie"]>;
  const STATUTS = ["existant", "a-demolir", "projete", undefined] as const;
  /** Quatre blocs coupés à 1 m, hachurés : un par statut, le dernier sans statut ; balise verte commune. */
  function chantier(o: { statuts?: boolean; hachure?: boolean; demi?: boolean } = {}): { m: Modele; id: Id } {
    let m = modifierAnnotations(modeleVide(), (a) => {
      a.plansDeCoupe["c1"] = coupe;
      a.balises["b1"] = { id: "b1", nom: "Murs", couleur: "#1c8a3b", visible: true };
      a.motifs["h1"] = { id: "h1", nom: "Lignes", source: { genre: "saisie" }, familles: [{ angle: 45, x0: 0, y0: 0, dx: 0, dy: 2, tirets: [] }] };
      a.materiaux["mat"] = { id: "mat", nom: "Brique", couleur: "#aa5533", opacite: 1, ...(o.hachure === false ? {} : { motif: "h1" }) } as never;
    }).modele;
    STATUTS.forEach((statut, i) => {
      const q = (x: number, y: number, z: number) => v3(i * 1.5 - 2.5 + x, y, z * 2);
      const r = creerGroupeDepuisFaces(m, [
        [[q(0, 0, 0), q(0, 1, 0), q(1, 1, 0), q(1, 0, 0)]], [[q(0, 0, 1), q(1, 0, 1), q(1, 1, 1), q(0, 1, 1)]],
        [[q(0, 0, 0), q(1, 0, 0), q(1, 0, 1), q(0, 0, 1)]], [[q(1, 0, 0), q(1, 1, 0), q(1, 1, 1), q(1, 0, 1)]],
        [[q(1, 1, 0), q(0, 1, 0), q(0, 1, 1), q(1, 1, 1)]], [[q(0, 1, 0), q(0, 0, 0), q(0, 0, 1), q(0, 1, 1)]],
      ], { materiau: "mat" });
      const occ = r.modele.racine.occurrences[r.occurrence]!;
      m = { ...r.modele, racine: { ...r.modele.racine, occurrences: { ...r.modele.racine.occurrences, [occ.id]: { ...occ, balise: "b1", ...(statut && o.statuts !== false ? { statut } : {}) } } } };
    });
    const f = creerFeuille(m, { numero: "A101", nom: "Plan" });
    if (!f.ok) throw new Error("feuille");
    const w = ajouterFenetre(f.modele, f.id, { scene: null, echelle: 50, coupe: null, x: 40, y: 30 });
    if (!w.ok) throw new Error("fenêtre");
    const d = o.demi ? modifierFenetre(w.modele, f.id, "v1", { demiTeinte: ["b1"] }) : w;
    if (!d.ok) throw new Error("demi-teinte");
    return { m: d.modele, id: f.id };
  }
  const composer = ({ m, id }: { m: Modele; id: Id }, couleurs?: Sortie["couleurs"]) => composerFeuille(m, { ...m.annotations!.feuilles![id]!, ...(couleurs ? { sortie: { couleurs } } : {}) }, L);
  const pdf = (c: CompositionFeuille) => new TextDecoder("latin1").decode(pdfFeuilles([c], "t"));
  const RGB: Record<StatutTravaux, readonly [string, string]> = { existant: ["rgb(31,31,31)", "0.1216 0.1216 0.1216 RG"], "a-demolir": ["rgb(224,168,0)", "0.8784 0.6588 0 RG"], projete: ["rgb(211,47,47)", "0.8275 0.1843 0.1843 RG"] };
  const par = (c: CompositionFeuille, genre: "trait" | "poche", statut: StatutTravaux | undefined) => c.primitives.filter((p) => p.genre === genre && p.calque === "balise:b1" && (p as { statut?: string }).statut === statut) as { couleur?: readonly number[]; epaisseur?: number }[];

  it("mode couleur : traits et motifs des trois statuts, en SVG et en PDF ; sans statut, couleur de la balise", () => {
    expect(COULEURS_STATUT_TRAVAUX).toEqual({ existant: "#1f1f1f", "a-demolir": "#e0a800", projete: "#d32f2f" });
    const c = composer(chantier(), "couleur"), svg = svgFeuille(c), texte = pdf(c);
    for (const s of ["existant", "a-demolir", "projete"] as const) {
      expect(par(c, "trait", s).length).toBeGreaterThan(0);
      expect(par(c, "poche", s)).toHaveLength(1);
      expect(svg).toContain(`stroke="${RGB[s][0]}" stroke-width="0.5"`);
      // Un motif SVG par couleur ; en PDF, la couleur est posée à l'intérieur du découpage de la poche.
      expect(svg).toMatch(new RegExp(`<pattern id="h1-[0-9_]+-0"[^>]*>(?:(?!</pattern>).)*stroke="${RGB[s][0].replace(/[()]/g, "\\$&")}"`));
      expect(texte).toContain(`W* n\n${RGB[s][1]}\n0.13 w`);
      expect(texte).toContain(`${RGB[s][1]} 0.5 w`);
    }
    expect(par(c, "trait", undefined).every((t) => t.couleur!.map((v) => Math.round(v * 255)).join() === "28,138,59")).toBe(true);
    expect(par(c, "poche", undefined)[0]!.couleur).toBeUndefined();
    expect(svg).toContain('<pattern id="h1-0"');
    // Cadre, cartouche et textes : inchangés.
    const habillage = (x: CompositionFeuille) => x.primitives.filter((p) => p.calque === "habillage" || p.genre === "texte");
    expect(habillage(c)).toEqual(habillage(composer(chantier({ statuts: false }), "couleur")));
  });

  it("gris, noir et blanc et réglage absent : aucune couleur de statut", () => {
    for (const mode of ["gris", "noir-blanc", undefined] as const) {
      const c = composer(chantier(), mode), svg = svgFeuille(c), texte = pdf(c);
      for (const s of ["existant", "a-demolir", "projete"] as const) {
        expect(svg).not.toContain(RGB[s][0]);
        expect(texte).not.toContain(RGB[s][1]);
        expect(par(c, "poche", s)[0]!.couleur).toBeUndefined();
        expect(par(c, "trait", s).map((t) => t.couleur)).toEqual(par(c, "trait", s).map(() => par(c, "trait", undefined)[0]!.couleur));
      }
      expect(svg.match(/<pattern /g)).toHaveLength(1);
    }
    expect(pdf(composer(chantier(), "noir-blanc"))).toBe(pdf(composer(chantier())));
  });

  it("aplat sans motif : inchangé", () => {
    const c = composer(chantier({ hachure: false }), "couleur");
    expect(par(c, "poche", "projete")[0]!.couleur).toBeUndefined();
    expect(svgFeuille(c)).toContain('fill="rgb(217,217,217)"');
  });

  it("la demi-teinte l'emporte sur le statut, pour les traits comme pour les motifs", () => {
    const c = composer(chantier({ demi: true }), "couleur");
    expect(par(c, "trait", "projete").every((t) => t.couleur!.join() === "0.6,0.6,0.6" && t.epaisseur === DEMI_TEINTE.epaisseur)).toBe(true);
    expect(par(c, "poche", "projete")[0]!.couleur).toBeUndefined();
  });

  it("balise colorée et statut : couleur du statut, plume de la balise", () => {
    const { m, id } = chantier(), t = reglerTablePlumes(m, [{ couleur: "#1c8a3b", plume: 0.9, gris: 50 }]);
    if (!t.ok) throw new Error("plumes");
    const traits = par(composer({ m: t.modele, id }, "couleur"), "trait", "a-demolir");
    expect(traits.every((x) => x.epaisseur === 0.9 && x.couleur!.map((v) => Math.round(v * 255)).join() === "224,168,0")).toBe(true);
  });

  it("DXF : le même fichier quel que soit le réglage de couleur", () => {
    const x = chantier();
    expect(dxfFeuille(composer(x, "couleur"))).toBe(dxfFeuille(composer(x)));
  });
});
