import { describe, expect, it } from "vitest";
import { evaluerScenario, nombreHypothese, type HypothesesScenario } from "./scenario-economique";

const scenario = (flux: HypothesesScenario["flux"], tauxPourcent: number | null = 0): HypothesesScenario =>
  ({ devise: "MAD", periode: "annee", tauxPourcent, flux });

describe("S02 : flux hypothétiques uniquement", () => {
  it("parse zéro et virgule FR, refuse le vide, NaN et les syntaxes ambiguës", () => {
    expect([nombreHypothese("0"), nombreHypothese(" -2,5 "), nombreHypothese("+4.5")]).toEqual([0, -2.5, 4.5]);
    for (const v of ["", " ", "1,234.56", "1 000", "Infinity", "0x10", "1e3"]) expect(nombreHypothese(v)).toBeNull();
  });
  it("taux 0 fourni : VAN 10 ; sans taux : VAN absente mais TRI inchangé", () => {
    expect(evaluerScenario(scenario([-100, 110])).van).toBe(10);
    const r = evaluerScenario(scenario([-100, 110], null));
    expect(r.van).toBeNull();
    expect(r.triPourcent).toBeCloseTo(10, 8);
  });
  it("un flux zéro reste une période et ne peut être remplacé par un champ vide", () => {
    const r = evaluerScenario(scenario([-100, 0, 121], 10));
    expect(r.van).toBeCloseTo(0, 8);
    expect(r.triPourcent).toBeCloseTo(10, 8);
    expect(evaluerScenario(scenario([-100, null, 121], 10))).toEqual({ van: null, triPourcent: null });
  });
  it("deux changements de signe ou aucun : ne sélectionne aucune racine de TRI", () => {
    expect(evaluerScenario(scenario([-100, 230, -132]))).toEqual({ van: -2, triPourcent: null });
    expect(evaluerScenario(scenario([-100, -5])).triPourcent).toBeNull();
    expect(evaluerScenario(scenario([-100, 80])).triPourcent).toBeCloseTo(-20, 8);
  });
  it("une série longue ne déborde pas lorsque le TRI teste une borne de taux négative", () => {
    const flux = [-100, ...Array<number>(59).fill(0), 100 * 1.02 ** 60];
    expect(evaluerScenario(scenario(flux, 2)).triPourcent).toBeCloseTo(2, 8);
  });
  it("61 flux dont 59 zéros terminaux conservent la VAN et le vrai TRI", () => {
    const flux = Object.freeze([-100, 110, ...Array<number>(59).fill(0)]);
    const r = evaluerScenario(scenario(flux));
    expect(r.van).toBe(10);
    expect(r.triPourcent).toBeCloseTo(10, 8);
    expect(evaluerScenario(scenario([...flux, 0]))).toEqual({ van: null, triPourcent: null });
  });
  it("préserve la période d'un zéro intermédiaire avant les zéros terminaux", () => {
    const flux = [-100, 0, 81, ...Array<number>(58).fill(0)];
    const r = evaluerScenario(scenario(flux, 25));
    expect(r.van).toBeCloseTo(-48.16, 8);
    expect(r.triPourcent).toBeCloseTo(-10, 8);
  });
  it("conserve la borne de calcul du TRI à proximité de -100 %", () => {
    const zerosTerminaux = Array<number>(59).fill(0);
    expect(evaluerScenario(scenario([-100, 0.0002, ...zerosTerminaux])).triPourcent).toBeCloseTo(-99.9998, 8);
    expect(evaluerScenario(scenario([-100, 0.00005, ...zerosTerminaux])).triPourcent).toBeNull();
  });
  it("aucun résultat si devise ou période absente ; VAN absente pour taux hors domaine", () => {
    expect(evaluerScenario({ ...scenario([-100, 110]), devise: "" })).toEqual({ van: null, triPourcent: null });
    expect(evaluerScenario({ ...scenario([-100, 110]), periode: null })).toEqual({ van: null, triPourcent: null });
    expect(evaluerScenario(scenario([-100, 110], -100)).van).toBeNull();
  });
});
