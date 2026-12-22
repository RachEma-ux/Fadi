/** Exception à BD-7.4 : un essai par condition fixée, sur le vrai chemin d'oubli (`forgetDevice`) et de retour. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { QueryClient } from "@tanstack/react-query";

type Ligne = Record<string, unknown>;
const base = vi.hoisted(() => ({ tables: {} as Record<string, Map<string, Record<string, unknown>>> }));
vi.mock("dexie", () => ({
  default: class {
    version() {
      return { stores: () => {
        const table = (nom: string, cle: string) => {
          const m = (base.tables[nom] ??= new Map());
          return {
            put: async (l: Ligne) => { m.set(String(l[cle]), structuredClone(l)); },
            bulkPut: async (ls: Ligne[]) => { for (const l of ls) m.set(String(l[cle]), structuredClone(l)); },
            get: async (k: string) => m.get(k),
            bulkGet: async (ks: string[]) => ks.map((k) => m.get(k)),
            delete: async (k: string) => { m.delete(k); },
            bulkDelete: async (ks: string[]) => { for (const k of ks) m.delete(k); },
            clear: async () => { m.clear(); },
            toArray: async () => [...m.values()],
            where: () => ({ startsWith: (p: string) => ({ toArray: async () => [...m.values()].filter((l) => String(l[cle]).startsWith(p)) }), below: () => ({ primaryKeys: async () => [] }) }),
          };
        };
        Object.assign(this, {
          keyValue: table("keyValue", "key"), lots: table("lots", "id"), modelCache: table("modelCache", "projectId"), studioBrouillons: table("studioBrouillons", "cle"),
          studioContextes: table("studioContextes", "cle"), comPhotos: table("comPhotos", "id"), quarantaine: table("quarantaine", "id"),
        });
        return { upgrade: () => undefined };
      } };
    }
    on() { /* cycle de vie de la connexion : sans objet ici */ }
    transaction(_mode: string, ...reste: unknown[]) { return (reste.at(-1) as () => Promise<unknown>)(); }
  },
}));

import { ApiError } from "./api";
import { cadrageRetrouve, cadragesNonEnregistres, declarerCadrage } from "./cadrage-studio05";
import { creerGardeSession, forgetDevice } from "./auth-context";
import { localStore, type LotEntry } from "./local-store";
import { declarerCollecteurPlanches, DUREE_MISE_DE_COTE_MS, encoreValables, estExpirationSimple, rendreMiseDeCote, retourMiseDeCote } from "./mise-de-cote";
import { oublierSaisies, saisiePour } from "./saisie-gardee";
import { enregistrerBrouillon, enregistrerSuiviServeur } from "../modules/sandbox/planche/brouillon";
import { empreinteDessin } from "../modules/sandbox/planche/empreinte-dessin";
import { chargerIndex, enregistrerIndex, type InfoPlanche } from "../modules/sandbox/planche/registre-planches";
import { modeleVide } from "@parcours/sandbox-planche-model";

const A = "compte-a";
const quand = "2026-12-22T10:00:00.000Z";
const info = (id: string, nom: string, plus: Partial<InfoPlanche> = {}): InfoPlanche => ({ id, nom, altitudeRef: null, creeA: quand, modifieA: quand, ...plus });
const valeurs = () => base.tables["keyValue"]!;
const deCote = () => [...(base.tables["keyValue"]?.values() ?? [])].filter((l) => String(l["key"]).startsWith("mise-de-cote:"));
const lot = (projectId: string, etat: LotEntry["etat"], userId = A): LotEntry => ({ id: `${projectId}|${etat}|${userId}`, projectId, requestId: etat, userId, enveloppe: "{}", label: "Mur", etat, detail: null, creeA: quand, ordre: 0 });
let qc: QueryClient;
const connecter = (id: string) => localStorage.setItem("fadi.lastUser", JSON.stringify({ id, email: "x", displayName: null }));
const expirer = () => forgetDevice(qc, { expiree: true });

beforeEach(async () => {
  for (const m of Object.values(base.tables)) m.clear();
  const s = new Map<string, string>();
  vi.stubGlobal("indexedDB", {});
  vi.stubGlobal("localStorage", { get length() { return s.size; }, key: (i: number) => [...s.keys()][i] ?? null, getItem: (k: string) => s.get(k) ?? null, setItem: (k: string, v: string) => { s.set(k, v); }, removeItem: (k: string) => { s.delete(k); } });
  oublierSaisies();
  retourMiseDeCote.poser(null);
  declarerCollecteurPlanches(() => import("../modules/sandbox/planche/mise-de-cote-planches"));
  qc = new QueryClient();
  connecter(A);
  localStore.setOwner(A);
  qc.setQueryData(["projects"], [{ id: "p-propre", role: "proprietaire" }, { id: "p-partage", role: "editeur" }]);
  // Trois dessins : envoyé tel quel, modifié depuis l'envoi, jamais envoyé.
  const dessin = modeleVide();
  await enregistrerIndex({ courante: "envoye", planches: [info("envoye", "Déjà envoyé"), info("modifie", "Villa"), info("neuf", "Esquisse")] });
  for (const id of ["envoye", "modifie", "neuf"]) await enregistrerBrouillon(dessin, id);
  await enregistrerSuiviServeur({ versions: { envoye: 3, modifie: 2 }, envois: { envoye: quand, modifie: quand }, empreintes: { envoye: await empreinteDessin(dessin, "Déjà envoyé"), modifie: "0".repeat(64) } });
  await localStore.putLot(lot("p-propre", "local"));
  await localStore.putLot(lot("p-propre", "synchronise"));
  saisiePour("etape:p-propre:3:surface", "120").taper("135");
  saisiePour("etape:p-propre:3:zone", "UB");
});
afterEach(() => vi.unstubAllGlobals());

describe("mise de côté après une expiration simple", () => {
  it("1. garde seulement ce qui n'est pas encore envoyé, efface tout le reste", async () => {
    await localStore.setValue("fadi-queries-1", JSON.stringify({ clientState: {} }));
    await localStore.setValue("planche-brouillon:p-propre", "géométrie");
    await expirer();
    expect(valeurs().size).toBe(1);
    expect(base.tables["lots"]!.size).toBe(0);
    const texte = String(deCote()[0]!["value"]);
    expect(texte).toContain("Villa");
    expect(texte).toContain("Esquisse");
    expect(texte).not.toContain("Déjà envoyé");
    const { contenu } = JSON.parse(texte) as { contenu: { dessins: number; lots: LotEntry[]; champs: unknown[] } };
    expect(contenu.dessins).toBe(2);
    expect(contenu.lots.map((l) => l.etat)).toEqual(["local"]);
    expect(contenu.champs).toEqual([{ projectId: "p-propre", cle: "etape:p-propre:3:surface", saisie: "135", base: "120" }]);
    expect(qc.getQueryData(["projects"])).toBeUndefined();
  });

  it("2. seulement si le serveur a dit que la session a simplement expiré ; sinon tout s'efface, même ce qui attendait", async () => {
    expect(estExpirationSimple(new ApiError(401, "authentication_required", null, { error: "authentication_required", expiree: true }))).toBe(true);
    expect(estExpirationSimple(new ApiError(401, "authentication_required", null, { error: "authentication_required" }))).toBe(false);
    expect(estExpirationSimple(new ApiError(401, "authentication_required", null, null))).toBe(false);
    expect(estExpirationSimple(new ApiError(403, "authentication_required", null, { expiree: true }))).toBe(false);
    expect(estExpirationSimple(new TypeError("réseau"))).toBe(false);
    await expirer();
    expect(deCote()).toHaveLength(1);
    // Compte suspendu ou session révoquée entre-temps : le serveur ne dit plus « expirée ».
    await forgetDevice(qc);
    expect(valeurs().size).toBe(0);
  });

  it("2 bis. la garde de session transmet le refus reçu", async () => {
    const purger = vi.fn(async () => undefined);
    const refus = new ApiError(401, "authentication_required", null, { expiree: true });
    await creerGardeSession({ connecte: () => true, purger })(refus);
    expect(purger).toHaveBeenCalledWith(refus);
  });

  it("3. rien n'est signalé avant la reconnexion ; un autre compte efface sans rien montrer", async () => {
    await expirer();
    expect(retourMiseDeCote.get()).toBeNull();
    expect(valeurs().has("sandbox-planches-index")).toBe(false);
    expect(localStorage.getItem("fadi.lastUser")).toBeNull();
    await rendreMiseDeCote("compte-b");
    expect(retourMiseDeCote.get()).toBeNull();
    expect(valeurs().size).toBe(0);
    expect(base.tables["lots"]!.size).toBe(0);
    await rendreMiseDeCote(A);
    expect(retourMiseDeCote.get()).toBeNull();
  });

  it("4. sept jours au plus ; une horloge reculée ne prolonge rien ; revenir sur la page de connexion ne relance pas le délai", async () => {
    await expirer();
    const lignes = deCote() as unknown as Parameters<typeof encoreValables>[0];
    const depuis = Date.parse((JSON.parse(lignes[0]!.value) as { misA: string }).misA);
    expect(encoreValables(lignes, depuis + DUREE_MISE_DE_COTE_MS - 1)).toHaveLength(1);
    expect(encoreValables(lignes, depuis + DUREE_MISE_DE_COTE_MS)).toHaveLength(0);
    expect(encoreValables(lignes, depuis - 1)).toHaveLength(0);
    await expirer();
    expect(JSON.parse(String(deCote()[0]!["value"]))).toMatchObject({ misA: new Date(depuis).toISOString() });
    await localStore.miseDeCoteElaguer((l) => encoreValables(l, depuis + DUREE_MISE_DE_COTE_MS));
    expect(deCote()).toHaveLength(0);
  });

  it("5. au retour, tout reprend sa place avec la version du serveur dont il part, et l'écran le dit", async () => {
    await expirer();
    connecter(A);
    await rendreMiseDeCote(A);
    expect(retourMiseDeCote.get()).toEqual({ dessins: 2, modifications: 1, champs: 1, cadrages: 0 });
    expect((await chargerIndex()).planches.map((p) => p.nom)).toEqual(["Villa", "Esquisse"]);
    expect(JSON.parse(String(valeurs().get("sandbox-planche-brouillon:serveur")!["value"]))).toMatchObject({ versions: { modifie: 2 } });
    expect([...base.tables["lots"]!.values()].map((l) => l["etat"])).toEqual(["local"]);
    // Le serveur a changé entre-temps : l'écart est montré, la saisie n'écrase rien.
    const s = saisiePour("etape:p-propre:3:surface", "150");
    s.recevoir("150");
    expect(s.etat()).toMatchObject({ saisie: "135", autre: { valeur: "150" } });
    expect(deCote()).toHaveLength(0);
  });

  it("6. jamais un dessin de session partagée ni un projet dont on n'est pas propriétaire, rôle inconnu compris", async () => {
    const idx = await chargerIndex();
    await enregistrerIndex({ ...idx, planches: idx.planches.map((p) => (p.id === "modifie" ? { ...p, session: true as const } : p)) });
    for (const p of ["p-partage", "p-inconnu"]) {
      await localStore.putLot(lot(p, "local"));
      saisiePour(`etape:${p}:3:surface`, "1").taper("2");
    }
    await expirer();
    const texte = String(deCote()[0]!["value"]);
    expect(texte).not.toContain("Villa");
    expect(texte).not.toContain("p-partage");
    expect(texte).not.toContain("p-inconnu");
    expect(texte).toContain("Esquisse");
  });

  it("Studio 05 : seuls les textes du cadrage pas encore enregistré, rendus une fois à la même étude", async () => {
    const vide = { nom: "", question: "", territoire: "", phase: "Opportunité", scenario: "A" };
    const ecrit = { ...vide, nom: "Cour partagée", referenceSite: { longitude: 6.14 } };
    const retirer = declarerCadrage(() => ({ etude: "12", formulaire: ecrit, base: vide }));
    await expirer();
    retirer();
    const texte = String(deCote()[0]!["value"]);
    expect(texte).toContain("Cour partagée");
    expect(texte).not.toContain("referenceSite");
    expect(cadragesNonEnregistres()).toEqual([]);
    await rendreMiseDeCote(A);
    expect(retourMiseDeCote.get()).toMatchObject({ cadrages: 1 });
    expect([cadrageRetrouve(null), cadrageRetrouve("12")?.formulaire.nom]).toEqual([null, "Cour partagée"]);
    // Pas encore rouvert, la session expire de nouveau : il attend encore. Session révoquée : effacé.
    connecter(A);
    await expirer();
    expect(String(deCote()[0]!["value"])).toContain("Cour partagée");
    await rendreMiseDeCote(A);
    connecter(A);
    await forgetDevice(qc);
    expect([deCote().length, cadragesNonEnregistres().length]).toEqual([0, 0]);
  });
  it("Studio 05 : un cadrage déjà enregistré ne laisse rien", async () => {
    const f = { nom: "Enregistrée", question: "", territoire: "", phase: "Opportunité", scenario: "A" };
    const retirer = declarerCadrage(() => ({ etude: "12", formulaire: f, base: { ...f } }));
    expect(cadragesNonEnregistres()).toEqual([]);
    retirer();
  });

  it("deux onglets expirent ensemble : le second ajoute ce qu'il tient, sans perdre ce que le premier a rangé", async () => {
    await expirer();
    connecter(A);
    qc.setQueryData(["projects"], [{ id: "p-propre", role: "proprietaire" }]);
    saisiePour("etape:p-propre:4:note", "").taper("à revoir");
    await expirer();
    await rendreMiseDeCote(A);
    expect(retourMiseDeCote.get()).toEqual({ dessins: 2, modifications: 1, champs: 2, cadrages: 0 });
  });

  it("saisies en file sur le disque après un rechargement : gardées pour le propriétaire seulement", async () => {
    oublierSaisies();
    const vide = new QueryClient();
    const envoi = (projectId: string) => ({ mutationKey: ["step-patch"], state: { variables: { projectId, stepNumber: 5, body: { fields: { hauteur: 9 }, baseline: { hauteur: 8 } } } } });
    await localStore.setValue("fadi-queries-1", JSON.stringify({ clientState: { queries: [{ queryKey: ["project", "p-propre"], state: { data: { id: "p-propre", role: "proprietaire" } } }], mutations: [envoi("p-propre"), envoi("p-partage")] } }));
    await forgetDevice(vide, { expiree: true });
    const { contenu } = JSON.parse(String(deCote()[0]!["value"])) as { contenu: { champs: unknown[] } };
    expect(contenu.champs).toEqual([{ projectId: "p-propre", cle: "etape:p-propre:5:hauteur", saisie: "9", base: "8" }]);
  });
});
