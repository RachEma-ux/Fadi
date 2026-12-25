import { describe, expect, it, vi } from "vitest";
import { NOMS_METHODES, rubrique, type ResultatAnalyse } from "@parcours/geodata-model";
import { ferme, surLaZone, type Lecture, type Producteur } from "./contrat.js";
import { analysesDeLaZone, MOTIF_DELAI, MOTIF_LECTURE, MOTIF_PREUVE, PRODUCTEURS } from "./index.js";

vi.mock("../../../db/client.js", () => ({ pool: {} }));

const zone = { id: "z", revision: 3, anneaux: [], geo: "" };
const lecture = { ex: {}, stockage: null, zone } as unknown as Lecture;
const base = { analyse: "topographie", methode: { id: "terrain-altitude-zone", version: "1" }, droits: ["calcul"] } as const;
const source = { nom: "Relief", edition: null, publieeLe: "2026-12-01T00:00:00.000Z", version: "v", empreinte: "a".repeat(64), periode: null, licence: "Licence", attribution: "Producteur" };
const bon = surLaZone(base, zone, [rubrique("altitude-minimale", 0, "m", [source], "absente")]);
const lire = async (r: ResultatAnalyse, p: Partial<Producteur> = {}) => (await analysesDeLaZone(lecture, [{ ...base, lire: async () => r, ...p }]))[0];

describe("porte commune des producteurs", () => {
  it("laisse passer un résultat prouvé et le motif d'un producteur sans résultat", async () => {
    expect(await lire(bon)).toBe(bon);
    expect((await lire(ferme("topographie", "Aucun relief.")))?.rubriques[0]).toMatchObject({ valeur: null, motif: "Aucun relief." });
  });

  it("refuse un producteur sans preuve, sans droit déclaré ou qui rend autre chose que ce qu'il déclare", async () => {
    const refuse = ferme("topographie", MOTIF_PREUVE);
    for (const r of [
      { ...bon, methode: null }, { ...bon, methode: { id: "terrain-altitude-zone", version: "2" } }, { ...bon, analyse: "pentes" as const },
      { ...bon, portee: null }, { ...bon, portee: { genre: "zone" as const, id: "z", revision: 2 } },
      { ...bon, rubriques: [rubrique("altitude-minimale", 1, "m", [], "absente")] },
      { ...bon, rubriques: [...bon.rubriques, rubrique("altitude-maximale", 1, "m", [{ ...source, licence: "" }], "absente")] },
      { ...bon, rubriques: [rubrique("sans-nom", 1, "m", [source], "absente")] },
    ]) expect(await lire(r)).toEqual(refuse);
    expect(await lire({ ...bon, methode: { id: "sans-nom", version: "1" } }, { methode: { id: "sans-nom", version: "1" } })).toEqual(refuse);
    expect(await lire(bon, { droits: [] })).toEqual(refuse);
    expect(await lire(bon, { methode: null })).toEqual(refuse);
  });

  it("un producteur qui échoue ne ferme que sa fiche", async () => {
    const r = await analysesDeLaZone(lecture, [{ ...base, analyse: "pentes", lire: () => Promise.reject(new Error("panne")) }, { ...base, lire: async () => bon }]);
    expect(r).toEqual([ferme("pentes", MOTIF_LECTURE), bon]);
  });

  it("calcul borné : une fiche en échec rend la transaction aux suivantes, rien ne commence après le délai", async () => {
    const gestes: string[] = [], enEchec = { lire: () => Promise.reject(Object.assign(new Error(), { code: "57014" })) };
    let fini = false, refuser = true;
    const calcul = { fini: () => fini, partie: async (g: string) => {
      gestes.push(g);
      if (g === "RELEASE" && refuser) { refuser = false; throw new Error("transaction en échec"); }
    } };
    const jamais = vi.fn();
    const r = await analysesDeLaZone(lecture, [{ ...base, analyse: "pentes", ...enEchec }, { ...base, lire: async () => { fini = true; return bon; } },
      { ...base, analyse: "morphologie", lire: jamais }], calcul);
    expect(r).toEqual([ferme("pentes", MOTIF_DELAI), bon, ferme("morphologie", MOTIF_DELAI)]);
    expect(gestes).toEqual(["", "RELEASE", "ROLLBACK TO", "", "RELEASE"]);
    expect(jamais).not.toHaveBeenCalled();
  });

  it("chaque producteur branché a une famille à lui, une méthode nommée et versionnée et ses droits", () => {
    expect(new Set(PRODUCTEURS.map((p) => p.analyse)).size).toBe(PRODUCTEURS.length);
    for (const p of PRODUCTEURS) expect(p.droits.length > 0 && (p.methode === null || (Object.hasOwn(NOMS_METHODES, p.methode.id) && !!p.methode.version)), p.analyse).toBe(true);
  });
});
