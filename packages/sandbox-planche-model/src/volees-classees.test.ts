import { describe, expect, it } from "vitest";
import { ajouterRectangle, grouper, modeleVide, modifierDefinition, type Id, type Modele } from "./geometrie-libre.js";
import { construireGrapheVisite } from "./graphe-visite.js";
import { geometrieVisible } from "./inference.js";
import { creerLocal } from "./locaux.js";
import { ajouterNiveau } from "./niveaux.js";
import { v3 } from "./vecteur.js";
import { lireVoleesClassees, monteesClassees } from "./volees-classees.js";

type Classe = "volee" | "palier" | null;
const MARCHE = 0.15, GIRON = 0.3;

/** Objet fait de rectangles horizontaux [x, y, z, longueur, largeur], puis classé. */
function objet(m: Modele, nom: string, classe: Classe, plats: readonly (readonly [number, number, number, number, number])[]): Modele {
  let suite = m;
  for (const [x, y, z, l, p] of plats) suite = ajouterRectangle(suite, v3(x, y, z), v3(l, 0, 0), v3(0, p, 0)).modele;
  const g = grouper(suite, Object.keys(suite.racine.faces).filter((id) => !m.racine.faces[id]), { nom });
  if (!classe) return g.modele;
  const definition = Object.keys(g.modele.definitions).find((id) => !m.definitions[id])!;
  return modifierDefinition(g.modele, definition, { classeIfc: classe === "volee" ? { classe: "IfcStairFlight" } : { classe: "IfcSlab", predefini: "LANDING" } } as Parameters<typeof modifierDefinition>[2]).modele;
}
/** Dix marches de `z0` + une marche, vers +x (`sens` 1) ou −x. */
const marches = (x: number, y: number, z0: number, sens: 1 | -1) =>
  Array.from({ length: 10 }, (_, i) => [sens > 0 ? x + i * GIRON : x - (i + 1) * GIRON, y, z0 + (i + 1) * MARCHE, GIRON, 1] as const);

function local(m: Modele, nom: string, x: number, y: number, z: number, l: number, p: number): { modele: Modele; id: Id } {
  const sol = ajouterRectangle(m, v3(x, y, z), v3(l, 0, 0), v3(0, p, 0)).modele;
  const r = creerLocal(sol, Object.keys(sol.racine.faces).find((id) => !m.racine.faces[id])!, { numero: nom, nom, hauteur: 2.9 });
  if (!r.ok) throw new Error("local");
  return r;
}

/** Deux volées et un palier intermédiaire : bas à x < 0, demi-tour à x = 3, arrivée à x < 0 et z = 3. */
function cage(palier: Classe) {
  let m = modeleVide();
  for (const [nom, altitude] of [["Bas", 0], ["Haut", 3]] as const) {
    const n = ajouterNiveau(m, { nom, altitude, hauteur: 3 });
    if (!n.ok) throw new Error("niveau");
    m = n.modele;
  }
  const bas = local(m, "Entrée", -4, 0, 0, 4, 1), haut = local(bas.modele, "Étage", -4, 1.2, 3, 4, 1);
  m = objet(haut.modele, "Volée 1", "volee", marches(0, 0, 0, 1));
  m = objet(m, "Volée 2", "volee", marches(3, 1.2, 1.5, -1));
  m = objet(m, "Repos", palier, [[3, 0, 1.5, 1.2, 2.2]]);
  return { m, bas: bas.id, haut: haut.id };
}
const lire = (m: Modele) => lireVoleesClassees(m, geometrieVisible(m, { avecCheminsOccurrences: true }).faces);

describe("escaliers dessinés librement puis classés", () => {
  it("lit les marches, le pied et la tête de chaque volée", () => {
    const { volees, paliers, illisibles } = lire(cage("palier").m);
    expect(illisibles).toEqual([]);
    expect(paliers).toHaveLength(1);
    expect(volees.map((v) => v.marches.length)).toEqual([10, 10]);
    const [v] = volees;
    expect(v!.bas).toBeCloseTo(0, 6);
    expect(v!.haut).toBeCloseTo(1.5, 6);
    expect(v!.pied.x).toBeCloseTo(-0.15, 6);
    expect(v!.tete.x).toBeCloseTo(3.15, 6);
  });

  it("enchaîne deux volées par leur palier, jamais sans lui", () => {
    const avec = lire(cage("palier").m), sans = lire(cage(null).m);
    expect(monteesClassees(avec.volees, avec.paliers).map((x) => x.volees.length)).toEqual([2]);
    expect(monteesClassees(sans.volees, sans.paliers).map((x) => x.volees.length)).toEqual([1, 1]);
  });

  it("relie deux étages de la visite, dans l'ordre de la montée", () => {
    const { m, bas, haut } = cage("palier");
    const g = construireGrapheVisite(m);
    const l = g.liaisons.filter((x) => x.genre === "escalier");
    expect(l).toHaveLength(1);
    expect([l[0]!.de, l[0]!.vers]).toEqual([bas, haut]);
    expect(l[0]!.chemin[0]!.z).toBeCloseTo(0, 6);
    expect(l[0]!.chemin.at(-1)!.z).toBeCloseTo(3, 6);
  });

  it("refuse les volées dont le palier n'est pas classé, avec un motif pour chacune", () => {
    const g = construireGrapheVisite(cage(null).m);
    expect(g.liaisons.filter((x) => x.genre === "escalier")).toEqual([]);
    expect(g.indisponibilites.filter((x) => x.genre === "escalier").map((x) => x.motif)).toEqual(["raccord-indisponible", "raccord-indisponible"]);
  });

  it("signale une volée sans marches lisibles", () => {
    const g = construireGrapheVisite(objet(modeleVide(), "Pan", "volee", [[0, 0, 0, 1, 1]]));
    expect(g.indisponibilites.map((x) => [x.genre, x.motif])).toEqual([["escalier", "geometrie-indisponible"]]);
  });
});
