import { expect, it } from "vitest";
import { bilanCellules, rapprocherPopulationLegale } from "./demographie.js";

const serie = (...valeurs: (number | null)[]) => ({
  periode: "RGPH 2024", versionId: "temoin", lignes: valeurs.map((population, i) => ({ code: "00" + i, population })),
});
const fixture = { royaume: serie(100), regions: serie(40, 60), provinces: serie(10, 30, 60), communes: serie(0, 82) };

it("compare les niveaux sans sommer des populations qui se recouvrent", () => {
  expect(rapprocherPopulationLegale(fixture)).toMatchObject({ concordance: true, ecartCommunes: 18, couvertureCommunes: 0.82 });
  expect(rapprocherPopulationLegale({ ...fixture, provinces: serie(99) })).toMatchObject({ concordance: false, ecartCommunes: null });
  expect(rapprocherPopulationLegale({ ...fixture, communes: serie(110) }).couvertureCommunes).toBeNull();
});
it("distingue zéro réel, série vide et absence", () => {
  for (const communes of [serie(), serie(82, null)]) {
    expect(rapprocherPopulationLegale({ ...fixture, communes })).toMatchObject({ communes: { effectif: null }, couvertureCommunes: null });
  }
  expect(rapprocherPopulationLegale({ ...fixture, communes: serie(0) }).couvertureCommunes).toBe(0);
});
it("refuse les doublons, les millésimes différents et les effectifs invalides", () => {
  const doublon = serie(1, 2);
  doublon.lignes[1]!.code = doublon.lignes[0]!.code;
  for (const communes of [doublon, { ...serie(82), periode: "RGPH 2014" }, serie(-1), serie(0.2), serie(Number.MAX_SAFE_INTEGER, 1)]) {
    expect(() => rapprocherPopulationLegale({ ...fixture, communes })).toThrow();
  }
});

it("compte les cellules observables sans transformer le masque en population nulle", () => {
  expect(bilanCellules(Float32Array.of(0, 1.5, NaN, -9999), -9999))
    .toEqual({ valides: 2, sansDonnee: 2, zeros: 1, minimum: 0, maximum: 1.5 });
  expect(bilanCellules(Float32Array.of(NaN, -1), -1))
    .toMatchObject({ valides: 0, zeros: 0, minimum: null, maximum: null });
  expect(() => bilanCellules(Float32Array.of(-1), null)).toThrow();
});

it("rapproche les éditions archivées du RGPH et vérifie les clés sans convertir les codes en nombres", async () => {
  const { readFileSync } = await import("node:fs");
  const { createHash } = await import("node:crypto");
  const { empreinteAttendue } = await import("./empreinte-fiche.js");
  const lire = (nom: string) => readFileSync(new URL("../../../../../docs/geodata/sources/" + nom, import.meta.url));
  function niveau(nom: string) {
    const f = JSON.parse(lire("hcp-rgph2024-" + nom + ".json").toString()) as {
      version: { fichier: string; empreinte: string; tableau: { fichier: string; empreinte: string }; droits: Record<string, string> };
      indicateurs: { titre: string; propriete: string; periode: string }[];
    };
    for (const usage of ["consultation", "calcul", "stockage"]) expect(f.version.droits[usage]).toBe("autorise");
    for (const a of [f.version, f.version.tableau]) expect(createHash("sha256").update(lire(a.fichier)).digest("hex")).toBe(a.empreinte);
    const indicateur = f.indicateurs.find(i => i.titre === "Population légale")!;
    const [entete, ...lignes] = lire(f.version.tableau.fichier).toString().trim().split(/\r?\n/).map(l => l.split(","));
    const col = entete!.indexOf(indicateur.propriete);
    expect(col).toBeGreaterThan(0);
    const objets = JSON.parse(lire(f.version.fichier).toString()) as { features: { properties: { code: string } }[] };
    expect(objets.features.map(o => o.properties.code).sort()).toEqual(lignes.map(l => l[0]).sort());
    return { periode: indicateur.periode, versionId: empreinteAttendue(f),
      lignes: lignes.map(l => ({ code: l[0]!, population: /^\d+$/.test(l[col]!) ? Number(l[col]) : null })) };
  }
  const r = rapprocherPopulationLegale({ royaume: niveau("royaume"), regions: niveau("population-regions"),
    provinces: niveau("population-provinces"), communes: niveau("population-communes") });
  expect(r.concordance).toBe(true);
  expect(r.ecartCommunes).toBeGreaterThan(0);
  expect(r.couvertureCommunes).toBeLessThan(1);
});
