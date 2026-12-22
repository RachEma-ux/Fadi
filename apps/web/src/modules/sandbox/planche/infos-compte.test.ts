/** Perte du ±0,00 (22.12.2026) : lecture en échec, lecture lente, deux onglets. Le serveur est joué avec ses propres règles. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { registreVide, reunirInfosCompte, type InfosPlancheCompte } from "@parcours/sandbox-planche-model";
import { avecInfo, avecInfosCompte, infosCompteDe, lireIndex, planche, serialiserIndex, type IndexPlanches } from "./registre-planches";
import { creerSuiviVersionsCompte } from "./versions-compte";
import { envoyerVersionsServeur, lireVersionsServeur } from "./planches-client";

vi.mock("./planches-client", () => ({ envoyerJalonServeur: vi.fn(), envoyerVersionsServeur: vi.fn(), lireVersionsServeur: vi.fn() }));
vi.mock("./versions-stockage", () => ({ chargerRegistre: async () => registreVide(), contenuJalonIci: async () => null, enregistrerRegistre: async () => undefined }));

const connu: InfosPlancheCompte = { altitudeRef: 42.84, altitudeQualite: { systemeVertical: "EGM2008", statut: "estimee" } };
const d = "2026-12-22T10:00:00.000Z";
const index = (extra: object = {}): IndexPlanches => ({ courante: "p1", planches: [{ id: "p1", nom: "A", altitudeRef: null, creeA: d, modifieA: d, ...extra }] });

let compte: InfosPlancheCompte | null;
let enPanne: boolean;
const navigateur = (depart: IndexPlanches) => {
  const n = { idx: depart, suivi: null as unknown as ReturnType<typeof creerSuiviVersionsCompte> };
  n.suivi = creerSuiviVersionsCompte({
    info: (id) => n.idx.planches.find((p) => p.id === id),
    registreChange: () => undefined,
    infosLues: (id, lues, envoyees) => { n.idx = avecInfosCompte(n.idx, id, lues, envoyees); },
    delai: 1,
    reprises: [100, 200],
  });
  return n;
};
const attendre = (ms: number) => vi.advanceTimersByTimeAsync(ms);

beforeEach(() => {
  vi.useFakeTimers();
  compte = connu;
  enPanne = false;
  vi.mocked(lireVersionsServeur).mockImplementation(async () => (enPanne ? null : { infos: compte, registre: registreVide(), jalons: [] }));
  vi.mocked(envoyerVersionsServeur).mockImplementation(async (_id, infos, base) => {
    if (enPanne) return null;
    compte = reunirInfosCompte(compte, infos, base);
    return { infos: compte, registre: registreVide(), jalons: [] };
  });
});
afterEach(() => vi.useRealTimers());

describe("±0,00 d'une Planche sur le compte", () => {
  it("lecture en échec à l'ouverture : l'enregistrement suivant n'efface rien et rend la valeur", async () => {
    const n = navigateur(index({ nonLues: true }));
    n.suivi.signaler("p1");
    await attendre(5);
    expect(vi.mocked(envoyerVersionsServeur).mock.lastCall?.slice(1, 3)).toEqual([{ altitudeRef: null }, null]);
    expect(compte).toEqual(connu);
    expect(infosCompteDe(planche(n.idx))).toEqual(connu);
    expect(planche(n.idx).nonLues).toBeUndefined();
  });

  it("lecture en échec : reprise seule, sans attendre un enregistrement", async () => {
    enPanne = true;
    const n = navigateur(index({ nonLues: true }));
    expect(await n.suivi.tirer("p1")).toBeNull();
    // Au-delà des attentes prévues, la dernière se répète : l'alerte ne reste jamais sans suite.
    await attendre(1000);
    expect(planche(n.idx).nonLues).toBe(true);
    enPanne = false;
    await attendre(210);
    expect(planche(n.idx)).toMatchObject({ ...connu, compte: connu });
  });

  it("lecture lente : une valeur saisie pendant la lecture reste ; un enregistrement pendant la lecture n'efface rien", async () => {
    let rendre: () => void = () => undefined;
    vi.mocked(lireVersionsServeur).mockImplementationOnce(() => new Promise((r) => { rendre = () => r({ infos: connu, registre: registreVide(), jalons: [] }); }));
    const n = navigateur(index({ compte: { altitudeRef: null } }));
    const lecture = n.suivi.tirer("p1");
    n.suivi.signaler("p1");
    await attendre(5);
    expect(compte).toEqual(connu);
    n.idx = avecInfo(n.idx, "p1", { altitudeRef: 50 });
    rendre();
    await lecture;
    expect(planche(n.idx).altitudeRef).toBe(50);
    n.suivi.signaler("p1");
    await attendre(5);
    expect(compte?.altitudeRef).toBe(50);
  });

  it("deux onglets : celui qui n'a pas la valeur la reçoit ; l'effacement voulu passe et ne revient pas", async () => {
    compte = { altitudeRef: null };
    const [a, b] = [navigateur(index()), navigateur(index())];
    await a.suivi.tirer("p1");
    await b.suivi.tirer("p1");
    a.idx = avecInfo(a.idx, "p1", connu);
    a.suivi.signaler("p1");
    await attendre(5);
    b.suivi.signaler("p1");
    await attendre(5);
    expect(compte).toEqual(connu);
    expect(infosCompteDe(planche(b.idx))).toEqual(connu);
    b.idx = avecInfo(b.idx, "p1", { altitudeRef: null });
    b.suivi.signaler("p1");
    await attendre(5);
    a.suivi.signaler("p1");
    await attendre(5);
    expect(compte).toEqual({ altitudeRef: null });
    expect(planche(a.idx).altitudeRef).toBeNull();
  });

  it("changement fait pendant l'envoi : gardé, puis envoyé", async () => {
    const n = navigateur(index({ ...connu, compte: connu }));
    vi.mocked(envoyerVersionsServeur).mockImplementationOnce(async () => {
      n.idx = avecInfo(n.idx, "p1", { altitudeRef: 51 });
      return { infos: connu, registre: registreVide(), jalons: [] };
    });
    n.suivi.signaler("p1");
    await attendre(5);
    expect(planche(n.idx)).toMatchObject({ altitudeRef: 51, compte: connu });
    n.suivi.signaler("p1");
    await attendre(5);
    expect(compte?.altitudeRef).toBe(51);
  });

  it("index d'avant la base : effacer une valeur connue ici reste un geste ; base et état non lu survivent au rechargement", () => {
    const idx = avecInfo(index(connu), "p1", { altitudeRef: null });
    expect(planche(idx).compte).toEqual(connu);
    const i2 = index({ compte: connu, nonLues: true });
    expect(lireIndex(serialiserIndex(i2))).toEqual(i2);
  });
});
