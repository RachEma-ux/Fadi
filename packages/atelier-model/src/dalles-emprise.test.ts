import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CONTRAT_COMMANDES, appliquerLot, type Commande } from "./commandes/index.js";
import { ecartsDallesEmprise, ecartsMursEmprise, TOLERANCE_RIVE_EMPRISE } from "./dalles-emprise.js";
import { aire, type Vec } from "./geometrie.js";
import { importerModeleNatif, type JeuNatif } from "./import/natif.js";
import { modeleVide, type ModeleAtelier } from "./modele.js";
import { m, pt } from "./unites.js";
import { collisions } from "./versions.js";

const rect = (x: number, y: number, l: number, h: number) => [pt(x, y), pt(x + l, y), pt(x + l, y + h), pt(x, y + h)];
const avecEmprise = (etat: ModeleAtelier, sommets: Vec[] | null): ModeleAtelier => ({
  ...etat,
  site: { ...etat.site, emprise: sommets ? { sommets: sommets.map((p) => pt(p.x, p.y)), sommetsCadastraux: [], champs: {} } : null },
});
const modele = (...dalles: { id: string; contour: Vec[] }[]) =>
  appliquerLot(modeleVide(), {
    requestId: "dalles", baseRevision: 0, contract: CONTRAT_COMMANDES, label: "dalles",
    commands: [
      { type: "niveau.creer", params: { id: "n", nom: "Rez", elevation: 0, hauteur: 3 } },
      ...dalles.map((d): Commande => ({ type: "dalle.creer", params: { id: d.id, niveauId: "n", nom: d.id, contour: d.contour, trous: [], epaisseur: m(0.25) } })),
    ],
  }).etat;

describe("DALLES-P118 : écart dalle / emprise", () => {
  const emprise = rect(0, 0, 20, 10);

  it("une dalle de plateau calée sur l'emprise est conforme ; décalée d'un centimètre, elle est signalée", () => {
    const etat = avecEmprise(modele({ id: "cale", contour: rect(0, 0, 20, 10) }, { id: "large", contour: rect(-0.01, -0.01, 20.02, 10.02) }, { id: "rentree", contour: rect(0.01, 0.01, 19.98, 9.98) }), emprise);
    const r = Object.fromEntries(ecartsDallesEmprise(etat).map((e) => [e.dalleId, e]));
    expect(r["cale"]).toMatchObject({ etat: "conforme", plateau: true, debord: 0, ecartRive: 0, aireDalle: 200, aireEmprise: 200 });
    expect(r["large"]).toMatchObject({ etat: "ecart", plateau: true });
    expect(r["large"]!.etat === "ecart" && r["large"]!.debord).toBeCloseTo(0.01 * Math.SQRT2, 9);
    expect(r["rentree"]).toMatchObject({ etat: "ecart", plateau: true, debord: 0 });
    expect(r["rentree"]!.etat === "ecart" && r["rentree"]!.ecartRive).toBeCloseTo(0.01 * Math.SQRT2, 9);
    const c = collisions(etat).filter((x) => x.type === "dalle-emprise");
    expect(c.map((x) => x.objets[0])).toEqual(["large", "rentree"]);
    expect(c[0]!.message).toBe("dalle large du niveau « Rez » : déborde de l'emprise de 0.014 m (dalle 200.6 m², emprise 200 m²)");
    expect(c[1]!.message).toBe("dalle rentree du niveau « Rez » : rive à 0.014 m de l'emprise (dalle 199.4 m², emprise 200 m²)");
  });

  it("une dalle partielle n'a pas à suivre la rive, mais ne doit pas déborder", () => {
    const etat = avecEmprise(modele({ id: "mezz", contour: rect(2, 2, 6, 6) }, { id: "balcon", contour: rect(15, 8, 3, 4) }), emprise);
    const r = Object.fromEntries(ecartsDallesEmprise(etat).map((e) => [e.dalleId, e]));
    expect(r["mezz"]).toMatchObject({ etat: "conforme", plateau: false, debord: 0, ecartRive: null });
    expect(r["balcon"]).toMatchObject({ etat: "ecart", plateau: false, debord: 2, ecartRive: null });
  });

  it("sous la tolérance, rien n'est signalé", () => {
    const d = TOLERANCE_RIVE_EMPRISE / 2;
    const etat = avecEmprise(modele({ id: "d", contour: rect(-d / 2, 0, 20, 10) }), emprise);
    expect(ecartsDallesEmprise(etat)[0]).toMatchObject({ etat: "conforme" });
  });

  it("sans emprise déclarée : « non évalué », jamais un écart inventé", () => {
    const etat = avecEmprise(modele({ id: "d", contour: rect(0, 0, 30, 30) }), null);
    expect(ecartsDallesEmprise(etat)).toEqual([{ dalleId: "d", niveauId: "n", etat: "non-evalue", motif: "emprise-absente" }]);
    expect(collisions(etat).filter((x) => x.type === "dalle-emprise")).toEqual([]);
  });

  it("témoin P.118 : les cinq dalles de plateau suivent l'emprise corrigée de 671,908 m², la mezzanine reste dedans", () => {
    const jeu = JSON.parse(readFileSync(new URL("../../../apps/api/src/data/examples/p118-native-model.json", import.meta.url), "utf8")) as JeuNatif;
    const etat = importerModeleNatif(jeu).modele;
    expect(aire(etat.site.emprise!.sommets)).toBeCloseTo(671.908, 3);
    expect(etat.site.emprise!.champs).toMatchObject({ statut: "estimé, choix de conception (non vérifié)" });
    const r = ecartsDallesEmprise(etat);
    expect(r).toHaveLength(6);
    expect(r.every((e) => e.etat === "conforme")).toBe(true);
    const plateaux = r.filter((e) => e.etat !== "non-evalue" && e.plateau);
    expect(plateaux).toHaveLength(5);
    for (const e of plateaux) if (e.etat !== "non-evalue") {
      expect(e.aireDalle).toBeCloseTo(671.908, 3);
      expect(e.ecartRive!).toBeLessThan(1e-6);
    }
    expect(collisions(etat).filter((x) => x.type === "dalle-emprise")).toEqual([]);

    // L'emprise d'avant le recalage (673 m², façades 0,010 m plus loin) : chaque dalle de plateau est signalée.
    const ancienne = avecEmprise(etat, [pt(-16.512952412944287, -1.312854403979145), pt(-11.725118924630806, 19.375314990174957), pt(19.539007702085655, -2.448888427868951), pt(8.270595702109858, -18.589772283332422)]);
    const signalees = collisions(ancienne).filter((x) => x.type === "dalle-emprise");
    expect(signalees).toHaveLength(5);
    expect(signalees.every((x) => / : rive à 0\.01\d* m de l'emprise \(dalle 671\.908 m², emprise 673 m²\)$/.test(x.message))).toBe(true);
  });
});

describe("Réserve DALLES-P118 : écart mur de façade / emprise", () => {
  const emprise = rect(0, 0, 20, 10);
  const murs = (...ms: { id: string; a: Vec; b: Vec; exterieur?: boolean; alignement?: "axe" | "gauche" | "droite" }[]) =>
    appliquerLot(modeleVide(), {
      requestId: "murs", baseRevision: 0, contract: CONTRAT_COMMANDES, label: "murs",
      commands: [
        { type: "niveau.creer", params: { id: "n", nom: "Rez", elevation: 0, hauteur: 3 } },
        ...ms.map((w): Commande => ({ type: "mur.tracer", params: { id: w.id, niveauId: "n", a: w.a, b: w.b, epaisseur: m(0.3), hauteur: m(3), exterieur: w.exterieur ?? true, ...(w.alignement ? { alignement: w.alignement } : {}) } })),
      ],
    }).etat;

  it("un mur de façade dont le parement est sur l'emprise est conforme ; rentré d'un centimètre de moins, il est signalé", () => {
    const etat = avecEmprise(murs(
      { id: "rentre", a: pt(0.15, 0.15), b: pt(19.85, 0.15) },
      { id: "sorti", a: pt(0.14, 0.14), b: pt(19.86, 0.14) },
      { id: "cloison", a: pt(-1, 5), b: pt(5, 5), exterieur: false },
    ), emprise);
    const r = Object.fromEntries(ecartsMursEmprise(etat).map((e) => [e.murId, e]));
    expect(Object.keys(r)).toEqual(["rentre", "sorti"]);
    expect(r["rentre"]).toMatchObject({ etat: "conforme", debord: 0 });
    expect(r["sorti"]).toMatchObject({ etat: "ecart" });
    expect(r["sorti"]!.etat === "ecart" && r["sorti"]!.debord).toBeCloseTo(0.01, 9);
  });

  it("sous la tolérance, rien n'est signalé ; sans emprise, « non évalué »", () => {
    const d = 0.15 - TOLERANCE_RIVE_EMPRISE / 2;
    expect(ecartsMursEmprise(avecEmprise(murs({ id: "w", a: pt(1, d), b: pt(19, d) }), emprise))[0]).toMatchObject({ etat: "conforme" });
    expect(ecartsMursEmprise(avecEmprise(murs({ id: "w", a: pt(1, 1), b: pt(19, 1) }), null)))
      .toEqual([{ murId: "w", niveauId: "n", etat: "non-evalue", motif: "emprise-absente" }]);
  });

  it("témoin P.118 (réserve documentée) : les 24 murs de façade débordent de 0,010 m de l'emprise de 671,908 m², les dalles la suivent", () => {
    const jeu = JSON.parse(readFileSync(new URL("../../../apps/api/src/data/examples/p118-native-model.json", import.meta.url), "utf8")) as JeuNatif;
    const etat = importerModeleNatif(jeu).modele;
    const r = ecartsMursEmprise(etat);
    // Réserve : la source (P118-baies-et-murs.json, 21.12.2026) rentre ces murs de 0,010 m ; le corpus 160c8566 ne l'a pas
    // fait (dalles seules). Le lot « Façade P.118 » appliquera la révision ; ce témoin changera alors en conformes.
    expect(r).toHaveLength(24);
    expect(new Set(r.map((e) => e.murId.replace(/^EX118-[a-z0-9]+-/, "")))).toEqual(new Set(["EXT-0", "EXT-1", "EXT-2", "EXT-3"]));
    for (const e of r) {
      expect.soft(e.etat, e.murId).toBe("ecart");
      if (e.etat !== "non-evalue") expect.soft(e.debord, e.murId).toBeCloseTo(0.01, 3);
    }
    expect(ecartsDallesEmprise(etat).every((e) => e.etat === "conforme")).toBe(true);
  });
});
