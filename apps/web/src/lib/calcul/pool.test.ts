import { describe, expect, it } from "vitest";
import { ErreurHote, type HoteWorker } from "./hote-worker";
import { executeurGroupe, versErreurTache } from "./pool";

/** Hôte factice : rend la valeur ou l'erreur prévue, note les options reçues. */
function hote(rendu: () => Promise<unknown>): { hote: HoteWorker; options: { compterEchec: boolean }[] } {
  const options: { compterEchec: boolean }[] = [];
  return { options, hote: { demander: (_n: string, _c: unknown, o: { compterEchec: boolean }) => { options.push(o); return rendu(); } } as unknown as HoteWorker };
}
const demande = (emplacement = 0, reprise = false) => ({ nature: "essai", charge: 1, emplacement, signal: new AbortController().signal, delaiMs: 10, reprise, surProgression: () => undefined }) as never;

describe("cœur neutre du groupe de Workers (lib/calcul, ADR-COMPUTE-01)", () => {
  it("l'accompagnement injecté reçoit l'issue une seule fois, réussite ou échec traduit", async () => {
    const issues: string[] = [];
    const accompagner = (nature: string) => { issues.push(`debut:${nature}`); return (i: string) => issues.push(`fin:${i}`); };
    await expect(executeurGroupe([hote(async () => 42).hote], accompagner)(demande())).resolves.toBe(42);
    await expect(executeurGroupe([hote(async () => { throw new ErreurHote("delai", "trop long"); }).hote], accompagner)(demande())).rejects.toMatchObject({ code: "delai" });
    expect(issues).toEqual(["debut:essai", "fin:aboutie", "debut:essai", "fin:delai"]);
  });

  it("l'emplacement désigne toujours le même hôte ; une reprise ne compte pas d'échec", async () => {
    const a = hote(async () => "a"), b = hote(async () => "b");
    const ex = executeurGroupe([a.hote, b.hote]);
    expect(await ex(demande(1))).toBe("b");
    expect(await ex(demande(3, true))).toBe("b");
    expect(b.options.map((o) => o.compterEchec)).toEqual([true, false]);
  });

  it("traduction des erreurs de l'hôte", () => {
    expect(versErreurTache(new ErreurHote("illisible", "x")).code).toBe("plantage");
    expect(versErreurTache(new ErreurHote("remplacee", "x")).code).toBe("annulee");
    expect(versErreurTache(new Error("x")).code).toBe("calcul");
  });
});
