/** L’assembleur est un outil de fabrication du paquet, distinct de son hôte Sandbox. */
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { concevoirEscalierV2, repartirTrajetEscalier, type ParametresTypologieEscalierV2 } from "@parcours/sandbox-planche-model";
import { assembler, texteDuPaquet } from "../extensions/escaliers/assembler.mjs";

const contenu = readFileSync(new URL("../extensions/escaliers/escaliers.fadi-addon.json", import.meta.url), "utf8");
const PAQUET = JSON.parse(contenu);

describe("extension « Escaliers » — assemblage", () => {
  it("le paquet versionné est exactement l'assemblage de ses sources", () => {
    expect(contenu).toBe(texteDuPaquet());
    expect(PAQUET).toEqual(assembler());
  });

  it("produit les mêmes octets et les mêmes marches historiques hors ligne", () => {
    const a = assembler(), b = assembler();
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    const temoins = JSON.parse(readFileSync(new URL("./modules/sandbox/planche/fixtures/escaliers-f074-contours-historiques.json", import.meta.url), "utf8"));
    const calculer = (code: string) => runInNewContext(code + "\nJSON.stringify(temoins.map(t => marches(t.entree)))", {
      temoins, planche: { sur() {}, panneau: { sur() {} } },
    });
    expect(calculer(a.code)).toBe(calculer(b.code));
    expect(JSON.parse(calculer(a.code))).toEqual(temoins.map((t: { marches: unknown }) => t.marches));
  });

  // F07.4 P5 : le paquet hors ligne calcule les marches radiales et le tracé comme Planche, au bit près.
  const base = { hauteurM: 3, contremarches: 16, gironM: .27, largeurM: .9, epaisseurM: .12, materiau: "beton", contexte: "interieur" } as const;
  const RADIAUX: readonly ParametresTypologieEscalierV2[] = [
    { ...base, type: "helicoidal", rayonInterieurM: .4, sens: "gauche", degagementEntreToursM: 2.1 },
    { ...base, type: "helicoidal", rayonInterieurM: .35, sens: "droite", fouleeM: .5, degagementEntreToursM: 2.1 },
    { ...base, hauteurM: 5.6, contremarches: 30, gironM: .25, largeurM: .8, type: "helicoidal", rayonInterieurM: .3, sens: "gauche", degagementEntreToursM: 2.1 },
    { ...base, contremarches: 10, gironM: .28, largeurM: 1, type: "courbe", rayonInterieurM: 1.2, sens: "droite", fouleeM: .4 },
  ];
  const hors = (code: string, expression: string, donnees: unknown) => JSON.parse(runInNewContext(`${code}\nJSON.stringify(${expression})`, {
    donnees, planche: { sur() {}, panneau: { sur() {} } },
  }) as string);

  it.each(RADIAUX.map(p => [`${p.type} ${"sens" in p ? p.sens : ""}`, p] as const))("marches radiales identiques à Planche : %s", (_nom, p) => {
    if (!("rayonInterieurM" in p) || (p.type !== "courbe" && p.type !== "helicoidal")) throw Error("cas radial attendu");
    const entree = { type: p.type, n: p.contremarches, H: p.hauteurM, g: p.gironM, w: p.largeurM, epaisseur: p.epaisseurM,
      rayonInterieur: p.rayonInterieurM, sens: p.sens, ...(p.fouleeM === undefined ? {} : { foulee: p.fouleeM }),
      ...(p.type === "helicoidal" ? { degagementEntreTours: p.degagementEntreToursM } : {}) };
    const paquet = hors(assembler().code, "FadiEscaliersCalcul.marchesRadiales(donnees)", entree);
    const planche = concevoirEscalierV2(p);
    if (!planche.ok || !paquet.ok) throw Error("conception attendue");
    expect(paquet.marches).toEqual(planche.conception.surfaces.map(s => ({ contour: s.contourM, dessus: s.dessusM })));
    expect(paquet.ligneFoulee).toEqual(planche.conception.ligneFouleeM);
    expect([...paquet.arrivee, p.hauteurM]).toEqual(Object.values(planche.conception.arriveesM[0]!));
  });

  it("refus radial et tracé de courbe identiques à Planche", () => {
    const code = assembler().code;
    expect(hors(code, "FadiEscaliersCalcul.marchesRadiales(donnees)", { type: "courbe", n: 16, H: 3, g: .27, w: .9, epaisseur: .12, rayonInterieur: .4, sens: "gauche" }))
      .toEqual({ ok: false, erreur: "rotation" });
    const trajet = { pointsM: [[0, 0], [3, 0], [3, 2]], largeurM: 1, fouleeM: .5, contremarches: 6, coteInterieur: "gauche" } as const;
    expect(hors(code, "FadiEscaliersCalcul.repartirTrajetEscalier(donnees)", trajet)).toEqual(repartirTrajetEscalier(trajet));
  });
});
