/** Une suite d'envois commencée sous un compte s'arrête quand le compte de l'onglet change (BD-7.4). */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const serveur = vi.hoisted(() => ({ lire: vi.fn(), ecrire: vi.fn() }));
vi.mock("../../../lib/api", async (original) => ({ ...(await original<typeof import("../../../lib/api")>()), api: { lireEnsemblesPersonnels: serveur.lire, enregistrerEnsemblesPersonnels: serveur.ecrire } }));
import { ApiError } from "../../../lib/api";
import { oublierCompteDesEnvois, poserCompteDesEnvois } from "../../../lib/envois-du-compte";
import { etatUi } from "./etat-ui";
import { synchroniserEnsembles } from "./sync-ensembles";

const ENSEMBLE = { nom: "Structure", niveauId: null, classesMasquees: [], calquesMasques: [] };
beforeEach(() => {
  serveur.lire.mockReset().mockResolvedValue({ version: null, ensembles: [] });
  serveur.ecrire.mockReset().mockResolvedValue({ version: "1", ensembles: [ENSEMBLE] });
  poserCompteDesEnvois("a");
  etatUi.set({ ensembles: [ENSEMBLE] });
});
afterEach(oublierCompteDesEnvois);

describe("ensembles d'affichage personnels au changement de compte", () => {
  it("même compte : la liste part", async () => {
    await synchroniserEnsembles();
    expect(serveur.ecrire).toHaveBeenCalledTimes(1);
  });
  it("compte changé pendant la lecture : rien n'est écrit", async () => {
    serveur.lire.mockImplementationOnce(async () => { poserCompteDesEnvois("b"); return { version: null, ensembles: [] }; });
    await synchroniserEnsembles();
    expect(serveur.ecrire).not.toHaveBeenCalled();
  });
  it("compte changé pendant l'écriture : ni nouvel essai, ni passe redemandée par l'ancien compte", async () => {
    serveur.ecrire.mockImplementation(async () => { void synchroniserEnsembles(); poserCompteDesEnvois("b"); throw new ApiError(409, "conflit"); });
    await synchroniserEnsembles();
    await Promise.resolve();
    expect([serveur.lire.mock.calls.length, serveur.ecrire.mock.calls.length]).toEqual([1, 1]);
  });
});
