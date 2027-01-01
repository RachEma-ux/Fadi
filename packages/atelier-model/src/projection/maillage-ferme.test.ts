import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CONTRAT_COMMANDES, appliquerLot, type Commande } from "../commandes/index.js";
import { importerModeleNatif, type JeuNatif } from "../import/natif.js";
import { modeleVide } from "../modele.js";
import { m, pt } from "../unites.js";
import { maillageObjet, type Maillage } from "./maillage.js";

/** Arêtes parcourues plus souvent dans un sens que dans l'autre : aucune si le corps est fermé et ses faces cohérentes. */
function aretesOuvertes(ma: Pick<Maillage, "positions" | "indices">): number {
  const cle = (i: number) => [0, 1, 2].map((k) => Math.round(ma.positions[3 * i + k]! * 1e6)).join(",");
  const aretes = new Map<string, number>();
  for (let k = 0; k < ma.indices.length; k += 3) for (const [a, b] of [[0, 1], [1, 2], [2, 0]] as const) {
    const p = cle(ma.indices[k + a]!), q = cle(ma.indices[k + b]!);
    if (p === q) continue;
    const c = p < q ? `${p}|${q}` : `${q}|${p}`;
    aretes.set(c, (aretes.get(c) ?? 0) + (p < q ? 1 : -1));
  }
  return [...aretes.values()].filter((v) => v !== 0).length;
}

function volumeSigne(ma: Pick<Maillage, "positions" | "indices">): number {
  const p = (i: number) => [ma.positions[3 * i]!, ma.positions[3 * i + 1]!, ma.positions[3 * i + 2]!] as const;
  let v = 0;
  for (let k = 0; k < ma.indices.length; k += 3) {
    const [a, b, c] = [p(ma.indices[k]!), p(ma.indices[k + 1]!), p(ma.indices[k + 2]!)];
    v += a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0]);
  }
  return v / 6;
}

const carre = (x: number, y: number, c: number) => [pt(x, y), pt(x + c, y), pt(x + c, y + c), pt(x, y + c)];
const solide = (params: Record<string, unknown>) => corps("objet.creer", { classe: "solide", params: { trous: [], ferme: true, hauteur: m(1), ...params } });
const corps = (type: string, params: Record<string, unknown>) => {
  const commands: Commande[] = [
    { type: "niveau.creer", params: { id: "n", nom: "R", elevation: 0, hauteur: 3 } },
    { type, params: { id: "s", niveauId: "n", ...params } } as Commande,
  ];
  const { etat } = appliquerLot(modeleVide(), { requestId: "r", baseRevision: 0, contract: CONTRAT_COMMANDES, label: "r", commands });
  return maillageObjet(etat, etat.objets["s"]!)!;
};

describe("corps extrudés fermés, faces vers l'extérieur, quel que soit le sens du tracé", () => {
  const dehors = carre(0, 0, 4), trou = carre(1, 1, 1), envers = <T,>(l: readonly T[]) => [...l].reverse();
  it.each([
    ["contour direct", dehors, [], 16], ["contour indirect", envers(dehors), [], 16],
    ["contour direct, trou direct", dehors, [trou], 15], ["contour direct, trou indirect", dehors, [envers(trou)], 15],
    ["contour indirect, trou direct", envers(dehors), [trou], 15], ["contour indirect, trou indirect", envers(dehors), [envers(trou)], 15],
  ] as const)("%s", (_nom, contour, trous, volume) => {
    const ma = solide({ contour, trous });
    expect(aretesOuvertes(ma)).toBe(0);
    expect(volumeSigne(ma)).toBeCloseTo(volume, 9);
  });

  it("en dépouille, dans les deux sens de tracé", () => {
    const [a, b] = [dehors, envers(dehors)].map((contour) => solide({ contour, depouille: { value: 10, unit: "deg" } }));
    for (const ma of [a!, b!]) expect(aretesOuvertes(ma)).toBe(0);
    expect(volumeSigne(b!)).toBeCloseTo(volumeSigne(a!), 9);
    expect(volumeSigne(a!)).toBeGreaterThan(0);
  });

  it.each(["monopente", "bipente"] as const)("toiture %s, dans les deux sens de tracé", (type) => {
    const rect = [pt(0, 0), pt(8, 0), pt(8, 6), pt(0, 6)];
    for (const contour of [rect, envers(rect)]) {
      const ma = corps("toiture.creer", { contour, type, pente: { value: 30, unit: "deg" }, epaisseur: m(0.2) });
      expect(aretesOuvertes(ma)).toBe(0);
      expect(volumeSigne(ma)).toBeCloseTo(9.6, 9);
    }
  });

  it("profil vertical, dans les deux sens de tracé", () => {
    const profil = [{ s: 0, z: 3 }, { s: 6, z: 3 }, { s: 3, z: 6 }];
    for (const p of [profil, envers(profil)]) for (const cote of ["gauche", "droite"]) {
      const ma = solide({ contour: carre(0, 0, 1), profilVertical: { a: pt(0, 0), b: pt(10, 0), profil: p, profondeur: m(0.3), cote } });
      expect(aretesOuvertes(ma)).toBe(0);
      expect(volumeSigne(ma)).toBeCloseTo(2.7, 9);
    }
  });
});

it("P.118 : dalles, toitures et solides sont tous fermés", () => {
  const jeu = JSON.parse(readFileSync(new URL("../../../../apps/api/src/data/examples/p118-native-model.json", import.meta.url), "utf8")) as JeuNatif;
  const { modele } = importerModeleNatif(jeu);
  const corps = Object.values(modele.objets).filter((o) => o.classe === "dalle" || o.classe === "toiture" || o.classe === "solide");
  const maillages = corps.flatMap((o) => { const ma = maillageObjet(modele, o); return ma ? [{ id: o.id, ma }] : []; });
  expect(maillages.length).toBeGreaterThan(800);
  expect(maillages.filter(({ ma }) => aretesOuvertes(ma) > 0).map(({ id }) => id)).toEqual([]);
}, 60_000);
