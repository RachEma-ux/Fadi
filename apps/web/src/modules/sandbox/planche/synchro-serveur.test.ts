import { describe, expect, it } from "vitest";
import { modeleVide, type Modele, type OperationDeclaree } from "@parcours/sandbox-planche-model";
import { creerSynchroServeur, type EtatServeur } from "./synchro-serveur";
import type { IssueEnvoi } from "./planches-client";

function banc(reponses: IssueEnvoi[]) {
  const envois: { id: string; base: number; ops: readonly OperationDeclaree[] }[] = [];
  const annonces: [string, EtatServeur][] = [];
  let versions: Record<string, number> = {};
  const s = creerSynchroServeur({
    envoyer: async (id, _nom, _m: Modele, base, ops) => {
      envois.push({ id, base, ops });
      return reponses.shift() ?? { genre: "hors-ligne" };
    },
    lireVersions: async () => versions,
    ecrireVersions: async (v) => { versions = { ...v }; },
    annoncer: (id, e) => annonces.push([id, e]),
  });
  return { s, envois, annonces, versions: () => versions };
}
const m = modeleVide();

describe("Envoi des Planches au serveur (écart 7)", () => {
  it("première fois sur la version 0, puis sur la version rendue ; opérations déclarées une seule fois", async () => {
    const b = banc([{ genre: "enregistre", version: 1, modifieLe: "t1" }, { genre: "enregistre", version: 2, modifieLe: "t2" }]);
    let acceptees = 0;
    await b.s.enregistre("p", "P", m, [{ extension: "escalier", nom: "Escalier" }], () => { acceptees += 1; });
    await b.s.enregistre("p", "P", m);
    expect(acceptees).toBe(1);
    expect(b.envois.map((e) => [e.base, e.ops.length])).toEqual([[0, 1], [1, 0]]);
    expect(b.versions()).toEqual({ p: 2 });
    expect(b.annonces.at(-1)).toEqual(["p", { genre: "enregistre", version: 2, modifieLe: "t2" }]);
  });

  it("hors ligne : en attente, repris au retour avec le dernier dessin", async () => {
    const b = banc([{ genre: "hors-ligne" }, { genre: "enregistre", version: 1, modifieLe: "t" }]);
    await b.s.enregistre("p", "P", m);
    expect(b.annonces.at(-1)).toEqual(["p", { genre: "attente" }]);
    await b.s.reprendre();
    expect(b.envois).toHaveLength(2);
    expect(b.annonces.at(-1)?.[1].genre).toBe("enregistre");
  });

  it("conflit : plus rien n'est envoyé avant le choix ; garder la mienne repart sur la version du serveur", async () => {
    const serveur = { id: "p", nom: "P", version: 5, modifieLe: "t5" };
    const b = banc([{ genre: "conflit", serveur }, { genre: "enregistre", version: 6, modifieLe: "t6" }]);
    await b.s.enregistre("p", "P", m);
    expect(b.annonces.at(-1)).toEqual(["p", { genre: "conflit", serveur, versionBase: 0 }]);
    await b.s.enregistre("p", "P", m);
    expect(b.envois).toHaveLength(1);
    await b.s.resoudre("p", { genre: "garderLaMienne", version: 5 });
    expect(b.envois.map((e) => e.base)).toEqual([0, 5]);
    expect(b.versions()).toEqual({ p: 6 });
  });

  it("refus d'une opération : arrêté jusqu'au prochain dessin ; l'opération annulée n'est plus déclarée", async () => {
    const op = { extension: "x", nom: "Escalier" };
    const b = banc([{ genre: "refus", champ: null, operation: { ...op, motif: "extension-non-installee" } }, { genre: "enregistre", version: 1, modifieLe: "t" }]);
    await b.s.enregistre("p", "P", m, [op]);
    expect(b.annonces.at(-1)?.[1].genre).toBe("refus");
    await b.s.enregistre("p", "P", m, []);
    expect(b.envois.map((e) => e.ops.length)).toEqual([1, 0]);
    expect(b.versions()).toEqual({ p: 1 });
  });

  it("Planche supprimée : plus d'envoi, sa version est rendue pour la retirer du serveur", async () => {
    const b = banc([{ genre: "enregistre", version: 3, modifieLe: "t" }]);
    await b.s.enregistre("p", "P", m);
    expect(await b.s.oublierPlanche("p")).toBe(3);
    expect(b.versions()).toEqual({});
    await b.s.reprendre();
    expect(b.envois).toHaveLength(1);
  });

  it("Planche supprimée pendant un envoi : l'envoi se termine, sa version est rendue, rien ne repart", async () => {
    let finir: (i: IssueEnvoi) => void = () => undefined;
    const envois: string[] = [];
    let versions: Record<string, number> = {};
    const s = creerSynchroServeur({
      envoyer: (id) => { envois.push(id); return new Promise<IssueEnvoi>((r) => { finir = r; }); },
      lireVersions: async () => versions,
      ecrireVersions: async (v) => { versions = { ...v }; },
      annoncer: () => undefined,
    });
    void s.enregistre("p", "P", m);
    await new Promise((r) => setTimeout(r, 0));
    void s.enregistre("p", "P", m);
    const oubli = s.oublierPlanche("p");
    finir({ genre: "enregistre", version: 1, modifieLe: "t" });
    expect(await oubli).toBe(1);
    expect(versions).toEqual({});
    await s.reprendre();
    expect(envois).toEqual(["p"]);
  });
});
