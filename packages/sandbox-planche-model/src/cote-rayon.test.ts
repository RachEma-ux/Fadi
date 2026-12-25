/** PL1-192 : coter le rayon ou le diamètre d'une courbe, sur la même cote, qui suit l'arc. */
import { describe, expect, it } from "vitest";
import type { Cote } from "./annotations.js";
import { controlerCotes, dessinerCote, pointsCote, texteCote, valeurCote } from "./cotes.js";
import { dxfVue } from "./dxf-feuilles.js";
import { ajouterFenetre, creerFeuille, projectionFenetre } from "./feuilles.js";
import { type Id, type Modele, ajouterArc, ajouterPolygone, ajouterSegment, deplacer, deplacerSommets, effacerEntites, grouper, modeleVide, modifierAnnotations, transformer } from "./geometrie-libre.js";
import { machineCotation } from "./outils/cotation.js";
import { clicVers, partie, survolVers } from "./outils/essais-modification.js";
import type { ContexteOutil, Transition } from "./outils/machine.js";
import type { EtatCotation } from "./outils/cotation.js";
import { dist, v3 } from "./vecteur.js";

const R = 1.2;
const surArc = (deg: number, r = R) => v3(r * Math.cos((deg * Math.PI) / 180), r * Math.sin((deg * Math.PI) / 180), 0);
/** Quart de cercle de rayon 1,20 m, en 12 segments, centré à l'origine. */
const arc = (): Modele => ajouterArc(modeleVide(), Array.from({ length: 13 }, (_, i) => surArc(i * 7.5)), { centre: v3(0, 0, 0), rayon: R, normale: v3(0, 0, 1) }).modele;
const cotes = (m: Modele): Cote[] => Object.values(m.annotations?.cotes ?? {});
const laCote = (m: Modele): Extract<Cote, { genre: "diametre" }> => {
  const c = cotes(m)[0];
  if (c?.genre !== "diametre") throw new Error("cote de courbe attendue");
  return c;
};
const texte = (m: Modele, sep: "." | "," = ",") => texteCote(m, laCote(m), 2, sep).texte;
/** Point au milieu d'une corde de l'arc, hors de tout accrochage à un sommet. */
const corde = surArc(33.75, R * Math.cos((3.75 * Math.PI) / 180) );
const surCorde = v3(corde.x + 0.02 * -Math.sin((33.75 * Math.PI) / 180), corde.y + 0.02 * Math.cos((33.75 * Math.PI) / 180), 0);
const poser = (m: Modele, position = v3(1.3, 1.3, 0)) => partie(machineCotation, m).jouer(survolVers(surCorde), clicVers(surCorde), survolVers(position), clicVers(position));
const option = (p: { etat: EtatCotation }, m: Modele, valeur: string) => (machineCotation.configurer!(p.etat, "mesure", valeur, { modele: m, selection: [] } as unknown as ContexteOutil) as Transition<EtatCotation>).etat;

describe("PL1-192 · outil Cotation sur une courbe", () => {
  it("un clic sur un arc prépare un rayon, sur un cercle un diamètre", () => {
    const p = poser(arc());
    expect(laCote(p.modele)).toMatchObject({ mesure: "rayon" });
    expect(laCote(p.modele)).not.toHaveProperty("segment");
    expect(texte(p.modele)).toBe("R 1,20");
    expect(texte(p.modele, ".")).toBe("R 1.20");
    const c = partie(machineCotation, ajouterPolygone(modeleVide(), v3(0, 0, 0), v3(0, 0, 1), 0.6, 24).modele).jouer(clicVers(v3(0.597, 0.05, 0)), clicVers(v3(1, 1, 0)));
    expect(laCote(c.modele)).toMatchObject({ mesure: "diametre" });
    expect(texte(c.modele)).toBe("⌀ 1,20");
  });

  it("pendant la pose : Linéaire, Rayon, Diamètre ; Alt passe de R à ⌀ ; hors d'une courbe, les genres restent", () => {
    const m = arc();
    const p = partie(machineCotation, m).jouer(clicVers(surCorde));
    const ctx = { modele: m, selection: [], separateurDecimal: "," } as unknown as ContexteOutil;
    const vue = (e: EtatCotation) => machineCotation.vue(e, ctx).options!;
    expect(vue(p.etat)).toMatchObject([{ id: "mesure", valeur: "rayon" }]);
    expect(vue(p.etat)[0]!.valeurs.map((v) => v.id)).toEqual(["lineaire", "rayon", "diametre"]);
    const alt = machineCotation.modificateurSeul!(p.etat, "Alt", ctx).etat;
    expect(alt.diametre?.mesure).toBe("diametre");
    expect(machineCotation.modificateurSeul!(alt, "Alt", ctx).etat.diametre?.mesure).toBe("rayon");
    const lineaire = option(p, m, "lineaire");
    expect(lineaire.diametre).toBeNull();
    expect(dist(lineaire.a!, lineaire.b!)).toBeCloseTo(2 * R * Math.sin((3.75 * Math.PI) / 180), 6);
    expect(vue(lineaire)).toMatchObject([{ id: "mesure", valeur: "lineaire" }]);
    expect(option({ etat: lineaire }, m, "diametre").diametre).toMatchObject({ mesure: "diametre" });
    expect(vue(partie(machineCotation, m).etat)).toMatchObject([{ id: "genre", valeur: "lineaire" }]);
  });
});

describe("PL1-192 · clic attiré par un sommet de l'arc", () => {
  it("premier point d'une cote linéaire, comme avant ; Rayon reste proposé et revient sur Linéaire", () => {
    const m = arc();
    const p = partie(machineCotation, m).jouer(clicVers(surArc(45)));
    expect(p.etat).toMatchObject({ etape: 2, diametre: null });
    const ctx = { modele: m, selection: [], separateurDecimal: "," } as unknown as ContexteOutil;
    expect(machineCotation.vue(p.etat, ctx).options).toMatchObject([{ id: "mesure", valeur: "lineaire" }]);
    const rayon = option(p, m, "rayon");
    expect(rayon).toMatchObject({ etape: 3, a: null, diametre: { mesure: "rayon" } });
    const retour = option({ etat: rayon }, m, "lineaire");
    expect(retour).toMatchObject({ etape: 2, sommets: p.etat.sommets });
    const l = p.jouer(clicVers(v3(3, 0, 0)), clicVers(v3(2, -1, 0)));
    expect(cotes(l.modele)[0]).toMatchObject({ genre: "lineaire" });
    expect(l.etat.segment).toBeNull();
  });
});

describe("PL1-192 · la cote suit l'arc", () => {
  const posee = () => poser(arc()).modele;

  it("arc déplacé : même rayon, centre et texte déplacés avec lui", () => {
    const m = posee();
    const apres = deplacer(m, Object.keys(m.racine.aretes), v3(5, 0, 0)).modele;
    const c = laCote(apres);
    expect(pointsCote(apres, c)).toMatchObject({ association: "associee" });
    expect(c.centre.x).toBeCloseTo(5, 9);
    expect(c.position.x).toBeCloseTo(laCote(m).position.x + 5, 9);
    expect(texte(apres)).toBe("R 1,20");
  });

  it("arc mis à l'échelle : le rayon se relit", () => {
    const m = posee();
    const apres = transformer(m, Object.keys(m.racine.aretes), [2, 0, 0, 0, 0, 2, 0, 0, 0, 0, 2, 0, 0, 0, 0, 1]).modele;
    expect(texte(apres)).toBe("R 2,40");
    expect(laCote(apres).rayon).toBeCloseTo(2.4, 9);
  });

  it("arc étiré ou sommet déplacé : « non évalué », jamais un rayon faux", () => {
    const m = posee();
    const etire = transformer(m, Object.keys(m.racine.aretes), [2, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]).modele;
    expect(valeurCote(etire, laCote(etire))).toBeNull();
    expect(texte(etire)).toBe("non évalué");
    expect(dessinerCote(etire, laCote(etire), 0.01, 2, ",")).toMatchObject({ texte: "non évalué", orpheline: false });
    const s = Object.values(m.racine.sommets).find((x) => dist(x.position, surArc(45)) < 1e-9)!;
    const casse = deplacerSommets(m, new Map([[s.id, v3(1, 1, 0)]])).modele;
    expect(texte(casse)).toBe("non évalué");
  });

  it("arc effacé : cote orpheline, signalée comme les autres", () => {
    const m = posee();
    const apres = effacerEntites(m, Object.keys(m.racine.aretes)).modele;
    expect(controlerCotes(apres, 2).orphelines).toEqual([laCote(m).id]);
    expect(dessinerCote(apres, laCote(apres), 0.01, 2, ",")!.orpheline).toBe(true);
  });

  it("arc mis dans un groupe : la cote n'affiche jamais un rayon d'une autre courbe", () => {
    const m = posee();
    const g = grouper(m, Object.keys(m.racine.aretes)).modele;
    expect(["R 1,20", "non évalué"]).toContain(texte(g));
  });

  it("le trait va du centre à l'arc, avec un rappel jusqu'au texte ; le diamètre traverse", () => {
    const m = posee();
    const d = dessinerCote(m, laCote(m), 0.01, 2, ",")!;
    expect(dist(d.lignes[0]![0]!, v3(0, 0, 0))).toBeLessThan(1e-9);
    expect(dist(d.lignes[0]![1]!, surArc(45))).toBeLessThan(1e-9);
    const dia = { ...laCote(m), mesure: "diametre" as const };
    expect(dessinerCote(m, dia, 0.01, 2, ",")!.texte).toBe("⌀ 2,40");
    expect(dist(dessinerCote(m, dia, 0.01, 2, ",")!.lignes[0]![0]!, surArc(225))).toBeLessThan(1e-9);
  });
});

describe("PL1-192 · anciens dessins", () => {
  it("une cote sans « mesure » garde son diamètre, son trait et ne suit pas", () => {
    const m0 = arc();
    const courbe = Object.keys(m0.racine.courbes)[0]!;
    const m = modifierAnnotations(m0, (a) => {
      a.cotes["c9"] = { id: "c9", genre: "diametre", courbe, centre: v3(0, 0, 0), rayon: R, normale: v3(0, 0, 1), position: v3(2, 0, 0) };
    }).modele;
    const apres = transformer(m, Object.keys(m.racine.aretes), [2, 0, 0, 0, 0, 2, 0, 0, 0, 0, 2, 0, 0, 0, 0, 1]).modele;
    expect(laCote(apres)).toEqual(laCote(m));
    expect(texte(apres)).toBe("⌀ 2,40");
    expect(dessinerCote(m, laCote(m), 0.01, 2, ",")!.lignes).toEqual([[v3(0, 0, 0), v3(2, 0, 0)]]);
  });
});

describe("PL1-192 · feuille et DXF de la feuille", () => {
  it("même texte que l'écran dans une vue de dessus", () => {
    const m = poser(arc()).modele;
    const f = creerFeuille(m, { numero: "A01", nom: "Plans" });
    if (!f.ok) throw new Error("feuille");
    const r = ajouterFenetre(f.modele, f.id, { scene: null, echelle: 20, coupe: "aucune", x: 30, y: 30 });
    if (!r.ok) throw new Error(r.erreur);
    const feuille = r.modele.annotations!.feuilles![f.id]!;
    expect(projectionFenetre(r.modele, feuille.fenetres[0]!).cotes.map((c) => c.texte)).toEqual(["R 1,20"]);
    expect(projectionFenetre(r.modele, feuille.fenetres[0]!, { separateur: "." }).cotes.map((c) => c.texte)).toEqual(["R 1.20"]);
    expect(dxfVue(r.modele, feuille, feuille.fenetres[0]!.id)).toContain("R 1,20");
  });
});

describe("PL1-192 · un trait croise la courbe", () => {
  const cercle = () => ajouterPolygone(modeleVide(), v3(0, 0, 0), v3(0, 0, 1), 0.6, 24, { genre: "cercle" }).modele;
  it("cote déjà posée : elle garde son rayon et sa pointe, un ou deux traits au milieu d'une même corde", () => {
    const m = poser(arc()).modele;
    const avant = dessinerCote(m, laCote(m), 0.01, 2, ",");
    const n = ajouterSegment(m, v3(0, 0, 0), v3(2, 1.31, 0)).modele;
    expect(Object.keys(n.racine.sommets).length).toBeGreaterThan(Object.keys(m.racine.sommets).length);
    expect(texte(n)).toBe("R 1,20");
    expect(pointsCote(n, laCote(n)).association).toBe("associee");
    expect(dessinerCote(n, laCote(n), 0.01, 2, ",")).toEqual(avant);
    const deux = ajouterSegment(n, v3(0, 0, 0), v3(2, 1.33, 0)).modele;
    expect(texte(deux)).toBe("R 1,20");
  });
  it("cercle déjà croisé : il se cote toujours en diamètre", () => {
    const m = ajouterSegment(cercle(), v3(-1, 0.05, 0), v3(1, 0.05, 0)).modele;
    const c = partie(machineCotation, m).jouer(clicVers(v3(0.05, 0.597, 0)), clicVers(v3(1, 1, 0)));
    expect(laCote(c.modele)).toMatchObject({ mesure: "diametre" });
    expect(texte(c.modele)).toBe("⌀ 1,20");
  });
  it("un vrai sommet de l'arc tiré hors du cercle reste « non évalué », trait ou non", () => {
    const m = ajouterSegment(poser(arc()).modele, v3(0, 0, 0), v3(2, 1.31, 0)).modele;
    const s = Object.values(m.racine.sommets).find((x) => dist(x.position, surArc(60)) < 1e-9)!.id;
    expect(valeurCote(deplacerSommets(m, new Map([[s, surArc(60, 1.4)]])).modele, laCote(m))).toBeNull();
  });
  it("arc effacé : un autre arc du même cercle ne reprend pas la cote", () => {
    const m0 = poser(arc()).modele;
    const m = ajouterArc(m0, Array.from({ length: 13 }, (_, i) => surArc(180 + i * 7.5)), { centre: v3(0, 0, 0), rayon: R, normale: v3(0, 0, 1) }).modele;
    const n = effacerEntites(m, m.racine.courbes[laCote(m).courbe]!.aretes as Id[]).modele;
    expect(Object.keys(n.racine.courbes)).toHaveLength(1);
    expect(pointsCote(n, laCote(n)).association).toBe("orpheline");
  });
});
