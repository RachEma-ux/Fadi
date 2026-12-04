import { describe, expect, it } from "vitest";
import { grouper, modeleVide, ajouterRectangle, type Modele } from "./geometrie-libre.js";
import { compterGroupes, groupesUtiles, lireTraceColle, nomGroupeFichier, poserTracesGroupes, rapportCollage, texteRapport } from "./echanges-l6.js";
import { REPERE_DU_MODELE } from "./reperes.js";
import { v3 } from "./vecteur.js";

/** Logo d'essai : un symbole (2 tracés) qui contient une feuille (1 tracé), des lettres (4 tracés), un groupe vide,
 * un texte refusé, des remplissages déclarés par l'élément ou hérités du groupe. */
const LOGO = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape" width="200mm" height="100mm" viewBox="0 0 200 100">
  <g id="Symbole" fill="#1d5c4f">
    <rect x="0" y="0" width="40" height="40"/>
    <circle cx="20" cy="20" r="10" fill="none"/>
    <g inkscape:label="Feuille" transform="translate(5,5)"><path d="M0 0 L10 0 L10 10 Z"/></g>
  </g>
  <g data-name="Lettres">
    <rect x="50" y="0" width="10" height="40" style="fill:#000;stroke:none"/>
    <rect x="70" y="0" width="10" height="40"/>
    <rect x="90" y="0" width="10" height="40"/>
    <rect x="110" y="0" width="10" height="40"/>
  </g>
  <g><text x="0" y="90">Agence</text></g>
  <line x1="0" y1="95" x2="200" y2="95"/>
</svg>`;

const occurrencesDe = (m: Modele, defId?: string) => Object.values(defId ? m.definitions[defId]!.contenu.occurrences : m.racine.occurrences);
const nomDe = (m: Modele, occ: { definition: string }) => m.definitions[occ.definition]!.nom;

describe("F15, lot 1 — lecture des groupes d'un SVG", () => {
  const l = lireTraceColle(LOGO)!;
  it("groupes relevés dans l'ordre, nommés par inkscape:label, data-name ou id, sinon « Groupe n »", () => {
    expect(l.groupes).toEqual([
      { nom: "Symbole", parent: null },
      { nom: "Feuille", parent: 0 },
      { nom: "Lettres", parent: null },
      { nom: "Groupe 1", parent: null },
    ]);
    expect(l.traces.map((t) => t.groupe)).toEqual([0, 0, 1, 2, 2, 2, 2, undefined]);
  });
  it("groupes utiles : tracés directs ; un groupe sans tracé est écarté", () => {
    expect(groupesUtiles(l)).toEqual([2, 1, 4, null]);
    expect(compterGroupes(l)).toEqual({ groupes: 3, imbriques: 1 });
  });
  it("remplissages comptés (déclarés ou hérités, « none » exclu) ; refus par genre ; unité lue", () => {
    expect(l.remplissages).toBe(3);
    expect(l.refuses).toBe(1);
    expect(l.genresRefuses).toEqual(["texte"]);
    expect(l.unite).toBe("mm");
  });
  it("un groupe parent vide mais dont l'enfant porte un tracé reste utile", () => {
    const x = lireTraceColle('<svg><g id="A"><g id="B"><line x1="0" y1="0" x2="1" y2="0"/></g></g></svg>')!;
    expect(groupesUtiles(x)).toEqual([0, 1]);
    expect(compterGroupes(x)).toEqual({ groupes: 2, imbriques: 1 });
  });
  it("nom du groupe d'un fichier : le nom sans l'extension .svg", () => {
    expect(nomGroupeFichier("logo-agence.svg")).toBe("logo-agence");
    expect(nomGroupeFichier("Plan.SVG")).toBe("Plan");
    expect(nomGroupeFichier(".svg")).toBe(".svg");
  });
  it("rapport du collage : couleurs de remplissage omises", () => {
    const r = rapportCollage(l, "2026-11-29");
    expect(r.lignes.find((x) => x.cle === "remplissages")).toEqual({ cle: "remplissages", ecrits: null, omis: 3, approches: null, refuses: null });
    expect(texteRapport(r)).toContain("Couleurs de remplissage");
    const sansCouleur = lireTraceColle('<svg><path d="M0 0 L1 0"/></svg>')!;
    expect(rapportCollage(sansCouleur, "2026-11-29").lignes.some((x) => x.cle === "remplissages")).toBe(false);
  });
});

describe("F15, lot 1 — pose avec les groupes", () => {
  const l = lireTraceColle(LOGO)!;
  const base = { metresParUnite: 0.001, echelle: 1, repere: REPERE_DU_MODELE };
  it("fichier : un groupe englobant nommé d'après le fichier, les groupes imbriqués comme dans le SVG", () => {
    const r = poserTracesGroupes(modeleVide(), l, { ...base, garderGroupes: true, nomFichier: "logo-agence" });
    const m = r.modele;
    const racine = occurrencesDe(m);
    expect(racine).toHaveLength(1);
    expect(nomDe(m, racine[0]!)).toBe("logo-agence");
    expect(r.crees).toEqual([racine[0]!.id]);
    expect(r.groupes).toBe(3);
    const englobant = m.definitions[racine[0]!.definition]!;
    expect(occurrencesDe(m, englobant.id).map((o) => nomDe(m, o))).toEqual(["Symbole", "Lettres"]);
    // Le trait hors groupe reste dans l'englobant.
    expect(Object.keys(englobant.contenu.aretes)).toHaveLength(1);
    const symbole = occurrencesDe(m, englobant.id).find((o) => nomDe(m, o) === "Symbole")!;
    expect(occurrencesDe(m, symbole.definition).map((o) => nomDe(m, o))).toEqual(["Feuille"]);
    const lettres = m.definitions[occurrencesDe(m, englobant.id).find((o) => nomDe(m, o) === "Lettres")!.definition]!;
    // Quatre rectangles fermés : quatre faces, prêtes pour Pousser/Tirer.
    expect(Object.keys(lettres.contenu.faces)).toHaveLength(4);
    // Unité × échelle : 120 mm → 0,12 m.
    const xs = Object.values(lettres.contenu.sommets).map((s) => s.position.x);
    expect(Math.max(...xs)).toBeCloseTo(0.12, 12);
    // Aucun « Groupe 1 » vide posé.
    expect(Object.values(m.definitions).some((d) => d.nom === "Groupe 1")).toBe(false);
  });
  it("case décochée : tout dans le groupe du fichier, sans sous-groupe", () => {
    const r = poserTracesGroupes(modeleVide(), l, { ...base, garderGroupes: false, nomFichier: "logo-agence" });
    const racine = occurrencesDe(r.modele);
    expect(racine).toHaveLength(1);
    expect(r.groupes).toBe(0);
    expect(occurrencesDe(r.modele, racine[0]!.definition)).toHaveLength(0);
  });
  it("collage : les groupes posés au premier niveau, sans englobant ; le reste comme avant", () => {
    const r = poserTracesGroupes(modeleVide(), l, { ...base, garderGroupes: true });
    const racine = occurrencesDe(r.modele);
    expect(racine.map((o) => nomDe(r.modele, o))).toEqual(["Symbole", "Lettres"]);
    expect(Object.keys(r.modele.racine.aretes)).toHaveLength(1);
    expect(r.crees).toEqual(expect.arrayContaining(racine.map((o) => o.id)));
  });
  it("collage sans groupe et case décochée : arêtes à la racine (comportement du collage)", () => {
    const r = poserTracesGroupes(modeleVide(), l, { ...base, garderGroupes: false });
    expect(occurrencesDe(r.modele)).toHaveLength(0);
    expect(Object.keys(r.modele.racine.faces).length).toBeGreaterThan(4);
  });
  it("dans un groupe ouvert : le groupe du fichier est créé dans ce groupe", () => {
    const m0 = ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(1, 0, 0), v3(0, 1, 0)).modele;
    const hote = grouper(m0, [...Object.keys(m0.racine.faces), ...Object.keys(m0.racine.aretes)], { nom: "Hôte" });
    const r = poserTracesGroupes(hote.modele, l, { ...base, garderGroupes: true, nomFichier: "logo-agence", dans: hote.occurrence });
    const hoteDef = r.modele.definitions[occurrencesDe(r.modele)[0]!.definition]!;
    expect(occurrencesDe(r.modele, hoteDef.id).map((o) => nomDe(r.modele, o))).toEqual(["logo-agence"]);
  });
});
