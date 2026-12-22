/** Lot B5-b : enchaînement prise / calcul / issue d'un job Studio sous bail, sans base. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { BAIL_JOB_STUDIO_MS, decisionRejeu, estViolationUnicite, prendreAvecRejeu, executerJobSousBail, issueErreurInterne, MOTIF_INTERROMPU, PRISES_MAX_ESSAI, resultatInterrompu, type IssueJob, type OperationsJobSousBail } from "./studio-jobs-bail.js";

type Job = { id: string; status: string; result?: unknown };

function operations(over: Partial<OperationsJobSousBail<string, Job>> = {}) {
  const journal: string[] = [];
  const ops: OperationsJobSousBail<string, Job> = {
    prendre: async () => { journal.push("prendre"); return { nouveau: true, id: "j1", jeton: "t1", travail: "doc" }; },
    calculer: async (t) => { journal.push(`calculer:${t}`); return { status: "termine", result: { ok: true } }; },
    finaliser: async (id, jeton, issue) => { journal.push(`finaliser:${id}:${jeton}:${issue.status}`); return { id, status: issue.status, result: issue.result }; },
    relire: async (id) => { journal.push(`relire:${id}`); return { id, status: "echec", result: resultatInterrompu("r1") }; },
    ...over,
  };
  return { ops, journal };
}
const journal: string[] = [];
const surErreur = (err: unknown, id: string): IssueJob => { journal.push(`${id}:${(err as Error).message}`); return issueErreurInterne("studio-essai/1", "r1"); };

afterEach(() => { vi.useRealTimers(); });

describe("B5-b — job Studio sous bail", () => {
  it("prise, calcul hors transaction, issue écrite par le détenteur du jeton", async () => {
    const { ops, journal } = operations();
    await expect(executerJobSousBail(ops, surErreur)).resolves.toEqual({ id: "j1", status: "termine", result: { ok: true } });
    expect(journal).toEqual(["prendre", "calculer:doc", "finaliser:j1:t1:termine"]);
  });

  it("idempotence : une demande déjà connue rend le job existant sans recalcul", async () => {
    const { ops, journal } = operations({ prendre: async () => ({ nouveau: false, job: { id: "j0", status: "termine" } }) });
    await expect(executerJobSousBail(ops, surErreur)).resolves.toEqual({ id: "j0", status: "termine" });
    expect(journal).toEqual([]);
  });

  it("bail perdu pendant le calcul : l'issue est refusée et le job est relu tel que la base le tient", async () => {
    const { ops, journal } = operations({ finaliser: async () => null });
    const job = await executerJobSousBail(ops, surErreur);
    expect(job).toMatchObject({ id: "j1", status: "echec", result: { erreur: { error: MOTIF_INTERROMPU } } });
    expect(journal).toEqual(["prendre", "calculer:doc", "relire:j1"]);
  });

  it("erreur inattendue du calcul : le job est inscrit en échec (erreur interne) puis l'erreur remonte", async () => {
    const issues: IssueJob[] = [];
    const { ops } = operations({
      calculer: async () => { throw new Error("noyau arrêté"); },
      finaliser: async (id, _j, issue) => { issues.push(issue); return { id, status: issue.status }; },
    });
    await expect(executerJobSousBail(ops, surErreur)).rejects.toThrow("noyau arrêté");
    expect(issues).toEqual([{ status: "echec", result: { schema: "studio-essai/1", baseRevisionId: "r1", erreur: { error: "erreur_interne", message: expect.any(String) } } }]);
    // Motif fixe dans le job ; le message brut de l'exception va au journal seulement.
    expect(JSON.stringify(issues)).not.toContain("noyau arrêté");
    expect(journal).toContain("j1:noyau arrêté");
  });

  it("erreur inattendue et base perdue à l'issue : l'erreur d'origine remonte, le bail échoit seul", async () => {
    const { ops } = operations({ calculer: async () => { throw new Error("noyau arrêté"); }, finaliser: async () => { throw new Error("connexion perdue"); } });
    await expect(executerJobSousBail(ops, surErreur)).rejects.toThrow("noyau arrêté");
  });

  it("le bail est renouvelé pendant un calcul long, puis plus après l'issue ; un renouvellement en échec est ignoré", async () => {
    vi.useFakeTimers();
    const renouvellements: string[] = [];
    let finir!: (i: IssueJob) => void;
    const { ops } = operations({
      calculer: () => new Promise<IssueJob>((r) => { finir = r; }),
      renouveler: async (id, jeton) => { renouvellements.push(`${id}:${jeton}`); if (renouvellements.length === 1) throw new Error("connexion perdue"); },
    });
    const p = executerJobSousBail(ops, surErreur);
    await vi.advanceTimersByTimeAsync(BAIL_JOB_STUDIO_MS);
    expect(renouvellements).toEqual(["j1:t1", "j1:t1", "j1:t1"]);
    finir({ status: "termine", result: null });
    await expect(p).resolves.toMatchObject({ status: "termine" });
    await vi.advanceTimersByTimeAsync(BAIL_JOB_STUDIO_MS);
    expect(renouvellements).toHaveLength(3);
  });

  it("rejeu : même contenu et même auteur → rejouer ; contenu ou auteur différent → conflit", () => {
    expect(decisionRejeu({ payloadHash: "h", createdBy: "u1" }, { payloadHash: "h", actorId: "u1" })).toBe("rejouer");
    expect(decisionRejeu({ payloadHash: "h", createdBy: "u1" }, { payloadHash: "g", actorId: "u1" })).toBe("conflit");
    expect(decisionRejeu({ payloadHash: "h", createdBy: "u1" }, { payloadHash: "h", actorId: "u2" })).toBe("conflit");
    expect(decisionRejeu({ payloadHash: null, createdBy: "u1" }, { payloadHash: "h", actorId: "u1" })).toBe("conflit");
  });

  it("plafond d'une prise pour un essai ; résultat interrompu borné et sans donnée de la requête", () => {
    expect(PRISES_MAX_ESSAI).toBe(1);
    expect(resultatInterrompu("r1")).toEqual({ schema: "studio-essai/1", baseRevisionId: "r1", erreur: { error: "interrompu", message: expect.any(String) } });
    expect(issueErreurInterne("s", null)).toEqual(issueErreurInterne("s", null));
  });

  it("index unique du rejeu (0105) : une violation 23505 relance la prise une fois ; une seconde ou une autre erreur remonte", async () => {
    const unicite = () => Object.assign(new Error("duplicate key"), { code: "23505" });
    expect(estViolationUnicite(unicite())).toBe(true);
    expect(estViolationUnicite(new Error("enveloppe", { cause: unicite() }))).toBe(true);
    expect(estViolationUnicite(new Error("autre"))).toBe(false);
    let appels = 0;
    await expect(prendreAvecRejeu(async () => { appels += 1; if (appels === 1) throw unicite(); return "rejeu"; })).resolves.toBe("rejeu");
    expect(appels).toBe(2);
    appels = 0;
    await expect(prendreAvecRejeu(async () => { appels += 1; throw unicite(); })).rejects.toThrow("duplicate key");
    expect(appels).toBe(2);
    appels = 0;
    await expect(prendreAvecRejeu(async () => { appels += 1; throw new Error("autre"); })).rejects.toThrow("autre");
    expect(appels).toBe(1);
  });
});
