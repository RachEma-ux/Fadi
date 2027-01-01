import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { QueryClient } from "@tanstack/react-query";
import type { ContenuDeCote } from "./mise-de-cote";

const VIDE: ContenuDeCote = { planches: {}, dessins: 0, lots: [], champs: [], cadrages: [] };
const etat = vi.hoisted(() => ({ contenu: null as unknown, brouillons: 0 as number | null, tous: [] as unknown[] }));
vi.mock("./local-store", () => ({ localStore: { studioCompterBrouillons: async () => etat.brouillons } }));
vi.mock("./mise-de-cote", () => ({
  collecterOuRien: async (_q: unknown, _c: string, tous: boolean) => { etat.tous.push(tous); return etat.contenu; },
  estVide: (c: ContenuDeCote) => c.dessins === 0 && c.lots.length === 0 && c.champs.length === 0 && c.cadrages.length === 0,
}));
import { oublierSaisies, saisiePour } from "./saisie-gardee";
import { deconnexionAcceptee, travailNonEnvoye } from "./travail-non-envoye";

let qc: QueryClient;
const UN_DESSIN = { ...VIDE, dessins: 1 };
let questions: string[];
const demander = (reponse: boolean) => (q: string) => { questions.push(q); return reponse; };
beforeEach(() => { qc = new QueryClient(); vi.useFakeTimers(); vi.stubGlobal("navigator", { onLine: true }); questions = []; etat.contenu = VIDE; etat.brouillons = 0; etat.tous = []; oublierSaisies(); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });
const jouer = async <T>(p: Promise<T>): Promise<T> => { await vi.advanceTimersByTimeAsync(5_000); return p; };

describe("se déconnecter avec un travail que le serveur n'a pas", () => {
  it("tout est enregistré : aucune question", async () => {
    expect(await jouer(deconnexionAcceptee(qc, "a", demander(false)))).toBe(true);
    expect(questions).toEqual([]);
    expect(etat.tous).toEqual([true]);
  });
  it("un envoi en cours finit : la déconnexion suit, sans question", async () => {
    etat.contenu = UN_DESSIN;
    setTimeout(() => { etat.contenu = VIDE; }, 900);
    expect(await jouer(deconnexionAcceptee(qc, "a", demander(false)))).toBe(true);
    expect(questions).toEqual([]);
  });
  it.each([true, false])("l'envoi ne finit pas : la personne décide (%s)", async (reponse) => {
    etat.contenu = UN_DESSIN;
    expect(await jouer(deconnexionAcceptee(qc, "a", demander(reponse)))).toBe(reponse);
    expect(questions).toHaveLength(1);
    expect(questions[0]).toContain("n’est pas encore enregistrée");
  });
  it("hors ligne : la question vient aussitôt", async () => {
    vi.stubGlobal("navigator", { onLine: false });
    etat.contenu = UN_DESSIN;
    expect(await deconnexionAcceptee(qc, "a", demander(false))).toBe(false);
  });
  it.each(["com-message", "comment-add", "harmonie-decide"])("%s en file : présent, puis plus rien une fois envoyé", async (cle) => {
    let accepter = () => {};
    const envoi = qc.getMutationCache().build(qc, { mutationKey: [cle], networkMode: "always", mutationFn: () => new Promise<void>((r) => { accepter = r; }) });
    const fini = envoi.execute(undefined);
    await vi.advanceTimersByTimeAsync(0);
    expect(await travailNonEnvoye(qc, "a")).toBe("present");
    accepter();
    await fini;
    expect(await travailNonEnvoye(qc, "a")).toBe("aucun");
  });
  it("saisie à l'écran ou brouillon de Studio : présent ; lecture impossible : la question le dit", async () => {
    etat.brouillons = 2;
    expect(await travailNonEnvoye(qc, "a")).toBe("present");
    etat.brouillons = 0;
    saisiePour("studio06:etude:poste", "1").taper("2");
    expect(await travailNonEnvoye(qc, "a")).toBe("present");
    oublierSaisies();
    // Message commencé dans une conversation : gardé sur l'appareil, que la déconnexion efface ; celui d'un autre compte ne compte pas.
    const garde = new Map([["fadi.com.brouillon.b.p1.c1", "autre"]]);
    vi.stubGlobal("localStorage", { get length() { return garde.size; }, key: (i: number) => [...garde.keys()][i] ?? null, getItem: (k: string) => garde.get(k) ?? null });
    expect(await travailNonEnvoye(qc, "a")).toBe("aucun");
    garde.set("fadi.com.brouillon.a.p1.c1", "Bonjour");
    expect(await travailNonEnvoye(qc, "a")).toBe("present");
    garde.clear();
    etat.contenu = null;
    expect(await jouer(deconnexionAcceptee(qc, "a", demander(false)))).toBe(false);
    expect(questions[0]).toContain("Impossible de vérifier");
  });
});
