/**
 * (C2, volet D, D4c) Repérage sur la feuille : points coordonnés et tableau, carroyage, notes repérées et légende,
 * surfaces hachurées, symboles du gabarit et flèches de principe.
 */
import { describe, expect, it } from "vitest";
import { REGLAGES_DEFAUT } from "./annotations.js";
import { gabaritDeLaPlanche, lireGabarit, symbolesGabarit } from "./balises-l4.js";
import { lireModelePlanche } from "./delta.js";
import { ajouterFenetre, ajouterFleche, ajouterSurface, composerFeuille, creerFeuille, definirNote, modifierFenetre, modifierSurface, modifierSymbole, poserNote, poserPointCoordonne, poserSymbole, poserTableauPoints, retirerNote, retirerPointCoordonne, svgFeuille } from "./feuilles.js";
import { type Id, type Modele, ajouterRectangle, creerGroupeDepuisFaces, modeleVide, modifierAnnotations } from "./geometrie-libre.js";
import { csvPoints, legendeNotes, lignesPoints, noteProposee, pasCarroyage, aireSurfaceFenetre, traitsSymbole } from "./reperage-feuille.js";
import { v3 } from "./vecteur.js";

const L = { projet: "Projet", phase: "Phase", titre: "Titre", date: "Date", numero: "N°", indice: "Indice", echelles: "Échelles", vueDessus: "Vue de dessus" };
const ok = <T extends { ok: boolean }>(r: T): Extract<T, { ok: true }> => {
  if (!r.ok) throw new Error(JSON.stringify(r));
  return r as Extract<T, { ok: true }>;
};

/** Rectangle de 20 × 10 m, une feuille, une fenêtre de dessus au 1:200. */
function base(): { m: Modele; f: Id; w: string } {
  const m0 = ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(20, 0, 0), v3(0, 10, 0)).modele;
  const f = ok(creerFeuille(m0, { numero: "A01", nom: "Plan" }));
  const w = ok(ajouterFenetre(f.modele, f.id, { scene: null, echelle: 200, coupe: null, x: 40, y: 40 }));
  return { m: w.modele, f: f.id, w: w.id };
}
const avecPointDeBase = (m: Modele, altitude?: number): Modele =>
  modifierAnnotations(m, (a) => void (a.reglages = { ...(a.reglages ?? REGLAGES_DEFAUT), pointDeBase: { e: 2_600_000, n: 1_200_000, systeme: "EPSG:2056", rotation: 0 }, ...(altitude !== undefined ? { emplacement: { ...(a.reglages?.emplacement ?? {}), altitude } as never } : {}) })).modele;
const feuille = (m: Modele, f: Id) => m.annotations!.feuilles![f]!;
const svg = (m: Modele, f: Id) => svgFeuille(composerFeuille(m, feuille(m, f), L));

describe("points coordonnés (212)", () => {
  it("D5 : le tableau lié suit un sommet déplacé, conserve les points fixes et signale une référence disparue", () => {
    const { m, f, w } = base();
    const sommet = Object.keys(m.racine.sommets)[0]!;
    const original = m.racine.sommets[sommet]!;
    const a = ok(poserPointCoordonne(m, f, w, original.position, sommet));
    const b = ok(poserPointCoordonne(a.modele, f, w, v3(20, 10, 0)));
    const t = ok(poserTableauPoints(b.modele, f, { x: 300, y: 40, systeme: "local" }));
    const mod = { ...t.modele, racine: { ...t.modele.racine, sommets: { ...t.modele.racine.sommets, [sommet]: { ...original, position: v3(3, 4, 0) } } } };
    expect(lignesPoints(mod, feuille(mod, f), "local", ",")?.lignes).toEqual([["P1", "3,000", "4,000", "0,000"], ["P2", "20,000", "10,000", "0,000"]]);
    expect(csvPoints(mod, feuille(mod, f), "local", ",")).toContain("P1;3,000;4,000;0,000");
    expect(lireModelePlanche(JSON.parse(JSON.stringify(t.modele)))?.annotations?.feuilles?.[f]?.fenetres[0]?.pointsCoordonnes?.[0]?.sommet).toBe(sommet);
    const { [sommet]: _absent, ...sommets } = t.modele.racine.sommets;
    const sans = { ...t.modele, racine: { ...t.modele.racine, sommets } };
    expect(csvPoints(sans, feuille(sans, f), "local", ",")).toContain("P1;non évaluée;non évaluée;non évaluée");
    expect(poserPointCoordonne(sans, f, w, original.position, sommet)).toEqual({ ok: false, erreur: "points" });
  });

  it("P1, P2 numérotés sur la feuille ; tableau local, projeté refusé sans point de base", () => {
    const { m, f, w } = base();
    const a = ok(poserPointCoordonne(m, f, w, v3(0, 0, 0)));
    const b = ok(poserPointCoordonne(a.modele, f, w, v3(20, 10, 0)));
    expect(b.numero).toBe(2);
    const t = lignesPoints(b.modele, feuille(b.modele, f), "local", ",")!;
    expect(t.lignes).toEqual([["P1", "0,000", "0,000", "0,000"], ["P2", "20,000", "10,000", "0,000"]]);
    expect(poserTableauPoints(b.modele, f, { x: 300, y: 40, systeme: "projete" })).toEqual({ ok: false, erreur: "point-de-base" });
    expect(lignesPoints(b.modele, feuille(b.modele, f), "projete", ",")).toBeNull();
    const tab = ok(poserTableauPoints(b.modele, f, { x: 300, y: 40, systeme: "local" }));
    const s = svg(tab.modele, f);
    expect(s).toContain(">P2<");
    expect(s).toContain(">20,000<");
    // Retrait : P1 part, P2 garde son numéro ; le suivant est P3.
    const r = ok(retirerPointCoordonne(tab.modele, f, 1));
    expect(ok(poserPointCoordonne(r.modele, f, w, v3(1, 1, 0))).numero).toBe(3);
  });

  it("projeté : E, N du point de base, H « non évaluée » sans altitude de référence ; CSV avec le système en tête", () => {
    const { m, f, w } = base();
    const p = ok(poserPointCoordonne(avecPointDeBase(m), f, w, v3(20, 10, 0)));
    const t = lignesPoints(p.modele, feuille(p.modele, f), "projete", ".")!;
    expect(t.entete).toEqual(["N°", "E", "N", "H"]);
    expect(t.lignes[0]).toEqual(["P1", "2600020.000", "1200010.000", "non évaluée"]);
    expect(csvPoints(p.modele, feuille(p.modele, f), "projete", ".", undefined, { altitude: 42.84, systemeVertical: "EGM2008", statut: "estimee" })).toContain(";42.840");
    const csv = csvPoints(p.modele, feuille(p.modele, f), "projete", ".")!;
    expect(csv.split("\n")[0]).toBe("# Système EPSG:2056, origine E 2600000.000 N 1200000.000");
    expect(csv.split("\n")[1]).toBe("N°;E;N;H");
    const avecH = lignesPoints(avecPointDeBase(p.modele, 450), feuille(p.modele, f), "projete", ".")!;
    expect(avecH.lignes[0]![3]).toBe("450.000");
  });
});

describe("carroyage (110)", () => {
  it("sans point de base : « système non déclaré », rien tracé ; avec : croisillons tous les 10 m au 1:200 et valeurs E, N", () => {
    const { m, f, w } = base();
    const c = ok(modifierFenetre(m, f, w, { carroyage: true }));
    expect(svg(c.modele, f)).toContain("système non déclaré");
    const s = svg(avecPointDeBase(c.modele), f);
    expect(s).not.toContain("système non déclaré");
    expect(s).toContain(">E 2 600 010<");
    expect(s).toContain(">N 1 200 010<");
    expect([pasCarroyage(100), pasCarroyage(500), pasCarroyage(2500)]).toEqual([10, 50, 100]);
  });
});

describe("notes repérées (R-003)", () => {
  it("table du projet, bulle posée, légende par lot, « article non lié », note proposée par la matière", () => {
    const { m, f, w } = base();
    const n1 = ok(definirNote(m, { code: "M2", texte: "Enduit minéral", lot: "Maçonnerie", materiau: "mat1" }));
    const n2 = ok(definirNote(n1.modele, { code: "C1", texte: "Chape", lot: "Chapes", article: "CFC 281.1" }));
    expect(definirNote(n2.modele, { code: "M2", texte: "x", lot: "y" })).toEqual({ ok: false, erreur: "note" });
    const p1 = ok(poserNote(n2.modele, f, w, n1.id, v3(5, 0, 0)));
    const p2 = ok(poserNote(p1.modele, f, w, n2.id, v3(10, 5, 0)));
    const lg = legendeNotes(p2.modele, feuille(p2.modele, f));
    expect(lg.map((x) => x.lot)).toEqual(["Chapes", "Maçonnerie"]);
    expect(lg[1]!.notes[0]).toEqual({ code: "M2", texte: "Enduit minéral", article: "article non lié" });
    const s = svg(p2.modele, f);
    expect(s).toContain(">M2<");
    expect(s).toContain("C1  Chape (CFC 281.1)");
    // Proposée d'office : la note dont la matière est celle de l'objet ; aucune pour un objet sans matière liée.
    const g = creerGroupeDepuisFaces(p2.modele, [[[v3(30, 0, 0), v3(31, 0, 0), v3(31, 1, 0)]]], { materiau: "mat1" });
    expect(noteProposee(g.modele, g.occurrence!)?.code).toBe("M2");
    const g2 = creerGroupeDepuisFaces(g.modele, [[[v3(40, 0, 0), v3(41, 0, 0), v3(41, 1, 0)]]]);
    expect(noteProposee(g2.modele, g2.occurrence!)).toBeNull();
    // Retirer la note retire ses bulles ; le document reste lisible.
    const r = ok(retirerNote(p2.modele, n1.id));
    expect(feuille(r.modele, f).fenetres[0]!.notes!.map((x) => x.note)).toEqual([n2.id]);
    expect(lireModelePlanche(JSON.parse(JSON.stringify(r.modele)))).not.toBeNull();
  });
});

describe("surfaces hachurées (100)", () => {
  it("contour de la fenêtre, légende et aire calculée, motif du document, modifiée puis retirée", () => {
    const { m, f, w } = base();
    const c = [{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 3 }, { x: 0, y: 3 }];
    expect(aireSurfaceFenetre(c)).toBe(12);
    const s = ok(ajouterSurface(m, f, w, c, "Terrasse"));
    expect(svg(s.modele, f)).toContain("Terrasse · 12,00 m²");
    expect(ajouterSurface(m, f, w, c, "x", "h404" as Id)).toEqual({ ok: false, erreur: "surface" });
    const r = ok(modifierSurface(s.modele, f, w, s.id, { legende: "Dallage" }));
    expect(svg(r.modele, f)).toContain("Dallage · 12,00 m²");
    const z = ok(modifierSurface(r.modele, f, w, s.id, null));
    expect(feuille(z.modele, f).fenetres[0]!.surfaces).toBeUndefined();
  });
});

describe("symboles 2D et flèches (159)", () => {
  const svgArbre = '<svg viewBox="0 0 10 10"><circle cx="5" cy="5" r="5"/><line x1="0" y1="5" x2="10" y2="5"/><path d="M5 0 L5 10 C 1 1 2 2 3 3"/></svg>';
  const svgArbreSimple = '<svg viewBox="0 0 10 10"><circle cx="5" cy="5" r="5"/><line x1="0" y1="5" x2="10" y2="5"/></svg>';
  const gabarit = JSON.stringify({ format: "fadi-gabarit/1", nom: "Agence", source: "Essai", balises: [{ nom: "A", couleur: "#000000" }], symboles: [{ nom: "Arbre", svg: svgArbre, taille: 6, reel: true }, { nom: "Arbre simple", svg: svgArbreSimple, taille: 6, reel: true }] });

  it("D5 : le détail type d’agence est conservé à l’import, à la réouverture et au réexport du gabarit", () => {
    const { m, f, w } = base();
    const donnees = JSON.parse(gabarit);
    donnees.symboles[1].categorie = "detail-type";
    const texte = JSON.stringify(donnees);
    const g = modifierAnnotations(m, (a) => {
      a.balises["b1"] = { id: "b1", nom: "A", couleur: "#000000", visible: true };
      a.reglages = { ...(a.reglages ?? REGLAGES_DEFAUT), gabarit: { nom: "Agence", source: "Essai", nomFichier: "agence.json", texte, scenesTypes: [] } };
    }).modele;
    const rouvert = lireModelePlanche(JSON.parse(JSON.stringify(g)))!;
    expect(symbolesGabarit(rouvert).map((x) => x.categorie ?? null)).toEqual([null, "detail-type"]);
    const exporte = ok(lireGabarit(JSON.stringify(gabaritDeLaPlanche(rouvert, "Agence", "Essai"))));
    expect(exporte.gabarit.symboles).toEqual(symbolesGabarit(rouvert));
    const pose = ok(poserSymbole(rouvert, f, { nom: "Arbre simple", x: 100, y: 100, rotation: 0, taille: 6, fenetre: w }));
    expect(feuille(pose.modele, f).symboles?.[0]?.nom).toBe("Arbre simple");
    donnees.symboles[1].categorie = "inconnue";
    expect(lireGabarit(JSON.stringify(donnees)).ok).toBe(false);
  });

  it("SVG lu en traits (cercle, ligne, chemin) ; une courbe est signalée ignorée", () => {
    const t = traitsSymbole(svgArbre);
    expect(t.traits.length).toBe(24 + 1 + 1);
    expect(t.ignores).toBe(1);
    expect(lireGabarit(gabarit).ok).toBe(true);
    expect(lireGabarit(JSON.stringify({ ...JSON.parse(gabarit), symboles: [{ nom: "x", svg: "<svg/>", taille: 0 }] })).ok).toBe(false);
  });

  it("aucun symbole sans gabarit ; posé en mètres réels à l'échelle de la fenêtre, tourné ; flèche de principe", () => {
    const { m, f, w } = base();
    expect(poserSymbole(m, f, { nom: "Arbre", x: 100, y: 100, rotation: 0, taille: 6, fenetre: w })).toEqual({ ok: false, erreur: "symbole" });
    const g = modifierAnnotations(m, (a) => void (a.reglages = { ...(a.reglages ?? REGLAGES_DEFAUT), gabarit: { nom: "Agence", source: "Essai", nomFichier: "agence.json", texte: gabarit, scenesTypes: [] } })).modele;
    // Rien d'omis en silence : le symbole dont une courbe n'est pas lue est refusé, nommément.
    expect(poserSymbole(g, f, { nom: "Arbre", x: 100, y: 100, rotation: 0, taille: 6, fenetre: w })).toEqual({ ok: false, erreur: "symbole-incomplet" });
    const s = ok(poserSymbole(g, f, { nom: "Arbre simple", x: 100, y: 100, rotation: 0, taille: 6, fenetre: w }));
    const c = composerFeuille(s.modele, feuille(s.modele, f), L);
    // 6 m au 1:200 = 30 mm : la ligne horizontale du symbole va de x = 85 à x = 115.
    expect(c.primitives.some((p) => p.genre === "trait" && Math.abs(p.a.x - 85) < 1e-6 && Math.abs(p.b.x - 115) < 1e-6)).toBe(true);
    const t = ok(modifierSymbole(s.modele, f, s.id, { rotation: 450 }));
    expect(feuille(t.modele, f).symboles![0]!.rotation).toBe(90);
    const fl = ok(ajouterFleche(t.modele, f, [{ x: 50, y: 50 }, { x: 80, y: 50 }, { x: 80, y: 70 }]));
    expect(ajouterFleche(t.modele, f, [{ x: 1, y: 1 }])).toEqual({ ok: false, erreur: "fleche" });
    expect(lireModelePlanche(JSON.parse(JSON.stringify(fl.modele)))).not.toBeNull();
  });
});
