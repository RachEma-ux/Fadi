/** Cas 4, lot C3, étape 5a : hauteur libre la plus basse de toute la surface d'un local, avec son lieu et son obstacle. */
import { describe, expect, it } from "vitest";
import {
  type Modele, ajouterFaceContour, ajouterRectangle, boiteOccurrence, deplacer, grouper, masquerEntites, modeleVide, modifierAnnotations, modifierDefinition, pousserTirer, rattacherOccurrencesNiveau,
} from "./geometrie-libre.js";
import { hauteurDejaLue, surfaceSousHauteur } from "./hauteur-libre.js";
import { creerLocal, mesurerLocal, modifierFauxPlafond } from "./locaux.js";
import { ajouterNiveau, modifierSolFini } from "./niveaux.js";
import { verifierProgramme } from "./planche-c3-programme.js";
import { v3 } from "./vecteur.js";

const ok = <T extends { ok: boolean }>(r: T): Extract<T, { ok: true }> => {
  if (!r.ok) throw new Error(JSON.stringify(r));
  return r as Extract<T, { ok: true }>;
};
const nouvelles = (a: Modele, b: Modele) => Object.keys(b.racine.faces).filter((f) => !a.racine.faces[f]);
/** Boîte groupée : coin bas (x, y, z), dimensions, classe IFC choisie. */
function boite(m: Modele, [x, y, z]: number[], [l, p, h]: number[], classe?: string): { m: Modele; id: string } {
  const r = ajouterRectangle(m, v3(x!, y!, 50), v3(l!, 0, 0), v3(0, p!, 0)).modele;
  const s = pousserTirer(r, nouvelles(m, r)[0]!, h!).modele;
  const g = grouper(s, nouvelles(m, s));
  const b = boiteOccurrence(g.modele, g.occurrence)!;
  let n = deplacer(g.modele, [g.occurrence], v3(0, 0, z! - b.min.z)).modele;
  if (classe) n = modifierDefinition(n, n.racine.occurrences[g.occurrence]!.definition, { classeIfc: { classe } }).modele;
  return { m: n, id: g.occurrence };
}
/** Séjour 5 × 4 au rez, dalle de 0,25 sous R+1 (+2,85), sol fini 0, faux plafond 0 : 2,60 m partout. */
function sejour(o: { dalle?: number[]; fauxPlafond?: number; etage?: boolean } = {}) {
  const a = ok(ajouterNiveau(modeleVide(), { nom: "RDC", altitude: 0, hauteur: 2.85 }));
  let m = a.modele;
  let r1: string | null = null;
  if (o.etage !== false) {
    const b = ok(ajouterNiveau(m, { nom: "R+1", altitude: 2.85, hauteur: 2.85 }));
    m = b.modele;
    r1 = b.id;
  }
  m = ok(modifierSolFini(m, a.id, 0)).modele;
  const r = ajouterRectangle(m, v3(0, 0, 0), v3(5, 0, 0), v3(0, 4, 0)).modele;
  const l = ok(creerLocal(r, nouvelles(m, r)[0]!, { numero: "1", nom: "Séjour" }));
  m = ok(modifierFauxPlafond(l.modele, l.id, o.fauxPlafond ?? 0)).modele;
  if (r1) {
    const d = boite(m, [-1, -1, 2.6], o.dalle ?? [7, 6, 0.25]);
    m = rattacherOccurrencesNiveau(d.m, [d.id], r1).modele;
  }
  return { m, local: l.id };
}
const mesure = (m: Modele, l: string) => mesurerLocal(m, m.annotations!.locaux![l]!);
const bas = (m: Modele, l: string) => mesure(m, l).plusBasse;
const critere = (local: string, valeur: number) => ({ local, libelle: "Hauteur libre", grandeur: "hauteurLibre" as const, critere: { source: "Essai", sens: "minimum" as const, valeur } });

describe("hauteur libre la plus basse", () => {
  it("une poutre loin du centre fait la hauteur, et le contrôle n'est plus satisfait à tort", () => {
    const x = sejour();
    expect(bas(x.m, x.local)).toMatchObject({ etat: "evaluee", hauteur: 2.6, nature: "objet" });
    expect(verifierProgramme(x.m, [critere(x.local, 2.5)])[0]!.etat).toBe("satisfait");
    const p = boite(x.m, [0, 0.2, 2.3], [5, 0.3, 0.3], "IfcBeam");
    const b = bas(p.m, x.local);
    expect(b).toMatchObject({ etat: "evaluee", hauteur: 2.3, nature: "poutre", objet: p.id });
    expect(b.point!.y).toBeGreaterThan(0.2);
    expect(b.point!.y).toBeLessThan(0.5);
    expect(b.point!.z).toBeCloseTo(2.3, 9);
    expect(verifierProgramme(p.m, [critere(x.local, 2.5)])[0]).toMatchObject({ mesure: 2.3, etat: "ecart" });
    expect(surfaceSousHauteur(p.m, p.m.annotations!.locaux![x.local]!, mesure(p.m, x.local).niveau, mesure(p.m, x.local).dalle, 2.5)).toBeCloseTo(1.5, 6);
  });

  it("une gaine suspendue compte, même masquée dans la vue ; sans classe, la hauteur n'est pas donnée", () => {
    const x = sejour();
    const g = boite(x.m, [4.5, 3.5, 2.12], [0.3, 0.3, 0.2], "IfcDuctSegment");
    expect(bas(g.m, x.local)).toMatchObject({ hauteur: 2.12, nature: "gaine" });
    expect(bas(masquerEntites(g.m, [g.id]).modele, x.local)).toMatchObject({ hauteur: 2.12 });
    // Hors du contour : rien ne change.
    expect(bas(deplacer(g.m, [g.id], v3(3, 0, 0)).modele, x.local)).toMatchObject({ hauteur: 2.6 });
    // Lampe, tableau ou poutre ? Le dessin ne le dit pas : le lieu est montré, aucun contrôle n'est « satisfait ».
    const sans = boite(x.m, [4.5, 3.5, 2.12], [0.3, 0.3, 0.2]);
    expect(bas(sans.m, x.local)).toMatchObject({ etat: "non-evaluee", motif: "objet-suspendu", objet: sans.id });
    expect(bas(sans.m, x.local).point!.z).toBeCloseTo(2.12, 9);
    const declare = modifierAnnotations(sans.m, (a) => { a.locaux[x.local] = { ...a.locaux[x.local]!, hauteur: 2.6 }; }).modele;
    expect(verifierProgramme(declare, [{ ...critere(x.local, 2.5), grandeur: "hauteur" }])[0]).toMatchObject({ etat: "non-evalue", reserve: "suspendu" });
  });

  it("le faux plafond saisi descend la dalle, pas une gaine dessinée plus bas", () => {
    const x = sejour({ fauxPlafond: 0.2 });
    expect(bas(x.m, x.local)).toMatchObject({ hauteur: 2.4, nature: "faux-plafond" });
    expect(bas(boite(x.m, [1, 1, 2.45], [1, 1, 0.1]).m, x.local)).toMatchObject({ hauteur: 2.4, nature: "faux-plafond" });
    expect(bas(boite(x.m, [1, 1, 2.2], [1, 1, 0.1], "IfcDuctSegment").m, x.local)).toMatchObject({ hauteur: 2.2, nature: "gaine" });
  });

  it("mobilier posé au sol : hors calcul s'il est classé, « non évalué » avec son lieu s'il ne l'est pas", () => {
    const x = sejour();
    // Une table : un plateau et un pied, dans un seul groupe.
    const table = (classe?: string) => {
      const plateau = boite(x.m, [1, 1, 0.72], [1, 1, 0.03]);
      const pied = boite(plateau.m, [1.4, 1.4, 0], [0.2, 0.2, 0.72]);
      const g = grouper(pied.m, [plateau.id, pied.id]);
      return classe ? modifierDefinition(g.modele, g.modele.racine.occurrences[g.occurrence]!.definition, { classeIfc: { classe } }).modele : g.modele;
    };
    expect(bas(table("IfcFurniture"), x.local)).toMatchObject({ etat: "evaluee", hauteur: 2.6 });
    const b = bas(table(), x.local);
    expect(b).toMatchObject({ etat: "non-evaluee", motif: "objet-non-classe" });
    expect(b.point!.z).toBeCloseTo(0.72, 9);
    expect(mesure(table(), x.local).hauteurLibre).toBeNull();
    expect(verifierProgramme(table(), [critere(x.local, 0.5)])[0]!.etat).toBe("non-evalue");
    // Un bloc plein posé au sol n'a rien dessous : il ne fait pas de hauteur.
    expect(bas(boite(x.m, [1, 1, 0], [0.5, 0.5, 1]).m, x.local)).toMatchObject({ hauteur: 2.6 });
  });

  it("une partie du local sans rien au-dessus : « non évalué », jamais la hauteur du reste", () => {
    const x = sejour({ dalle: [4, 6, 0.25] });
    const b = bas(x.m, x.local);
    expect(b).toMatchObject({ etat: "non-evaluee", motif: "couverture-partielle" });
    expect(b.point!.x).toBeGreaterThan(3);
    const vide = sejour({ etage: false });
    expect(bas(vide.m, vide.local)).toMatchObject({ motif: "sans-couverture" });
  });

  it("sous rampant, au dernier niveau : le point bas est au pied de la pente", () => {
    const x = sejour({ etage: false });
    // Un pan de x = 0 (1,40 m) à x = 5 (3,40 m).
    const f = ajouterFaceContour(x.m, [v3(0, 0, 1.4), v3(5, 0, 3.4), v3(5, 4, 3.4), v3(0, 4, 1.4)], v3(-2, 0, 5)).modele;
    const g = grouper(f, nouvelles(x.m, f));
    const m = modifierDefinition(g.modele, g.modele.racine.occurrences[g.occurrence]!.definition, { classeIfc: { classe: "IfcRoof" } }).modele;
    const b = bas(m, x.local);
    expect(b).toMatchObject({ etat: "evaluee", nature: "rampant" });
    expect(mesure(m, x.local).hauteurLibre).toBeCloseTo(1.4, 9);
    expect(b.point!.x).toBeCloseTo(0, 9);
    // 1,80 m est atteint à x = 1 : 1 × 4 m² dessous.
    const l = mesure(m, x.local);
    expect(surfaceSousHauteur(m, l.local, l.niveau, l.dalle, 1.8)).toBeCloseTo(4, 6);
    // Un faux plafond saisi sans dalle à laquelle le rapporter : non évalué.
    expect(bas(ok(modifierFauxPlafond(m, x.local, 0.1)).modele, x.local)).toMatchObject({ motif: "faux-plafond-sans-dalle" });
  });

  it("un fichier externe lié n'est pas lu : « non évalué »", () => {
    const x = sejour();
    const m = modifierAnnotations(x.m, (a) => {
      a.references = { r1: { id: "r1", nom: "Lot CVC", format: "ifc", fichier: { id: "sbxref_1", empreinte: "0".repeat(64), taille: 1 }, echelle: 1, placement: { x: 0, y: 0, z: 0, rotation: 0 }, verrouille: false, visible: true, opacite: 1, version: 1, chargeLe: "2026-12-22", triangles: 1, tolerance: null } };
    }).modele;
    expect(bas(m, x.local)).toMatchObject({ etat: "non-evaluee", motif: "reference", nom: "Lot CVC" });
  });
});

describe("contrôles qui s'appuient sur une hauteur", () => {
  const exiger = (local: string, grandeur: "hauteur" | "volume", valeur: number) => ({ ...critere(local, valeur), grandeur });
  it("hauteur déclarée : « satisfait » retiré dès qu'un obstacle passe sous la valeur demandée", () => {
    const x = sejour();
    const m = modifierAnnotations(x.m, (a) => { a.locaux[x.local] = { ...a.locaux[x.local]!, hauteur: 2.6 }; }).modele;
    expect(verifierProgramme(m, [exiger(x.local, "hauteur", 2.5)])[0]).toMatchObject({ etat: "satisfait", reserve: null });
    const p = boite(m, [0, 0.2, 2.3], [5, 0.3, 0.3], "IfcBeam").m;
    expect(verifierProgramme(p, [exiger(x.local, "hauteur", 2.5)])[0]).toMatchObject({ mesure: 2.6, etat: "non-evalue", reserve: "obstacle" });
    expect(verifierProgramme(p, [exiger(x.local, "hauteur", 2.2)])[0]).toMatchObject({ etat: "satisfait" });
  });
  it("hauteur mesurée au centre : jamais « satisfait » si le reste du local n'est pas lu, ni pour le volume", () => {
    const x = sejour();
    // Un plafond nu de la racine au-dessus du centre seulement.
    const m = ajouterRectangle(x.m, v3(1, 1, 2.5), v3(3, 0, 0), v3(0, 2, 0)).modele;
    expect(mesure(m, x.local)).toMatchObject({ hauteur: 2.5, origineHauteur: "mesuree", hauteurLibre: 2.5 });
    expect(verifierProgramme(m, [exiger(x.local, "hauteur", 2.4)])[0]!.etat).toBe("satisfait");
    const troue = modifierAnnotations(m, (a) => { const { fauxPlafond: _f, ...l } = a.locaux[x.local]!; a.locaux[x.local] = l; }).modele;
    expect(verifierProgramme(troue, [exiger(x.local, "hauteur", 2.4), exiger(x.local, "volume", 10)]).map((r) => [r.etat, r.reserve])).toEqual([["non-evalue", "centre"], ["non-evalue", "centre"]]);
  });
  it("marge signée et surface sous le seuil", () => {
    const x = sejour();
    const p = boite(x.m, [0, 0.2, 2.3], [5, 0.3, 0.3], "IfcBeam").m;
    const [r] = verifierProgramme(p, [critere(x.local, 2.5)]);
    expect(r!.marge).toBeCloseTo(-0.2, 9);
    expect(r!.sousSeuil).toBeCloseTo(1.5, 6);
    expect(verifierProgramme(p, [critere(x.local, 2.2)])[0]).toMatchObject({ etat: "satisfait", sousSeuil: 0 });
  });
});

describe("conduits de fluides", () => {
  type Conduit = NonNullable<NonNullable<Modele["annotations"]>["fluides"]>["conduits"][number];
  /** Un conduit de (-1, 2) à (6, 2), au-dessus du séjour. */
  const conduit = (m: Modele, c: Partial<Conduit>): Modele => modifierAnnotations(m, (a) => { a.fluides = {
    reseaux: [{ id: "r1", nom: "Air", nature: "air", couleur: "#336699", ecoulement: false }], piquages: [],
    equipements: [{ id: "e1", origine: { genre: "equipement", element: "essai", version: 1, source: "Essai" }, ports: [{ id: "a", x: -1, y: 2, section: null }, { id: "b", x: 6, y: 2, section: null }] }],
    conduits: [{ id: "c1", numero: 3, reseau: "r1", depart: { equipement: "e1", port: "a" }, arrivee: { equipement: "e1", port: "b" }, coins: [],
      section: { forme: "gaine", largeur: 400, hauteur: 200 }, altitude: 2.4, pente: 0, ...c }],
  }; }).modele;

  it("une gaine passe sous la dalle : sa sous-face limite la hauteur, elle est nommée par son numéro ou son repère", () => {
    const { m, local } = sejour();
    const a = bas(conduit(m, {}), local);
    expect(a).toMatchObject({ etat: "evaluee", hauteur: 2.3, nature: "gaine", nom: "3" });
    if (a.point) expect([a.point.y > 1.8 && a.point.y < 2.2, a.point.x >= 0 && a.point.x <= 5]).toEqual([true, true]);
    expect(bas(conduit(m, { balise: "SOUF-1" }), local)).toMatchObject({ nom: "SOUF-1" });
  });
  it("un tuyau en pente est lu à son point le plus bas dans le local, pas à son extrémité dehors", () => {
    const { m, local } = sejour();
    // Axe à 2,50 au départ (x = −1), 1 % vers le bas : 2,44 en x = 5, moins le rayon de 5 cm.
    const r = bas(conduit(m, { section: { forme: "tuyau", diametre: 100 }, altitude: 2.5, pente: -1 }), local);
    expect(r).toMatchObject({ etat: "evaluee", nature: "tuyau" });
    if (r.etat === "evaluee") expect(r.hauteur).toBeCloseTo(2.39, 4);
  });
  it("section, altitude ou pente non saisie au-dessus du local : non évalué, avec le lieu ; ailleurs, sans effet", () => {
    const { m, local } = sejour();
    for (const c of [{ altitude: null }, { pente: null }, { section: { forme: "gaine", largeur: 400, hauteur: null } }] satisfies Partial<Conduit>[]) {
      expect(bas(conduit(m, c), local)).toMatchObject({ etat: "non-evaluee", motif: "conduit-incomplet", nom: "3" });
    }
    // Sous le sol du local, ou à l'étage : hors du local même sans section.
    for (const altitude of [-0.5, 5]) expect(bas(conduit(m, { altitude, section: { forme: "tuyau", diametre: null } }), local)).toMatchObject({ etat: "evaluee", hauteur: 2.6 });
    const detour = conduit(m, { altitude: null, coins: [{ x: -1, y: 9 }, { x: 6, y: 9 }] });
    expect(bas(detour, local)).toMatchObject({ etat: "evaluee", hauteur: 2.6 });
  });
});

describe("vrai bâtiment : portes, faces inversées, maillages fins", () => {
  /** Retourne toutes les faces d'un groupe : contours et normales, comme un import aux normales inversées. */
  const inverser = (m: Modele, id: string): Modele => {
    const n = structuredClone(m) as unknown as { definitions: Record<string, { contenu: { faces: Record<string, { exterieur: string[]; trous: string[][]; normale: { x: number; y: number; z: number } }> } }> };
    for (const f of Object.values(n.definitions[m.racine.occurrences[id]!.definition]!.contenu.faces)) {
      f.exterieur.reverse();
      f.trous.forEach((t) => t.reverse());
      f.normale = { x: -f.normale.x, y: -f.normale.y, z: -f.normale.z };
    }
    return n as unknown as Modele;
  };
  /** Tuyau horizontal le long de x, d'axe (y, z), à `n` côtés. */
  const tuyau = (m: Modele, d: number, n: number, z: number): Modele => {
    const p = (x: number, i: number) => v3(x, 2 + (d / 2) * Math.cos((2 * Math.PI * i) / n), z + (d / 2) * Math.sin((2 * Math.PI * i) / n));
    let r = m;
    for (let i = 0; i < n; i++) {
      const a = (2 * Math.PI * (i + 0.5)) / n;
      r = ajouterFaceContour(r, [p(1, i), p(4, i), p(4, i + 1), p(1, i + 1)], v3(0, Math.cos(a), Math.sin(a))).modele;
    }
    const g = grouper(r, nouvelles(m, r));
    return modifierDefinition(g.modele, g.modele.racine.occurrences[g.occurrence]!.definition, { classeIfc: { classe: "IfcPipeSegment" } }).modele;
  };

  it("le linteau d'un mur en bordure ne compte pas ; un linteau ou une poutre dans le local compte", () => {
    const x = sejour();
    // Mur de 20 cm le long de y = 0, dans lequel le contour entre : deux jambages et un linteau à 2,10 m.
    const mur = (y: number) => {
      const a = boite(x.m, [0, y, 0], [2, 0.2, 2.6]);
      const b = boite(a.m, [2.9, y, 0], [2.1, 0.2, 2.6]);
      const c = boite(b.m, [2, y, 2.1], [0.9, 0.2, 0.5]);
      const g = grouper(c.m, [a.id, b.id, c.id]);
      return modifierDefinition(g.modele, g.modele.racine.occurrences[g.occurrence]!.definition, { classeIfc: { classe: "IfcWall" } }).modele;
    };
    for (const y of [-0.1, 0]) expect(bas(mur(y), x.local)).toMatchObject({ etat: "evaluee", hauteur: 2.6 });
    expect(bas(mur(1.9), x.local)).toMatchObject({ etat: "evaluee", hauteur: 2.1, nature: "mur" });
    expect(bas(boite(x.m, [0, 0, 2.1], [5, 0.2, 0.5], "IfcBeam").m, x.local)).toMatchObject({ hauteur: 2.1, nature: "poutre" });
    expect(bas(boite(x.m, [0, 0, 2.1], [5, 0.2, 0.5], "IfcWall").m, x.local)).toMatchObject({ hauteur: 2.1, nature: "mur" });
  });

  it("faces inversées, seules ou groupées avec un mur posé au sol : même hauteur, jamais « satisfait » à tort", () => {
    const x = sejour();
    for (const inverse of [false, true]) {
      const p = boite(x.m, [0, 2, 2.1], [5, 0.3, 0.5], "IfcBeam");
      const poutre = inverse ? inverser(p.m, p.id) : p.m;
      expect(bas(poutre, x.local)).toMatchObject({ etat: "evaluee", hauteur: 2.1, nature: "poutre" });
      const m = boite(poutre, [-0.2, 0, 0], [0.2, 4, 2.6], "IfcWall");
      const g = grouper(m.m, [p.id, m.id]).modele;
      expect(bas(g, x.local)).toMatchObject({ etat: "evaluee", hauteur: 2.1, nature: "poutre" });
      expect(verifierProgramme(g, [critere(x.local, 2.2)])[0]!.etat).toBe("ecart");
    }
  });

  it("un obstacle finement maillé compte comme un maillage grossier", () => {
    const x = sejour();
    for (const [d, n] of [[0.1, 8], [0.05, 128], [0.02, 64], [0.01, 32]] as const) {
      const r = bas(tuyau(x.m, d, n, 2), x.local);
      expect(r).toMatchObject({ etat: "evaluee", nature: "tuyau" });
      if (r.etat === "evaluee") expect(Math.abs(r.hauteur - (2 - d / 2))).toBeLessThan(0.005);
    }
  });

  it("sanitaires suspendus et muret enfoncé dans le sol ne comptent pas ; une volée d'escalier est dite, pas mesurée", () => {
    const x = sejour();
    expect(bas(boite(x.m, [1, 1, 0.6], [0.5, 0.4, 0.2], "IfcSanitaryTerminal").m, x.local)).toMatchObject({ hauteur: 2.6 });
    expect(bas(boite(x.m, [1, 1, -0.05], [2, 0.2, 1.1], "IfcWall").m, x.local)).toMatchObject({ hauteur: 2.6 });
    const f = ajouterFaceContour(x.m, [v3(1, 1, 0.02), v3(4, 1, 2), v3(4, 2, 2), v3(1, 2, 0.02)], v3(-1.98, 0, 3)).modele;
    const g = grouper(f, nouvelles(x.m, f));
    const m = modifierDefinition(g.modele, g.modele.racine.occurrences[g.occurrence]!.definition, { classeIfc: { classe: "IfcStairFlight" } }).modele;
    expect(bas(m, x.local)).toMatchObject({ etat: "non-evaluee", motif: "escalier" });
  });

  it("une dalle très découpée se lit en un temps court, et un trou s'y voit", () => {
    const x = sejour({ etage: false });
    // 100 morceaux jointifs de 50 × 40 cm ; un seul retiré laisse un trou.
    const morceaux = (sauf: number) => {
      let r = x.m;
      for (let i = 0; i < 100; i++) if (i !== sauf) r = ajouterFaceContour(r, [[0, 0], [0.5, 0], [0.5, 0.4], [0, 0.4]].map(([a, b]) => v3((i % 10) * 0.5 + a!, Math.floor(i / 10) * 0.4 + b!, 2.6)), v3(0, 0, 1)).modele;
      const g = grouper(r, nouvelles(x.m, r));
      return modifierDefinition(g.modele, g.modele.racine.occurrences[g.occurrence]!.definition, { classeIfc: { classe: "IfcSlab" } }).modele;
    };
    const pleine = morceaux(-1);
    const t = performance.now();
    expect(bas(pleine, x.local)).toMatchObject({ etat: "evaluee", hauteur: 2.6 });
    expect(performance.now() - t).toBeLessThan(2000);
    const b = bas(morceaux(52), x.local);
    expect(b).toMatchObject({ etat: "non-evaluee", motif: "couverture-partielle" });
    expect([b.point!.x > 1 && b.point!.x < 1.5, b.point!.y > 2 && b.point!.y < 2.4]).toEqual([true, true]);
  });

  it("la mesure d'un local ne calcule pas sa hauteur libre tant que personne ne la lit, puis la garde", () => {
    const x = sejour();
    const l = x.m.annotations!.locaux![x.local]!;
    const ligne = mesurerLocal(x.m, l);
    expect([ligne.surface, hauteurDejaLue(x.m, l)]).toEqual([20, false]);
    expect(ligne.plusBasse).toBe(mesurerLocal(x.m, l).plusBasse);
    expect(hauteurDejaLue(x.m, l)).toBe(true);
  });
});
