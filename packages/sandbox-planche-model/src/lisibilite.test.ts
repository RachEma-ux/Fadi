/**
 * Sorties de la feuille, lot D2c (C2, volet D : D7-F11-167, -144, -148) : table des calques (ISO 13567 en structure
 * seulement), lisibilité avant émission, fichier hors ligne.
 */
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { gabaritDeLaPlanche, lireGabarit, modeleDepuisGabarit } from "./balises-l4.js";
import { lireModelePlanche } from "./delta.js";
import { dxfFeuille } from "./dxf-feuilles.js";
import { type CompositionFeuille, ajouterFenetre, composerFeuille, creerFeuille, modifierFenetre } from "./feuilles.js";
import { type Id, type Modele, ajouterRectangle, modeleVide, modifierAnnotations, pousserTirer } from "./geometrie-libre.js";
import { controlerLisibilite, htmlHorsLigne } from "./lisibilite.js";
import { champsIso13567, estTableCalques, nomIso13567, reglerTableCalques, reglerTablePlumes } from "./sorties.js";
import { v3 } from "./vecteur.js";

const L = { projet: "Projet", phase: "Phase", titre: "Titre", date: "Date", numero: "N°", indice: "Indice", echelles: "Échelles", vueDessus: "Vue de dessus" };
const LH = { langue: "fr" as const, calques: "Calques", zoomPlus: "Agrandir", zoomMoins: "Réduire", zoomAjuste: "Ajuster", recherche: "Rechercher", resultats: "{n} résultat(s)", note: "Note" };

function feuille(): { m: Modele; id: Id } {
  let m = ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(4, 0, 0), v3(0, 3, 0)).modele;
  m = modifierAnnotations(m, (a) => void (a.balises["b1"] = { id: "b1", nom: "Murs", couleur: "#2f6fd6", visible: true })).modele;
  m = { ...m, racine: { ...m.racine, aretes: Object.fromEntries(Object.entries(m.racine.aretes).map(([k, a]) => [k, { ...a, balise: "b1" }])) } } as Modele;
  const f = creerFeuille(m, { numero: "A101", nom: "Plan" });
  if (!f.ok) throw new Error("feuille");
  const w = ajouterFenetre(f.modele, f.id, { scene: null, echelle: 50, coupe: "aucune", x: 40, y: 30 });
  if (!w.ok) throw new Error("fenêtre");
  return { m: w.modele, id: f.id };
}
const composer = (m: Modele, id: Id) => composerFeuille(m, m.annotations!.feuilles![id]!, L);

describe("Table des calques", () => {
  it("ISO 13567 : nom composé des champs saisis, complété par « - » ; champs relus ; saisie invalide refusée", () => {
    expect(nomIso13567({ agent: "a", element: "wall", presentation: "", statut: "e" })).toBe("A-WALL----E");
    expect(nomIso13567({ agent: "A", element: "WALL", presentation: "", statut: "" })).toBe("A-WALL----");
    expect(nomIso13567({ agent: "", element: "WALL" })).toBeNull();
    expect(nomIso13567({ agent: "A", element: "MURÉ" })).toBeNull();
    expect(nomIso13567({ agent: "A", element: "WALLWALL" })).toBeNull();
    expect(champsIso13567("A-WALL----E")).toEqual({ agent: "A-", element: "WALL--", presentation: "--", statut: "E" });
    expect(champsIso13567("Murs")).toBeNull();
  });

  it("table validée, un pas, portée par le delta et le gabarit ; appliquée au PDF / SVG et au DXF de feuille", () => {
    const { m, id } = feuille();
    expect(reglerTableCalques(m, { lignes: [{ balise: "Murs", calque: "Murs/porteurs" }] })).toEqual({ ok: false, erreur: "calque" });
    expect(reglerTableCalques(m, { preregle: "iso-13567", lignes: [{ balise: "Murs", calque: "MURS" }] })).toEqual({ ok: false, erreur: "iso" });
    expect(reglerTableCalques(m, { lignes: [{ balise: "Murs", calque: "A" }, { balise: "Murs", calque: "B" }] })).toEqual({ ok: false, erreur: "doublon" });
    expect(estTableCalques({ lignes: [{ balise: "Murs", calque: "A", autre: 1 }] })).toBe(false);
    const table = { preregle: "iso-13567" as const, lignes: [{ balise: "Murs", calque: "A-WALL----E" }] };
    const r = reglerTableCalques(m, table);
    if (!r.ok) throw new Error(r.erreur);
    expect(lireModelePlanche(JSON.parse(JSON.stringify(r.modele)))?.annotations?.reglages?.calquesAgence).toEqual(table);
    const g = gabaritDeLaPlanche(r.modele, "Agence", "Charte 2026");
    expect(g.calques).toEqual(table);
    const lu = lireGabarit(JSON.stringify(g));
    if (!lu.ok) throw new Error(lu.erreur);
    expect(modeleDepuisGabarit(lu.gabarit, { nom: "g.json", texte: "{}" }).annotations!.reglages!.calquesAgence).toEqual(table);
    const c = composer(r.modele, id);
    expect(c.calques!.find((k) => k.id === "balise:b1")).toEqual({ id: "balise:b1", nom: "A-WALL----E", table: true });
    const dxf = dxfFeuille(c);
    expect(dxf).toContain("\n2\nA-WALL----E\n");
    // Sans table : la balise garde son nom et le DXF ses calques fixes.
    expect(composer(m, id).calques!.find((k) => k.id === "balise:b1")).toEqual({ id: "balise:b1", nom: "Murs" });
    expect(dxfFeuille(composer(m, id))).not.toContain("A-WALL");
    const vide = reglerTableCalques(r.modele, { lignes: [] });
    expect(vide.ok && vide.modele.annotations!.reglages!.calquesAgence).toBeUndefined();
  });
});

describe("Lisibilité avant émission", () => {
  it("feuille d'origine : aucun défaut", () => {
    const { m, id } = feuille();
    expect(controlerLisibilite([composer(m, id)])).toEqual([]);
  });

  it("traits sous 0,13 mm (plume de la table), vue hors du cadre, avec leur zone ; rien n'est corrigé", () => {
    const { m, id } = feuille();
    const p = reglerTablePlumes(m, [{ couleur: "#2f6fd6", plume: 0.05, gris: 100 }]);
    if (!p.ok) throw new Error(p.erreur);
    const loin = modifierFenetre(p.modele, id, "v1", { x: 400 });
    if (!loin.ok) throw new Error(loin.erreur);
    const c = composer(loin.modele, id);
    const d = controlerLisibilite([c]);
    expect(d.map((x) => x.genre).sort()).toEqual(["hors-cadre", "trait-fin"]);
    const fin = d.find((x) => x.genre === "trait-fin")!;
    expect(fin.detail).toBe("0.05 mm");
    expect(fin.zone.x).toBeGreaterThanOrEqual(400);
    expect(c.primitives.some((x) => x.genre === "trait" && x.epaisseur === 0.05)).toBe(true);
  });

  it("textes sous 1,8 mm et cotes superposées", () => {
    const c: CompositionFeuille = {
      largeur: 420,
      hauteur: 297,
      fenetres: [],
      echelles: [],
      primitives: [
        { genre: "texte", x: 50, y: 50, taille: 1.5, texte: "petit" },
        { genre: "texte", x: 100, y: 100, taille: 2.5, texte: "4,00", ancre: "milieu", cote: true },
        { genre: "texte", x: 101, y: 100.5, taille: 2.5, texte: "3,50", ancre: "milieu", cote: true },
        { genre: "texte", x: 200, y: 100, taille: 2.5, texte: "1,00", ancre: "milieu", cote: true },
      ],
    };
    const d = controlerLisibilite([c, c]);
    expect(d.filter((x) => x.page === 0).map((x) => [x.genre, x.detail])).toEqual([["texte-petit", "petit (1.5 mm)"], ["cotes-superposees", "4,00 / 3,50"]]);
    expect(d.filter((x) => x.page === 1)).toHaveLength(2);
  });
});

describe("Fichier hors ligne", () => {
  it("un seul .html : SVG en mm par calques, cases à cocher, zoom, recherche ; aucune ressource externe", () => {
    const { m, id } = feuille();
    const c = composer(m, id);
    const h = htmlHorsLigne(c, "A101 Plan <essai>", LH);
    expect(h.startsWith("<!doctype html>")).toBe(true);
    expect(h).toContain('<html lang="fr">');
    expect(h).toContain("<title>A101 Plan &lt;essai&gt;</title>");
    expect(h).toContain('width="420mm" height="297mm"');
    expect((h.match(/<input type="checkbox" checked data-calque=/g) ?? []).length).toBe(c.calques!.length);
    expect(h).toContain('data-calque="balise:b1"');
    expect(h).toContain('id="recherche"');
    expect(h).not.toMatch(/<script[^>]+src=|<link[^>]+href=|@import|url\(http/);
    expect(h).not.toMatch(/https?:\/\/(?!www\.w3\.org|www\.inkscape\.org)/);
  });
});

describe("Balise de la matière coupée et calques d'agence partagés (remarques de relecture de #604)", () => {
  function boiteCoupee(): { m: Modele; id: Id; w: string } {
    const sol = ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(4, 0, 0), v3(0, 3, 0)).modele;
    const f0 = Object.keys(sol.racine.faces)[0] as Id;
    let m = pousserTirer(sol, f0, sol.racine.faces[f0]!.normale.z > 0 ? 2 : -2).modele;
    m = modifierAnnotations(m, (a) => {
      a.balises["b1"] = { id: "b1", nom: "Murs", couleur: "#2f6fd6", visible: true };
      a.plansDeCoupe["c1"] = { id: "c1", origine: v3(0, 0, 1), normale: v3(0, 0, 1), u: v3(1, 0, 0), w: v3(0, 1, 0), demiU: 3, demiW: 3, actif: true, inverse: false, nom: "RDC" };
    }).modele;
    m = { ...m, racine: { ...m.racine, faces: Object.fromEntries(Object.entries(m.racine.faces).map(([k, f]) => [k, { ...f, balise: "b1" }])) } } as Modele;
    const f = creerFeuille(m, { numero: "A101", nom: "Plan" });
    if (!f.ok) throw new Error("feuille");
    const w = ajouterFenetre(f.modele, f.id, { scene: null, echelle: 50, coupe: null, x: 40, y: 30 });
    if (!w.ok) throw new Error("fenêtre");
    return { m: w.modele, id: f.id, w: w.modele.annotations!.feuilles![f.id]!.fenetres[0]!.id };
  }

  it("le contour et le poché coupés portent la balise de l'objet : calque de la balise, demi-teinte appliquée", () => {
    const { m, id, w } = boiteCoupee();
    const c = composer(m, id);
    const coupes = c.primitives.filter((p) => p.genre === "trait" && p.classe === "coupe");
    expect(coupes.length).toBeGreaterThan(0);
    expect(coupes.every((p) => p.balise === "b1" && p.calque === "balise:b1")).toBe(true);
    expect(c.primitives.filter((p) => p.genre === "poche").every((p) => p.calque === "balise:b1")).toBe(true);
    const r = modifierFenetre(m, id, w, { demiTeinte: ["b1"] });
    if (!r.ok) throw new Error(r.erreur);
    const demi = composer(r.modele, id).primitives.filter((p) => p.genre === "trait" && p.classe === "coupe");
    expect(demi.every((p) => p.genre === "trait" && p.epaisseur === 0.25 && p.couleur !== undefined)).toBe(true);
  });

  it("DXF : un trait caché rangé dans le calque d'agence d'un trait vu garde ses tirets et son épaisseur", () => {
    const { m, id } = feuille();
    const r = reglerTableCalques(m, { lignes: [{ balise: "Murs", calque: "A-MURS" }] });
    if (!r.ok) throw new Error(r.erreur);
    const c = composer(r.modele, id);
    const cache = { genre: "trait" as const, a: { x: 10, y: 10 }, b: { x: 50, y: 10 }, epaisseur: 0.13, classe: "cache" as const, balise: "b1", calque: "balise:b1" };
    const dxf = dxfFeuille({ ...c, primitives: [...c.primitives, cache] });
    const lignes = dxf.split("\n");
    const entites = lignes.map((l, i) => (l === "LINE" && lignes[i - 1] === "0" ? lignes.slice(i, i + 16).join("|") : null)).filter((x): x is string => x !== null && x.includes("|8|A-MURS|"));
    expect(entites.some((e) => e.includes("|6|FADI_TIRETS|370|13|"))).toBe(true);
    expect(entites.filter((e) => !e.includes("|6|")).length).toBeGreaterThan(0);
  });
});

describe("D5 : mesure de la feuille exportée, sans compte ni réseau", () => {
  it("exécute le script HTML : mesure plane malgré le zoom, refus hors cadre et en superposition", () => {
    const { m, id } = feuille();
    const c = composer(m, id);
    const w = c.fenetres[0]!;
    expect(w.mesurePapier).toEqual({ largeur: 80, hauteur: 60 });
    const html = htmlHorsLigne({ ...c, fenetres: [w, { ...w, id: "v2", x: 200 }, { ...w, id: "v3", x: 108 }] }, "Plan", LH);
    expect(html).not.toMatch(/<script[^>]+src=|<link[^>]+href=/);
    const script = /<script>([\s\S]*?)<\/script>/.exec(html)![1]!;
    type Faux = { onclick?: () => void; textContent: string; getAttribute: () => string; setAttribute: (_k: string, v: string) => void };
    const elements = new Map<string, Faux>();
    const element = (id: string) => {
      if (!elements.has(id)) {
        let etat = "false";
        elements.set(id, { textContent: "", getAttribute: () => etat, setAttribute: (_k, v) => { etat = v; } });
      }
      return elements.get(id)!;
    };
    let clic: ((evt: { clientX: number; clientY: number }) => void) | undefined;
    const svg = { style: {}, getScreenCTM: () => ({ inverse: () => ({}) }), addEventListener: (_evt: string, fn: typeof clic) => { clic = fn; } };
    runInNewContext(script, {
      document: { documentElement: { lang: "fr" }, querySelectorAll: () => [], getElementById: (id: string) => id === "feuille"
        ? { clientWidth: 800, querySelector: () => svg, addEventListener: () => {} } : element(id) },
      DOMPoint: class { constructor(readonly x: number, readonly y: number) {} matrixTransform() { return { x: this.x / 2, y: this.y / 2 }; } },
    });
    const toucher = (x: number, y: number) => clic?.({ clientX: x * 2, clientY: y * 2 });
    const statut = () => element("mesure-resultat").textContent;
    element("mesurer").onclick?.();
    toucher(45, 40); toucher(65, 40);
    expect(statut()).toBe("Distance projetée : 1 m");
    toucher(45, 40); toucher(205, 40);
    expect(statut()).toContain("sans ambiguïté");
    toucher(110, 40);
    expect(statut()).toContain("sans ambiguïté");
    toucher(45, 40); toucher(65, 105);
    expect(statut()).toContain("sans ambiguïté");
    expect(htmlHorsLigne({ ...c, fenetres: [{ ...w, perimee: true }] }, "Périmée", LH)).not.toContain('id="mesurer"');
  });
});
