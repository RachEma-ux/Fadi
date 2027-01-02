import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { onlineManager } from "@tanstack/react-query";
import { appliquerLot, CONTRAT_COMMANDES, modeleVide, type Commande } from "@parcours/atelier-model";
import { ApiError, api, type AtelierEnveloppe } from "./api";
import { localStore, LocalPersistenceError, queuePersistenceStore, type KeyValueEntry, type LotEntry, type ModelCacheEntry } from "./local-store";
import { oublierCompteDesEnvois, poserCompteDesEnvois } from "./envois-du-compte";
import { persistQueryCacheValue, queryPersistenceStore } from "./query-persister";
import { reachability } from "./reachability";
import { AtelierClient, MESSAGE_ECHEC, MESSAGE_OCCUPEE } from "../modules/atelier/bus/atelier-client";

const disk = vi.hoisted(() => ({ lots: new Map<string, LotEntry>(), models: new Map<string, ModelCacheEntry>(), values: new Map<string, KeyValueEntry>(), failRead: false, failPut: false, failDelete: false, failCache: false }));
vi.mock("dexie", () => ({
  default: class {
    version() {
      return { stores: () => {
        Object.assign(this, {
          lots: {
            put: async (entry: LotEntry) => { if (disk.failPut) throw new Error("quota");disk.lots.set(entry.id, { ...entry });return entry.id; },
            delete: async (id: string) => { if (disk.failDelete) throw new Error("delete failed");disk.lots.delete(id); },
            toArray: async () => [...disk.lots.values()],
            where: () => ({ equals: (projectId: string) => ({ sortBy: async () => { if (disk.failRead) throw new Error("read failed");return [...disk.lots.values()].filter((entry) => entry.projectId === projectId).sort((a, b) => a.ordre - b.ordre); } }) }),
          },
          modelCache: { put: async (entry: ModelCacheEntry) => { disk.models.set(entry.projectId, entry); }, get: async (id: string) => disk.models.get(id), count: async () => disk.models.size },
          keyValue: { put: async (entry: KeyValueEntry) => { if (disk.failCache) throw new Error("cache quota");disk.values.set(entry.key, entry); }, get: async (key: string) => disk.values.get(key), delete: async (key: string) => { disk.values.delete(key); } },
        });
        return { upgrade: () => undefined };
      } };
    }
  },
}));

let counter = 0;
const project = () => `p-test-${++counter}`;
const clients: AtelierClient[] = [];
const commands: Commande[] = [{ type: "niveau.creer", params: { id: "rdc", nom: "RDC", elevation: 0, hauteur: 3 } }];
const lot = (projectId: string, requestId = "request-1", etat: LotEntry["etat"] = "local"): LotEntry => ({ id: `${projectId}|${requestId}`, projectId, requestId, enveloppe: JSON.stringify({ requestId, baseRevision: 0, contract: CONTRAT_COMMANDES, label: "Créer RDC", commands }), label: "Créer RDC", etat, detail: etat === "conflit" ? JSON.stringify({ motif: "précondition", message: "Conflit original" }) : null, creeA: "2026-10-12T10:00:00Z", ordre: 0 });
async function client(projectId: string, readOnly = false): Promise<AtelierClient> {
  const c = new AtelierClient(projectId, { readOnly });clients.push(c);
  await c.demarrer();await c.envoyer();
  return c;
}

beforeEach(() => {
  vi.stubGlobal("indexedDB", {});vi.stubGlobal("navigator", { onLine: true });
  disk.lots.clear();disk.models.clear();disk.values.clear();disk.failRead = false;disk.failPut = false;disk.failDelete = false;disk.failCache = false;
  vi.spyOn(reachability, "get").mockReturnValue("reachable");
  vi.spyOn(reachability, "subscribe").mockReturnValue(() => undefined);
  vi.spyOn(api, "getAtelierModel").mockResolvedValue({ modele: modeleVide(), revision: 0, nativeId: "native-test" });
  vi.spyOn(api, "getAtelierJournal").mockResolvedValue({ revision: 0, entrees: [] });
  vi.spyOn(api, "postAtelierCommands").mockImplementation(async (_projectId: string, envelope: AtelierEnveloppe) => ({ revision: 1, journalId: "accepted", applique: [], effets: appliquerLot(modeleVide(), { ...envelope, commands }).effets, problemes: [], referencesAReparer: [] }));
});
afterEach(() => { for (const c of clients.splice(0)) c.arreter();onlineManager.setOnline(true);vi.restoreAllMocks();vi.unstubAllGlobals(); });

describe("projet occupé par une autre écriture", () => {
  afterEach(() => vi.useRealTimers());
  it("garde le lot, le dit à l'écran, le renvoie d'office et n'arrête aucune écriture", async () => {
    const id = project(), injoignable = vi.spyOn(reachability, "markUnreachable");
    vi.useFakeTimers();
    const c = await client(id);
    vi.mocked(api.postAtelierCommands).mockRejectedValueOnce(new ApiError(503, "etude_occupee", "occupé"));
    const envoi = vi.mocked(api.postAtelierCommands).mock.calls.length;
    const { requestId } = await c.executer(commands, "Créer RDC");
    await vi.advanceTimersByTimeAsync(100);
    expect(c.getSnapshot()).toMatchObject({ occupee: MESSAGE_OCCUPEE, envoiEnCours: false, lots: [{ etat: "local", enveloppe: { requestId } }] });
    await vi.advanceTimersByTimeAsync(11_000);
    expect(vi.mocked(api.postAtelierCommands).mock.calls.slice(envoi).map(([, e]) => e.requestId)).toEqual([requestId, requestId]);
    expect(c.getSnapshot()).toMatchObject({ occupee: null, lots: [], revisionServeur: 1 });
    expect(injoignable).not.toHaveBeenCalled();
  });
  it("une panne du serveur sur un lot se dit : le lot reste, repart avec le suivant, et le message s'efface", async () => {
    const c = await client(project());
    vi.mocked(api.postAtelierCommands).mockRejectedValueOnce(new ApiError(500, "internal", "erreur"));
    const { requestId } = await c.executer(commands, "Créer RDC");
    await vi.waitFor(() => expect(c.getSnapshot()).toMatchObject({ occupee: MESSAGE_ECHEC, envoiEnCours: false, lots: [{ etat: "local", enveloppe: { requestId } }] }));
    await c.envoyer();
    await vi.waitFor(() => expect(c.getSnapshot()).toMatchObject({ occupee: null, lots: [] }));
  });
  it("une modification trop lourde pour être reçue est refusée avec son motif, sans attendre", async () => {
    const c = await client(project());
    vi.mocked(api.postAtelierCommands).mockRejectedValueOnce(new ApiError(413, "payload_too_large", "Trop lourd"));
    await c.executer(commands, "Créer RDC");
    await vi.waitFor(() => expect(c.getSnapshot().lots).toMatchObject([{ etat: "refuse", detail: expect.objectContaining({}) }]));
    expect(c.getSnapshot().occupee).toBeNull();
  });
});

describe("durabilité observable des lots locaux", () => {
  it("une lecture échouée est inconnue, pas une file vide", async () => {
    const id = project();disk.failRead = true;
    await expect(localStore.lots(id)).rejects.toBeInstanceOf(LocalPersistenceError);
    expect(await localStore.lotsCount(id)).toBeNull();
    expect(queuePersistenceStore.get(id)).toMatchObject({ read: "error" });
    disk.failRead = false;
    expect(await localStore.lotsCount(id)).toBe(0);
    expect(queuePersistenceStore.get(id)).toMatchObject({ read: "ready", error: null });
  });
  it("un contenu local corrompu n'est pas présenté comme une file complète", async () => {
    const id = project(), entry = lot(id);entry.enveloppe = "broken";disk.lots.set(entry.id, entry);
    await expect(localStore.lots(id)).rejects.toBeInstanceOf(LocalPersistenceError);
    expect(await localStore.lotsCount(id)).toBeNull();
  });
  it("une écriture échouée garde le même brouillon en mémoire et sa reprise conserve son requestId", async () => {
    const id = project(), entry = lot(id);await localStore.lots(id);disk.failPut = true;
    await expect(localStore.putLot(entry)).rejects.toBeInstanceOf(LocalPersistenceError);
    expect(localStore.memoryLots(id)).toEqual([entry]);
    expect(queuePersistenceStore.get(id)).toMatchObject({ unsaved: 1, saving: 0 });
    expect(queuePersistenceStore.get(id).error).not.toBeNull();
    disk.failPut = false;
    expect(await localStore.retryLots(id)).toEqual([entry]);
    expect([...disk.lots.keys()]).toEqual([entry.id]);
    expect(queuePersistenceStore.get(id)).toMatchObject({ read: "ready", unsaved: 0, error: null });
  });
  it("un échec dans un projet ne modifie pas les états d'un autre", async () => {
    const a = project(), b = project();await localStore.lots(a);await localStore.lots(b);disk.failPut = true;
    await expect(localStore.putLot(lot(a))).rejects.toThrow();
    expect(queuePersistenceStore.get(b)).toMatchObject({ read: "ready", error: null, unsaved: 0 });
    expect(localStore.memoryLots(b)).toEqual([]);
  });
  it("un retrait non confirmé ne ressuscite pas le lot en mémoire, puis réessaie le même retrait", async () => {
    const id = project(), entry = lot(id);await localStore.lots(id);await localStore.putLot(entry);disk.failDelete = true;
    await expect(localStore.removeLot(id, entry.requestId)).rejects.toThrow();
    expect(await localStore.lots(id)).toEqual([]);
    expect(queuePersistenceStore.get(id)).toMatchObject({ unsaved: 1 });
    expect(disk.lots.has(entry.id)).toBe(true);
    disk.failDelete = false;await localStore.retryLots(id);
    expect(disk.lots.has(entry.id)).toBe(false);
    expect(queuePersistenceStore.get(id)).toMatchObject({ unsaved: 0, error: null });
  });
  it("le résumé distingue zéro lot sur disque d'un brouillon non sauvegardé", async () => {
    const id = project();await localStore.lots(id);disk.failPut = true;
    await expect(localStore.putLot(lot(id))).rejects.toThrow();
    const summary = await localStore.summary();
    expect(summary.pendingByProject[id] ?? 0).toBe(0);
    expect(summary.unconfirmedProjects).toContain(id);
    expect(summary.unsavedWrites).toBeGreaterThan(0);
  });
});

describe("file Atelier et reprises explicites", () => {
  it("un retour du navigateur en ligne envoie automatiquement le lot sauvegardé une seule fois", async () => {
    vi.mocked(reachability.get).mockRestore();
    vi.mocked(reachability.subscribe).mockRestore();
    const browser = { onLine: true };vi.stubGlobal("navigator", browser);
    const id = project(), c = await client(id);
    let accept!: () => void;
    const accepted = new Promise<void>((resolve) => { accept = resolve; });
    let serverRevision = 0;
    vi.mocked(api.postAtelierCommands).mockImplementation(async (projectId, envelope) => {
      expect(projectId).toBe(id);
      await accepted;
      serverRevision += 1;
      return { revision: serverRevision, journalId: "accepted", applique: [], effets: appliquerLot(modeleVide(), envelope).effets, problemes: [], referencesAReparer: [] };
    });
    vi.mocked(api.getAtelierModel).mockClear();vi.mocked(api.getAtelierJournal).mockClear();

    browser.onLine = false;reachability.browserOnlineChanged();
    const result = await c.executer(commands, "Créer RDC hors ligne");
    expect(reachability.get()).toBe("reachable");
    expect(onlineManager.isOnline()).toBe(false);
    expect(api.postAtelierCommands).not.toHaveBeenCalled();
    expect(api.getAtelierModel).not.toHaveBeenCalled();
    expect(api.getAtelierJournal).not.toHaveBeenCalled();
    expect([...disk.lots.values()].map((entry) => entry.requestId)).toEqual([result.requestId]);
    expect(queuePersistenceStore.get(id)).toMatchObject({ read: "ready", unsaved: 0, error: null });

    browser.onLine = true;reachability.browserOnlineChanged();reachability.browserOnlineChanged();
    // Aucun appel manuel à envoyer : le même événement que dans main.tsx doit réveiller la file.
    await vi.waitFor(() => expect(api.postAtelierCommands).toHaveBeenCalledTimes(1));
    expect(vi.mocked(api.postAtelierCommands).mock.calls[0]![1].requestId).toBe(result.requestId);
    expect(serverRevision).toBe(0);
    expect(c.getSnapshot().revisionServeur).toBe(0);
    expect(c.getSnapshot().lots).toHaveLength(1);
    accept();
    await vi.waitFor(() => expect(c.getSnapshot()).toMatchObject({ revisionServeur: 1, lots: [], envoiEnCours: false }));

    reachability.browserOnlineChanged();
    await vi.waitFor(() => expect(c.getSnapshot().envoiEnCours).toBe(false));
    expect(api.postAtelierCommands).toHaveBeenCalledTimes(1);
    expect(serverRevision).toBe(1);
    expect(disk.lots.size).toBe(0);
    expect(onlineManager.isOnline()).toBe(true);
  });
  // Serveur minimal : le modèle, le journal et la révision avancent ensemble ; chaque lecture peut être retenue.
  const serveurRetenu = () => {
    let etat = modeleVide(), revision = 0;
    const entrees: { requestId: string; resultRevision: number }[] = [];
    const porte = () => { let ouvrir!: () => void;const passee = new Promise<void>((resolve) => { ouvrir = resolve; });return { ouvrir, passee }; };
    const portes: { modele?: Promise<void>; journal?: Promise<void>; reponse?: Promise<void> } = {};
    vi.mocked(api.getAtelierModel).mockImplementation(async () => { const lu = { modele: etat, revision, nativeId: "n" };await portes.modele;return lu; });
    vi.mocked(api.getAtelierJournal).mockImplementation(async () => { await portes.journal;return { entrees: [...entrees] } as never; });
    vi.mocked(api.postAtelierCommands).mockImplementation(async (_id, envelope) => {
      const r = appliquerLot(etat, envelope);etat = r.etat;revision += 1;entrees.push({ requestId: envelope.requestId, resultRevision: revision });
      const reponse = { revision, journalId: envelope.requestId, applique: [], effets: r.effets, problemes: [], referencesAReparer: [] };
      await portes.reponse;return reponse;
    });
    return { porte, portes, revision: () => revision };
  };
  const niveau = (id: string): Commande[] => [{ type: "niveau.creer", params: { id, nom: id, elevation: 0, hauteur: 3 } }];
  it("un lot validé entre la lecture du modèle et celle du journal reste à l'écran", async () => {
    const id = project(), serveur = serveurRetenu(), c = await client(id);
    await c.executer(niveau("a"), "A");await c.envoyer();
    // Le modèle est lu sans B ; B est validé, sa réponse tarde ; le journal lu ensuite connaît B.
    const modele = serveur.porte(), reponse = serveur.porte();
    serveur.portes.modele = modele.passee;serveur.portes.reponse = reponse.passee;
    const relecture = c.relireServeur();
    await c.executer(niveau("b"), "B");
    await vi.waitFor(() => expect(serveur.revision()).toBe(2));
    modele.ouvrir();await relecture;
    expect(Object.keys(c.getSnapshot().etat.niveaux).sort()).toEqual(["a", "b"]);
    reponse.ouvrir();
    await vi.waitFor(() => expect(c.getSnapshot()).toMatchObject({ revisionServeur: 2, lots: [], envoiEnCours: false }));
    expect(Object.keys(c.getSnapshot().etat.niveaux).sort()).toEqual(["a", "b"]);
  });
  it("un lot saisi et validé pendant une relecture reste à l'écran, sans recul de révision", async () => {
    const id = project(), serveur = serveurRetenu(), c = await client(id);
    await c.executer(niveau("a"), "A");await c.envoyer();
    const modele = serveur.porte();
    serveur.portes.modele = modele.passee;
    const relecture = c.relireServeur();
    await c.executer(niveau("b"), "B");await c.envoyer();
    expect(c.getSnapshot()).toMatchObject({ revisionServeur: 2, lots: [] });
    modele.ouvrir();await relecture;
    expect(c.getSnapshot()).toMatchObject({ revisionServeur: 2, lots: [] });
    expect(Object.keys(c.getSnapshot().etat.niveaux).sort()).toEqual(["a", "b"]);
  });
  it("un lot saisi pendant la lecture du journal reste dans la file et part", async () => {
    const id = project(), serveur = serveurRetenu(), c = await client(id);
    await c.executer(niveau("a"), "A");await c.envoyer();
    const reponse = serveur.porte(), journal = serveur.porte();
    serveur.portes.reponse = reponse.passee;
    await c.executer(niveau("b"), "B");
    await vi.waitFor(() => expect(serveur.revision()).toBe(2));
    serveur.portes.journal = journal.passee;
    const relecture = c.relireServeur();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await c.executer(niveau("c"), "C");
    journal.ouvrir();await relecture;
    expect(Object.keys(c.getSnapshot().etat.niveaux).sort()).toEqual(["a", "b", "c"]);
    reponse.ouvrir();
    await vi.waitFor(() => expect(c.getSnapshot()).toMatchObject({ revisionServeur: 3, lots: [], envoiEnCours: false }));
    expect(Object.keys(c.getSnapshot().etat.niveaux).sort()).toEqual(["a", "b", "c"]);
    expect(api.postAtelierCommands).toHaveBeenCalledTimes(3);
  });
  it("préserve l'aperçu en mémoire sans envoyer un lot dont l'enregistrement a échoué", async () => {
    const id = project(), c = await client(id);disk.failPut = true;
    const result = await c.executer(commands, "Créer RDC");await c.envoyer();
    expect(c.getSnapshot().etat.niveaux.rdc).toBeDefined();
    expect(c.getSnapshot().lots.map((item) => item.enveloppe.requestId)).toEqual([result.requestId]);
    expect(api.postAtelierCommands).not.toHaveBeenCalled();
    disk.failPut = false;await c.reessayerSauvegarde();await c.envoyer();
    expect(api.postAtelierCommands).toHaveBeenCalledTimes(1);
    expect(vi.mocked(api.postAtelierCommands).mock.calls[0]![1].requestId).toBe(result.requestId);
    expect(c.getSnapshot().lots).toEqual([]);
  });
  it("n'envoie pas une file encore illisible, même si le serveur est joignable", async () => {
    const id = project();disk.failRead = true;const c = await client(id);
    await c.executer(commands, "Créer RDC");await c.envoyer();
    expect(api.postAtelierCommands).not.toHaveBeenCalled();
    expect(queuePersistenceStore.get(id).read).toBe("error");
  });
  it("un reçu serveur reste accepté si le nettoyage local échoue, sans second envoi", async () => {
    const id = project(), c = await client(id);disk.failDelete = true;
    await c.executer(commands, "Créer RDC");await c.envoyer();
    expect(c.getSnapshot()).toMatchObject({ revisionServeur: 1, lots: [] });
    expect(queuePersistenceStore.get(id).error).not.toBeNull();
    disk.failDelete = false;await c.reessayerSauvegarde();await c.envoyer();
    expect(api.postAtelierCommands).toHaveBeenCalledTimes(1);
    expect(disk.lots.size).toBe(0);
  });
  it("la lecture seule et l'absence de connexion interdisent la reprise d'un conflit", async () => {
    const id = project(), entry = lot(id, "conflict-1", "conflit");disk.lots.set(entry.id, entry);const c = await client(id, true);
    await expect(c.decider(entry.requestId, "rejouer")).rejects.toThrow("écriture");
    c.setReadOnly(false);vi.mocked(reachability.get).mockReturnValue("unreachable");
    await expect(c.decider(entry.requestId, "rejouer")).rejects.toThrow("connexion");
    expect(c.getSnapshot().lots[0]!.etat).toBe("conflit");
    expect(api.postAtelierCommands).not.toHaveBeenCalled();
  });
  it("un brouillon non sauvegardé interdit la reprise directe, même hors de l'interface", async () => {
    const id = project(), entry = lot(id, "conflict-2", "conflit");disk.lots.set(entry.id, entry);const c = await client(id);
    disk.failPut = true;await expect(localStore.putLot(entry)).rejects.toThrow();
    await expect(c.decider(entry.requestId, "rejouer")).rejects.toThrow("sauvegarde");
    expect(c.getSnapshot().lots[0]!.etat).toBe("conflit");
    expect(api.postAtelierCommands).not.toHaveBeenCalled();
  });
  it("un échec de relecture conserve le conflit antérieur avant toute tentative d'écriture", async () => {
    const id = project(), entry = lot(id, "conflict-3", "conflit");disk.lots.set(entry.id, entry);const c = await client(id);
    const previous = c.getSnapshot().lots[0];vi.mocked(api.getAtelierModel).mockRejectedValueOnce(new TypeError("offline"));
    await expect(c.decider(entry.requestId, "rejouer")).rejects.toThrow("offline");
    expect(c.getSnapshot().lots[0]).toEqual(previous);
    expect(c.getSnapshot().envoiEnCours).toBe(false);
    expect(api.postAtelierCommands).not.toHaveBeenCalled();
  });
  it("un échec réseau après la décision restaure le conflit et retire l'application provisoire de l'aperçu", async () => {
    const id = project(), entry = lot(id, "conflict-4", "conflit");disk.lots.set(entry.id, entry);const c = await client(id);
    vi.mocked(api.postAtelierCommands).mockRejectedValueOnce(new TypeError("offline"));
    await c.decider(entry.requestId, "rejouer");
    expect(c.getSnapshot().lots[0]!.etat).toBe("conflit");
    expect(c.getSnapshot().lots[0]!.enveloppe.requestId).toBe(entry.requestId);
    expect(c.getSnapshot().etat.niveaux.rdc).toBeUndefined();
    await c.envoyer();
    expect(api.postAtelierCommands).toHaveBeenCalledTimes(1);
  });
  it("un nouveau refus métier conserve son explication actuelle au lieu d'effacer le conflit", async () => {
    const id = project(), entry = lot(id, "conflict-5", "conflit");disk.lots.set(entry.id, entry);const c = await client(id);
    vi.mocked(api.postAtelierCommands).mockRejectedValueOnce(new ApiError(409, "conflict", "Version nouvelle", { motif: "precondition", message: "Version nouvelle" }));
    await c.decider(entry.requestId, "rejouer");
    expect(c.getSnapshot().lots[0]).toMatchObject({ etat: "conflit", detail: { message: "Version nouvelle" } });
    expect(api.postAtelierCommands).toHaveBeenCalledTimes(1);
  });
});

describe("persistance des saisies en pause", () => {
  const cache = (projects: string[]) => JSON.stringify({ clientState: { mutations: projects.map((projectId) => ({ state: { variables: { projectId } } })) } });
  it("signale l'échec de stockage aux seuls projets concernés puis confirme une vraie reprise", async () => {
    await persistQueryCacheValue("test-cache", cache([]));
    const id = project();disk.failCache = true;
    await expect(persistQueryCacheValue("test-cache", cache([id]))).rejects.toThrow();
    expect(queryPersistenceStore.get().failedProjects).toEqual([id]);
    expect(queryPersistenceStore.get().error).not.toBeNull();
    disk.failCache = false;await persistQueryCacheValue("test-cache", cache([id]));
    expect(queryPersistenceStore.get()).toMatchObject({ failedProjects: [], error: null, saving: false });
    expect(disk.values.get("test-cache")!.value).toBe(cache([id]));
  });
  it("signale un nettoyage échoué après acceptation afin de ne pas annoncer un cache purgé", async () => {
    const id = project();await persistQueryCacheValue("test-cache", cache([id]));disk.failCache = true;
    await expect(persistQueryCacheValue("test-cache", cache([]))).rejects.toThrow();
    expect(queryPersistenceStore.get().failedProjects).toContain(id);
    expect(disk.values.get("test-cache")!.value).toBe(cache([id]));
    disk.failCache = false;await persistQueryCacheValue("test-cache", cache([]));
    expect(queryPersistenceStore.get().failedProjects).toEqual([]);
  });
});

describe("cloisonnement des lots par compte (gestion des comptes, phase 2)", () => {
  afterEach(() => localStore.setOwner(null));
  it("un lot posé sous A porte A ; il n'est ni relu ni compté sous B", async () => {
    const id = project();
    localStore.setOwner("user-a");
    await localStore.putLot(lot(id));
    expect([...disk.lots.values()][0]?.userId).toBe("user-a");
    expect(await localStore.lotsCount(id)).toBe(1);
    localStore.setOwner("user-b");
    expect(await localStore.lots(id)).toEqual([]);
    expect((await localStore.summary()).pendingWrites).toBe(0);
  });
  it("oublierTout vide les files en mémoire (aucun lot de A n'est rejoué sous B)", async () => {
    const id = project();
    localStore.setOwner("user-a");
    await localStore.putLot(lot(id, "r-a"));
    expect(localStore.memoryLots(id)).toHaveLength(1);
    await localStore.oublierTout();
    expect(localStore.memoryLots(id)).toEqual([]);
  });
  it("le compte de l'onglet change pendant un envoi : l'Atelier de A n'envoie plus rien et ne réécrit pas sa file sous B", async () => {
    const id = project();
    poserCompteDesEnvois("user-a");
    localStore.setOwner("user-a");
    const a = await client(id);
    let echouer: (e: Error) => void = () => undefined;
    const envois = vi.spyOn(api, "postAtelierCommands").mockImplementation(() => new Promise((_ok, ko) => { echouer = ko; }));
    await a.executer(commands, "Créer RDC");
    await vi.waitFor(() => expect(envois).toHaveBeenCalledTimes(1));
    poserCompteDesEnvois("user-b");
    disk.lots.clear();
    localStore.setOwner("user-b");
    echouer(new DOMException("Le compte a changé.", "AbortError"));
    await a.envoyer();
    await new Promise((r) => setTimeout(r));
    expect(a.termine).toBe(true);
    expect(envois).toHaveBeenCalledTimes(1);
    expect(disk.lots.size).toBe(0);
    oublierCompteDesEnvois();
  });
});

describe("annuler et rétablir, l'un après l'autre (R1-054)", () => {
  /** Serveur simulé : trois entrées au journal ; une annulation fondée sur une révision dépassée est refusée, comme en vrai. */
  function serveur() {
    let revision = 3;
    const entree = (n: number, kind: string, inverseOf: string | null) => ({ id: `j${n}`, kind, requestId: `r${n}`, label: `Lot ${n}`, baseRevision: n - 1, resultRevision: n, inverseOf, inverse: { commands: [] }, commands: [] });
    const entrees = [1, 2, 3].map((n) => entree(n, "commande", null));
    const inverser = (kind: string) => async (_p: string, d: { baseRevision: number; journalId?: string }) => {
      const attendue = d.baseRevision;
      await new Promise((r) => setTimeout(r, 5));
      if (attendue !== revision) throw new ApiError(409, "conflit", null, { motif: "revision" });
      revision += 1;
      entrees.push(entree(revision, kind, d.journalId ?? null));
      return { revision, journalId: `j${revision}`, effets: null };
    };
    vi.spyOn(api, "getAtelierModel").mockImplementation(async () => ({ modele: modeleVide(), revision, nativeId: "n" }));
    vi.spyOn(api, "getAtelierJournal").mockImplementation(async () => ({ revision, entrees: [...entrees] }) as unknown as Awaited<ReturnType<typeof api.getAtelierJournal>>);
    const annuler = vi.spyOn(api, "postAtelierAnnuler").mockImplementation(inverser("annulation") as unknown as typeof api.postAtelierAnnuler);
    const retablir = vi.spyOn(api, "postAtelierRetablir").mockImplementation(inverser("retablissement") as unknown as typeof api.postAtelierRetablir);
    return { annuler, retablir };
  }
  const visees = (f: { mock: { calls: unknown[][] } }) => f.mock.calls.map((c) => (c[1] as { journalId: string }).journalId);

  it("deux clics proches annulent deux lots différents, aucun n'est perdu", async () => {
    const s = serveur();
    const c = await client(project());
    const deux = [c.annuler(), c.annuler()];
    expect(c.annulationEnCours).toBe(true);
    expect(await Promise.all(deux)).toEqual([true, true]);
    expect(visees(s.annuler)).toEqual(["j3", "j2"]);
    await vi.waitFor(() => expect(c.annulationEnCours).toBe(false));
  });
  it("rétablir cliqué pendant une annulation l'attend et la défait", async () => {
    const s = serveur();
    const c = await client(project());
    expect(await Promise.all([c.annuler(), c.retablir()])).toEqual([true, true]);
    expect([visees(s.annuler), visees(s.retablir)]).toEqual([["j3"], ["j4"]]);
  });
  it("un nouveau dessin posé pendant deux annulations n'est jamais annulé par la seconde", async () => {
    const s = serveur();
    const c = await client(project());
    const deux = [c.annuler(), c.annuler()];
    await c.executer([{ type: "niveau.creer", params: { id: "neuf", nom: "Neuf", elevation: 0, hauteur: 3 } }], "Neuf");
    expect((await Promise.all(deux))[1]).toBe(false);
    expect(visees(s.annuler)).toEqual(["j3"]);
  });
  it("un échec du serveur n'arrête pas le clic suivant ; en lecture seule rien ne part", async () => {
    const s = serveur();
    s.annuler.mockRejectedValueOnce(new Error("réseau"));
    const c = await client(project());
    const [un, deux] = await Promise.allSettled([c.annuler(), c.annuler()]);
    expect([un.status, deux.status]).toEqual(["rejected", "fulfilled"]);
    c.setReadOnly(true);
    expect(await c.annuler()).toBe(false);
    expect(s.annuler).toHaveBeenCalledTimes(2);
  });
  it("un lot pas encore parti quitte la file tout de suite", async () => {
    const c = await client(project());
    vi.spyOn(reachability, "get").mockReturnValue("unreachable");
    await c.executer(commands, "Créer RDC");
    const fait = c.annuler();
    expect(c.getSnapshot().lots).toEqual([]);
    expect(await fait).toBe(true);
  });
});
