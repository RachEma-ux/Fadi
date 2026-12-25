import { describe, expect, it } from "vitest";
import { lireEnveloppe, LONGUEUR_ERREUR_MAX } from "./enveloppe-worker";
import { ErreurHote, type DemandeWorker, type HoteWorker, type ReponseWorker } from "./hote-worker";
import { executeurGroupe, versErreurTache } from "./pool";
import { brancher, type PorteeWorker } from "./protocole-worker";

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

  it("texte d'erreur long, message sans identifiant, nature inconnue : une seule réponse bornée, jamais une panne du Worker", async () => {
    const reponses: ReponseWorker[] = [];
    const portee: PorteeWorker = { onmessage: null, postMessage: (m) => { reponses.push(m); } };
    brancher(portee, { long: { executer: () => { throw new Error("e".repeat(5000)); } }, court: { executer: () => 7 } });
    const envoyer = (data: unknown) => portee.onmessage!({ data } as MessageEvent<DemandeWorker>);
    for (const data of [null, undefined, "texte", {}, { id: "1", nature: "court" }, { id: 0, nature: "court" }]) await envoyer(data);
    expect(reponses).toEqual([]);
    await envoyer({ id: 1, nature: "long" });
    await envoyer({ id: 2, nature: "court" });
    await envoyer({ id: 3, nature: "n".repeat(5000) });
    await envoyer({ id: 4 });
    expect(reponses.map(lireEnveloppe).map((r) => r.ok && [r.id, r.type])).toEqual([[1, "erreur"], [2, "valeur"], [3, "erreur"], [4, "erreur"]]);
    expect((reponses[0] as { erreur: string }).erreur).toHaveLength(LONGUEUR_ERREUR_MAX);
  });

  it("traduction des erreurs de l'hôte", () => {
    expect(versErreurTache(new ErreurHote("illisible", "x")).code).toBe("plantage");
    expect(versErreurTache(new ErreurHote("remplacee", "x")).code).toBe("annulee");
    expect(versErreurTache(new Error("x")).code).toBe("calcul");
  });
});
