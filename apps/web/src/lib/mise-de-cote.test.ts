/** Exception à BD-7.4 : un essai par condition fixée, sur le vrai chemin d'oubli (`forgetDevice`) et de retour. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { QueryClient } from "@tanstack/react-query";

type Ligne = Record<string, unknown>;
const base = vi.hoisted(() => ({ tables: {} as Record<string, Map<string, Record<string, unknown>>>, suite: Promise.resolve() as Promise<unknown> }));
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
            where: () => ({ startsWith: (p: string) => ({ toArray: async () => [...m.values()].filter((l) => String(l[cle]).startsWith(p)) }), equals: (v: unknown) => ({ sortBy: async () => [...m.values()].filter((l) => l["projectId"] === v) }), below: () => ({ primaryKeys: async () => [] }) }),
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
    // Une transaction d'écriture attend la précédente, comme dans la base du navigateur.
    transaction(_mode: string, ...reste: unknown[]) {
      const t = base.suite.then(reste.at(-1) as () => Promise<unknown>);
      base.suite = t.catch(() => undefined);
      return t;
    }
  },
}));

import { ApiError } from "./api";
import { cadrageEnregistre, cadrageRepris, cadrageRetrouve, cadragesNonEnregistres, COPIE_CADRAGE, declarerCadrage } from "./cadrage-studio05";
import { creerGardeSession, forgetDevice, oublierOnglet } from "./auth-context";
import { localStore, type LotEntry } from "./local-store";
import { compteExpire, declarerCollecteurPlanches, DUREE_MISE_DE_COTE_MS, encoreValables, empreinteCompte, rendreMiseDeCote, retourMiseDeCote, verifierRetours } from "./mise-de-cote";
import { oublierSaisies, saisiePour } from "./saisie-gardee";
import { CopieSurAppareil } from "./saisie-sur-appareil";
import { cleDe, enregistrerBrouillon, enregistrerSuiviServeur, serialiserBrouillon } from "../modules/sandbox/planche/brouillon";
import { empreinteDessin } from "../modules/sandbox/planche/empreinte-dessin";
import { chargerIndex, enregistrerIndex, type InfoPlanche } from "../modules/sandbox/planche/registre-planches";
import { declarerPlancheOuverte } from "../modules/sandbox/planche/mise-de-cote-planches";
import { modeleVide } from "@parcours/sandbox-planche-model";

const A = "compte-a";
const quand = "2026-12-22T10:00:00.000Z";
const info = (id: string, nom: string, plus: Partial<InfoPlanche> = {}): InfoPlanche => ({ id, nom, altitudeRef: null, creeA: quand, modifieA: quand, ...plus });
const valeurs = () => base.tables["keyValue"]!;
const deCote = () => [...(base.tables["keyValue"]?.values() ?? [])].filter((l) => String(l["key"]).startsWith("mise-de-cote:"));
const lot = (projectId: string, etat: LotEntry["etat"], userId = A): LotEntry => ({ id: `${projectId}|${etat}`, projectId, requestId: etat, userId, enveloppe: JSON.stringify({ requestId: etat }), label: "Mur", etat, detail: null, creeA: quand, ordre: 0 });
let qc: QueryClient;
const connecter = (id: string) => localStorage.setItem("fadi.lastUser", JSON.stringify({ id, email: "x", displayName: null }));
const expirer = async (compte = A) => forgetDevice(qc, { expiree: await empreinteCompte(compte) });

beforeEach(async () => {
  for (const m of Object.values(base.tables)) m.clear();
  const s = new Map<string, string>();
  vi.stubGlobal("indexedDB", {});
  vi.stubGlobal("localStorage", { get length() { return s.size; }, key: (i: number) => [...s.keys()][i] ?? null, getItem: (k: string) => s.get(k) ?? null, setItem: (k: string, v: string) => { s.set(k, v); }, removeItem: (k: string) => { s.delete(k); } });
  oublierSaisies();
  retourMiseDeCote.oublier();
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
    expect(compteExpire(new ApiError(401, "authentication_required", null, { error: "authentication_required", expiree: "e" }))).toBe("e");
    expect(compteExpire(new ApiError(401, "authentication_required", null, { error: "authentication_required" }))).toBeNull();
    expect(compteExpire(new ApiError(401, "authentication_required", null, null))).toBeNull();
    expect(compteExpire(new ApiError(403, "authentication_required", null, { expiree: "e" }))).toBeNull();
    expect(compteExpire(new TypeError("réseau"))).toBeNull();
    await expirer();
    expect(deCote()).toHaveLength(1);
    // Compte suspendu ou session révoquée entre-temps : le serveur ne dit plus « expirée ».
    await forgetDevice(qc);
    expect(valeurs().size).toBe(0);
  });

  it("2 bis. la garde de session transmet le refus reçu", async () => {
    const purger = vi.fn(async () => undefined);
    const refus = new ApiError(401, "authentication_required", null, { expiree: "e" });
    await creerGardeSession({ connecte: () => true, purger })(refus);
    expect(purger).toHaveBeenCalledWith(refus);
  });

  it("2 ter. l'appareil connaît un autre compte que celui de la session expirée : tout s'efface", async () => {
    await expirer("compte-b");
    expect(valeurs().size).toBe(0);
    await expirer();
    expect(valeurs().size).toBe(0);
  });

  it("2 quater. un onglet qui perd son compte sans en connaître la cause oublie tout et n'écrit rien", async () => {
    const lire = vi.fn(() => null);
    const retirer = [declarerPlancheOuverte(lire), declarerCadrage(A, lire)];
    const avant = JSON.stringify([...valeurs()]);
    oublierOnglet(qc);
    expect(lire).not.toHaveBeenCalled();
    expect(JSON.stringify([...valeurs()])).toBe(avant);
    expect(saisiePour("etape:p-propre:3:surface", "120").etat().saisie).toBe("120");
    for (const r of retirer) r();
  });

  it("le dessin à l'écran, pas encore écrit, est mis de côté sans passer par le stockage en clair", async () => {
    const index = await chargerIndex();
    const poser = vi.spyOn(localStore, "setValueChecked");
    const retirer = declarerPlancheOuverte(() => ({ id: "neuf", texte: serialiserBrouillon({ ...modeleVide(), nom: "dernier trait" } as never), index }));
    await expirer();
    retirer();
    expect(poser).not.toHaveBeenCalled();
    expect(JSON.parse(String(deCote()[0]!["value"])).contenu.planches).toHaveProperty(cleDe("neuf"));
    poser.mockRestore();
  });

  it("le compte change dans un autre onglet pendant la lecture : cet onglet n'oublie plus rien, le nouveau compte garde le sien", async () => {
    let encore = true;
    declarerCollecteurPlanches(async () => ({ ...(await import("../modules/sandbox/planche/mise-de-cote-planches")), collecter: async () => { encore = false; connecter("compte-b"); return { lignes: {}, dessins: 0 }; } }));
    const avant = valeurs().size;
    await forgetDevice(qc, { expiree: await empreinteCompte(A), encore: () => encore });
    expect(JSON.parse(localStorage.getItem("fadi.lastUser")!)).toMatchObject({ id: "compte-b" });
    expect(valeurs().size).toBe(avant);
  });

  it("le module de la Planche n'est demandé au retour que si des dessins attendent ce compte", async () => {
    let demandes = 0;
    const compter = () => declarerCollecteurPlanches(() => { demandes += 1; return import("../modules/sandbox/planche/mise-de-cote-planches"); });
    compter();
    await rendreMiseDeCote(A);
    expect(demandes).toBe(0);
    await expirer();
    demandes = 0;
    connecter(A);
    await rendreMiseDeCote(A);
    expect(demandes).toBe(1);
    expect(retourMiseDeCote.get()?.lignes.filter((l) => l.genre === "dessin").map((l) => l.nom)).toEqual(["Villa", "Esquisse"]);
    // Seuls des textes attendent encore : rien à demander à la Planche.
    await rendreMiseDeCote(A);
    expect(demandes).toBe(1);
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
    // Contrôlé aussi au retour du compte : huit jours après, rien n'est rendu ni dit.
    const rangees = [...valeurs()];
    await rendreMiseDeCote(A, depuis + DUREE_MISE_DE_COTE_MS);
    expect([retourMiseDeCote.get(), valeurs().size, saisiePour("etape:p-propre:3:surface", "120").etat().saisie]).toEqual([null, 0, "120"]);
    for (const [k, l] of rangees) valeurs().set(k, l);
    await localStore.miseDeCoteRemplacer((l) => encoreValables(l, depuis + DUREE_MISE_DE_COTE_MS));
    expect(deCote()).toHaveLength(0);
  });

  it("5. au retour, tout reprend sa place avec la version du serveur dont il part, et l'écran le dit", async () => {
    await expirer();
    connecter(A);
    await rendreMiseDeCote(A);
    expect(retourMiseDeCote.get()!.lignes).toEqual([
      { cle: "dessin:modifie", genre: "dessin", id: "modifie", nom: "Villa", nombre: 1 },
      { cle: "dessin:neuf", genre: "dessin", id: "neuf", nom: "Esquisse", nombre: 1 },
      { cle: "atelier:p-propre", genre: "atelier", id: "p-propre", nom: "", nombre: 1 },
      { cle: "parcours:p-propre:3", genre: "parcours", id: "p-propre", nom: "", nombre: 1, etape: 3 },
    ]);
    expect(Date.parse(retourMiseDeCote.get()!.jusqua) - Date.now()).toBeGreaterThan(DUREE_MISE_DE_COTE_MS - 60_000);
    expect((await chargerIndex()).planches.map((p) => p.nom)).toEqual(["Villa", "Esquisse"]);
    expect(JSON.parse(String(valeurs().get("sandbox-planche-brouillon:serveur")!["value"]))).toMatchObject({ versions: { modifie: 2 } });
    expect([...base.tables["lots"]!.values()].map((l) => l["etat"])).toEqual(["local"]);
    // Le serveur a changé entre-temps : l'écart est montré, la saisie n'écrase rien.
    const s = saisiePour("etape:p-propre:3:surface", "150");
    s.recevoir("150");
    expect(s.etat()).toMatchObject({ saisie: "135", autre: { valeur: "150" } });
  });

  /** Ce que l'appareil garde encore pour le compte, dessins et lots rendus exclus. */
  const rangee = () => (deCote()[0] ? JSON.parse(String(deCote()[0]!["value"])) as { misA: string; contenu: { champs: { cle: string }[]; planches: object; lots: unknown[] }; lignes: { cle: string }[] } : null);
  const recharger = () => { oublierSaisies(); retourMiseDeCote.oublier(); return rendreMiseDeCote(A); };

  it("5 bis. rouvrir ou fermer l'avis n'efface rien : un rechargement rend encore le texte, jusqu'à son enregistrement", async () => {
    await expirer();
    connecter(A);
    await rendreMiseDeCote(A);
    const { misA } = rangee()!;
    await retourMiseDeCote.dite("dessin:neuf");
    await recharger();
    expect(retourMiseDeCote.get()!.lignes.map((l) => l.cle)).toEqual(["dessin:modifie", "atelier:p-propre", "parcours:p-propre:3"]);
    await retourMiseDeCote.dite(null);
    await recharger();
    expect(retourMiseDeCote.get()).toBeNull();
    const s = saisiePour("etape:p-propre:3:surface", "120");
    expect(s.etat().saisie).toBe("135");
    expect(rangee()).toMatchObject({ misA, contenu: { planches: {}, lots: [] }, lignes: [] });
    serveur(() => ({ statut: 200, corps: { name: "Villa", role: "proprietaire" } }));
    await verifierRetours();
    await s.soumettre("135", async () => "135");
    await vi.waitFor(() => expect(deCote()).toHaveLength(0));
    await recharger();
    expect(saisiePour("etape:p-propre:3:surface", "140").etat().saisie).toBe("140");
  });

  it("5 ter. accès retiré entre-temps : le contenu est effacé, sans être montré", async () => {
    saisiePour("etape:p-propre:4:note", "").taper("à revoir");
    await expirer();
    connecter(A);
    await rendreMiseDeCote(A);
    localStore.setOwner(A);
    for (const l of retourMiseDeCote.get()!.lignes.filter((x) => x.id === "p-propre")) await retourMiseDeCote.effacer(l);
    expect(saisiePour("etape:p-propre:3:surface", "120").propre()).toBe(true);
    expect(base.tables["lots"]!.size).toBe(0);
    expect(rangee()).toMatchObject({ contenu: { champs: [] }, lignes: [{ cle: "dessin:modifie" }, { cle: "dessin:neuf" }] });
  });

  /** Réponses du serveur aux lectures d'accès. */
  const serveur = (repondre: (chemin: string) => { statut: number; corps?: unknown } | null) => {
    const lues: string[] = [];
    vi.stubGlobal("fetch", async (u: string) => {
      const chemin = new URL(u, "http://x").pathname;
      lues.push(chemin);
      const r = repondre(chemin);
      if (!r) throw new TypeError("Failed to fetch");
      return new Response(JSON.stringify(r.corps ?? {}), { status: r.statut, headers: { "Content-Type": "application/json" } });
    });
    return lues;
  };

  it.each([[403], [404], [410]])("5 quater. accès retiré (%i) : effacé même si l'avis a été fermé avant la réponse du serveur", async (statut) => {
    await expirer();
    connecter(A);
    await rendreMiseDeCote(A);
    localStore.setOwner(A);
    await retourMiseDeCote.dite(null);
    serveur(() => ({ statut }));
    await verifierRetours();
    expect(saisiePour("etape:p-propre:3:surface", "120").propre()).toBe(true);
    expect(base.tables["lots"]!.size).toBe(0);
    expect(deCote()).toHaveLength(0);
  });

  it("5 quinquies. serveur injoignable, avis fermé, page rechargée : l'accès est encore à vérifier, puis le contenu est effacé", async () => {
    await expirer();
    connecter(A);
    await rendreMiseDeCote(A);
    localStore.setOwner(A);
    await retourMiseDeCote.dite(null);
    serveur(() => null);
    await verifierRetours();
    expect(base.tables["lots"]!.size).toBe(1);
    await recharger();
    const lues = serveur((c) => (c.endsWith("/projects/p-propre") ? { statut: 200, corps: { name: "Villa", role: "editeur" } } : { statut: 500 }));
    await verifierRetours();
    expect(lues.length).toBeGreaterThan(0);
    expect(base.tables["lots"]!.size).toBe(0);
    expect(deCote()).toHaveLength(0);
  });

  it("5 sexies. accès confirmé : le nom vient du serveur, et la question n'est plus posée au rechargement", async () => {
    await expirer();
    connecter(A);
    await rendreMiseDeCote(A);
    localStore.setOwner(A);
    serveur(() => ({ statut: 200, corps: { name: "Villa", role: "proprietaire" } }));
    await verifierRetours();
    expect(retourMiseDeCote.get()!.acces["atelier:p-propre"]).toEqual({ etat: "ouvert", nom: "Villa" });
    expect(base.tables["lots"]!.size).toBe(1);
    await retourMiseDeCote.dite(null);
    await recharger();
    const lues = serveur(() => ({ statut: 404 }));
    await verifierRetours();
    expect(lues).toEqual([]);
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

  it("6 bis. lot de l'Atelier d'un projet que cet onglet n'a jamais lu : gardé si l'onglet qui l'a fait était propriétaire", async () => {
    for (const p of ["p-ailleurs", "p-partage"]) await localStore.putLot({ ...lot(p, "local"), proprietaire: true });
    await localStore.putLot(lot("p-inconnu", "local"));
    await expirer();
    const lots = (JSON.parse(String(deCote()[0]!["value"])) as { contenu: { lots: { projectId: string }[] } }).contenu.lots.map((l) => l.projectId);
    expect(lots.sort()).toEqual(["p-ailleurs", "p-propre"]);
  });

  it("Studio 05 : seuls les textes du cadrage pas encore enregistré, rendus une fois à la même étude", async () => {
    const vide = { nom: "", question: "", territoire: "", phase: "Opportunité", scenario: "A" };
    const ecrit = { ...vide, nom: "Cour partagée", referenceSite: { longitude: 6.14 } };
    const retirer = declarerCadrage(A, () => ({ etude: "12", formulaire: ecrit, base: vide }));
    await expirer();
    retirer();
    const texte = String(deCote()[0]!["value"]);
    expect(texte).toContain("Cour partagée");
    expect(texte).not.toContain("referenceSite");
    expect(cadragesNonEnregistres(A)).toEqual([]);
    await rendreMiseDeCote(A);
    expect(retourMiseDeCote.get()!.lignes).toContainEqual({ cle: "cadrage:12", genre: "cadrage", id: "12", nom: "Cour partagée", nombre: 1 });
    expect([cadrageRetrouve(null), cadrageRetrouve("12")?.formulaire.nom]).toEqual([null, "Cour partagée"]);
    // Pas encore rouvert, la session expire de nouveau : il attend encore. Session révoquée : effacé.
    connecter(A);
    await expirer();
    expect(String(deCote()[0]!["value"])).toContain("Cour partagée");
    await rendreMiseDeCote(A);
    connecter(A);
    await forgetDevice(qc);
    expect([deCote().length, cadragesNonEnregistres(A).length]).toEqual([0, 0]);
  });
  it("Studio 05 : repris à l'écran, le cadrage survit à un rechargement ; enregistré, il n'attend plus", async () => {
    const vide = { nom: "", question: "", territoire: "", phase: "Opportunité", scenario: "A" };
    const retirer = declarerCadrage(A, () => ({ etude: "12", formulaire: { ...vide, nom: "Cour" }, base: vide }));
    await expirer();
    retirer();
    connecter(A);
    await rendreMiseDeCote(A);
    cadrageRepris("12");
    await recharger();
    expect(cadrageRetrouve("12")?.formulaire.nom).toBe("Cour");
    cadrageEnregistre("12");
    await vi.waitFor(() => expect(rangee()?.contenu).toMatchObject({ cadrages: [] }));
    await recharger();
    expect(cadrageRetrouve("12")).toBeNull();
  });
  it("Studio 05 : page rechargée puis session expirée avant d'y revenir, la copie de l'appareil est mise de côté, puis part", async () => {
    const vide = { nom: "", question: "", territoire: "", phase: "Opportunité", scenario: "A" };
    localStore.setOwner(A);
    expect(await new CopieSurAppareil(A, COPIE_CADRAGE).ecrire([{ etude: null, formulaire: { ...vide, nom: "Cour rechargée" }, base: vide }])).toBe(true);
    await expirer();
    expect(String(deCote()[0]!["value"])).toContain("Cour rechargée");
    expect([...valeurs().keys()].filter((k) => k.startsWith("saisie-gardee:"))).toEqual([]);
    await rendreMiseDeCote(A);
    expect(cadrageRetrouve(null)?.formulaire.nom).toBe("Cour rechargée");
  });
  it("Studio 05 : l'étude ouverte sous un autre compte n'est jamais collectée", async () => {
    const vide = { nom: "", question: "", territoire: "", phase: "Opportunité", scenario: "A" };
    const retirer = declarerCadrage("compte-b", () => ({ etude: "9", formulaire: { ...vide, nom: "Étude de B" }, base: vide }));
    await expirer();
    retirer();
    expect(String(deCote()[0]!["value"])).not.toContain("Étude de B");
  });
  it("Studio 05 : un cadrage déjà enregistré ne laisse rien", async () => {
    const f = { nom: "Enregistrée", question: "", territoire: "", phase: "Opportunité", scenario: "A" };
    const retirer = declarerCadrage(A, () => ({ etude: "12", formulaire: f, base: { ...f } }));
    expect(cadragesNonEnregistres(A)).toEqual([]);
    retirer();
  });

  it("deux onglets expirent ensemble : le second ajoute ce qu'il tient, sans perdre ce que le premier a rangé", async () => {
    await expirer();
    connecter(A);
    qc.setQueryData(["projects"], [{ id: "p-propre", role: "proprietaire" }]);
    saisiePour("etape:p-propre:4:note", "").taper("à revoir");
    await expirer();
    await rendreMiseDeCote(A);
    expect(retourMiseDeCote.get()!.lignes.map((l) => l.cle)).toEqual(["dessin:modifie", "dessin:neuf", "atelier:p-propre", "parcours:p-propre:3", "parcours:p-propre:4"]);
  });

  it("saisies en file sur le disque après un rechargement : gardées pour le propriétaire seulement", async () => {
    oublierSaisies();
    const vide = new QueryClient();
    const envoi = (projectId: string) => ({ mutationKey: ["step-patch"], state: { variables: { projectId, stepNumber: 5, body: { fields: { hauteur: 9 }, baseline: { hauteur: 8 } } } } });
    await localStore.setValue("fadi-queries-1", JSON.stringify({ clientState: { queries: [{ queryKey: ["project", "p-propre"], state: { data: { id: "p-propre", role: "proprietaire" } } }], mutations: [envoi("p-propre"), envoi("p-partage")] } }));
    await forgetDevice(vide, { expiree: await empreinteCompte(A) });
    const { contenu } = JSON.parse(String(deCote()[0]!["value"])) as { contenu: { champs: unknown[] } };
    expect(contenu.champs).toEqual([{ projectId: "p-propre", cle: "etape:p-propre:5:hauteur", saisie: "9", base: "8" }]);
  });
});
