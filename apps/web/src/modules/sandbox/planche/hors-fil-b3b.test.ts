/**
 * Voie B, lot B3-b (CE-03, suite du pilote Sandbox) : caractérisation du scan des murs et du contrôle de l'enveloppe
 * hors du fil principal. Ces essais passent à l'identique avant et après le passage des deux calculs sur l'hôte commun
 * des Workers (`lib/calcul/hote-worker.ts`) : ils n'observent que le contrat de la Planche (issues, résultat rendu,
 * annulation, délai, dernier résultat seul), jamais le protocole entre client et travailleur.
 *
 * Le faux Worker exécute le **vrai** module du travailleur dans le processus d'essai (sa portée `self` est simulée) ;
 * les modes « muet » et « plante » simulent un travailleur qui ne répond pas ou qui tombe.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ajouterRectangle, controlerEnveloppe, detecterMursScan, modeleVide, type ImageGrise, type Modele, type ResultatControleEnveloppe } from "@parcours/sandbox-planche-model";
import { calculerMursScan, DELAI_SCAN_MS } from "./murs-scan-hors-fil";
import { creerControleurEnveloppe } from "./controle-enveloppe";

type Mode = "reel" | "muet" | "plante";
let mode: Mode = "reel";
/** Modules réels des travailleurs, importés par chemin littéral (contrôle des frontières). */
const CHARGEURS: Record<string, () => Promise<unknown>> = {
  "murs-scan.worker.ts": () => import("./murs-scan.worker"),
  "enveloppe-planche.worker.ts": () => import("./enveloppe-planche.worker"),
};
const instances: FauxWorker[] = [];

class FauxWorker extends EventTarget {
  onmessage: ((e: MessageEvent) => void) | null = null;
  onerror: ((e: Event) => void) | null = null;
  termine = false;
  messages = 0;
  private readonly portee: { onmessage: ((e: { data: unknown }) => unknown) | null; postMessage: (m: unknown) => void };
  readonly pret: Promise<void>;
  private readonly mode = mode;

  constructor(url: URL | string) {
    super();
    instances.push(this);
    this.portee = { onmessage: null, postMessage: (m) => this.rendre(m) };
    this.pret = this.mode === "reel" ? this.charger(String(url)) : Promise.resolve();
  }

  private async charger(url: string): Promise<void> {
    const g = globalThis as { self?: unknown };
    const avant = g.self;
    g.self = this.portee;
    const nom = url.slice(url.lastIndexOf("/") + 1);
    const charger = CHARGEURS[nom];
    if (!charger) throw new Error(`travailleur inconnu : ${nom}`);
    // Module réévalué pour chaque instance : sa portée `self` est celle de ce faux Worker.
    vi.resetModules();
    try { await charger(); } finally { g.self = avant; }
  }

  private rendre(m: unknown): void {
    // Réponse asynchrone, copiée, comme un vrai message entre fils.
    const data = structuredClone(m);
    setTimeout(() => {
      if (this.termine) return;
      const e = new MessageEvent("message", { data });
      this.onmessage?.(e);
      this.dispatchEvent(e);
    }, 0);
  }

  postMessage(m: unknown): void {
    this.messages += 1;
    const data = structuredClone(m);
    void this.pret.then(() => {
      if (this.termine || this.mode === "muet") return;
      if (this.mode === "plante") {
        setTimeout(() => { if (this.termine) return; const e = new ErreurEvenement("error", "travailleur tombé"); this.onerror?.(e); this.dispatchEvent(e); }, 0);
        return;
      }
      // Le module du travailleur lit `self` aussi pendant le calcul : la portée de cette instance est remise en place.
      (globalThis as { self?: unknown }).self = this.portee;
      void this.portee.onmessage?.({ data });
    });
  }

  terminate(): void { this.termine = true; }
}

/** `ErrorEvent` du navigateur (absent de Node) : un événement d'erreur avec son message. */
class ErreurEvenement extends Event {
  constructor(type: string, readonly message: string) { super(type); }
}

/** Image blanche avec un mur poché de 0,30 m (15 px à 2 cm par pixel). */
function imageMur(): ImageGrise {
  const L = 200, H = 120;
  const gris = new Uint8Array(L * H).fill(250);
  for (let y = 40; y < 55; y++) for (let x = 20; x < 180; x++) gris[y * L + x] = 20;
  return { largeur: L, hauteur: H, gris };
}
const E = 0.02;
const R = { epaisseurMin: 0.08, epaisseurMax: 0.5, longueurMin: 0.5 };
/** Laisse charger les modules des travailleurs (import réel), puis avance l'horloge simulée. */
const attendre = async (ms = 0) => {
  for (let i = 0; i < 3; i++) { await Promise.all(instances.map((w) => w.pret)); await vi.advanceTimersByTimeAsync(0); }
  await vi.advanceTimersByTimeAsync(ms);
  for (let i = 0; i < 3; i++) { await Promise.all(instances.map((w) => w.pret)); await vi.advanceTimersByTimeAsync(0); }
};

beforeEach(() => { mode = "reel"; instances.length = 0; });
beforeEach(() => { vi.stubGlobal("ErrorEvent", ErreurEvenement); });
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); delete (globalThis as { self?: unknown }).self; });

describe("B3-b — murs depuis un plan scanné, hors du fil principal", () => {
  it("sans Worker : calcul direct, même résultat que la détection du modèle", async () => {
    const issue = await calculerMursScan(imageMur(), E, R).issue;
    expect(issue).toMatchObject({ genre: "fini", resultat: detecterMursScan(imageMur(), E, R) });
  });

  it("avec Worker : le travailleur rend le résultat de la détection, puis il est arrêté", async () => {
    vi.stubGlobal("Worker", FauxWorker);
    const issue = await calculerMursScan(imageMur(), E, R).issue;
    expect(issue).toMatchObject({ genre: "fini", resultat: detecterMursScan(imageMur(), E, R), ms: expect.any(Number) });
    expect(instances).toHaveLength(1);
    expect(instances[0]!.termine).toBe(true);
  });

  it("l'image reste lisible après l'envoi (copiée, jamais transférée)", async () => {
    vi.stubGlobal("Worker", FauxWorker);
    const img = imageMur();
    await calculerMursScan(img, E, R).issue;
    expect(img.gris.length).toBe(200 * 120);
  });

  it(`travailleur muet : « trop long » à ${DELAI_SCAN_MS} ms, pas avant ; travailleur arrêté`, async () => {
    vi.useFakeTimers();
    vi.stubGlobal("Worker", FauxWorker);
    mode = "muet";
    let issue: unknown = "attente";
    void calculerMursScan(imageMur(), E, R).issue.then((x) => { issue = x; });
    await attendre(DELAI_SCAN_MS - 1);
    expect(issue).toBe("attente");
    await attendre(1);
    expect(issue).toEqual({ genre: "trop-long" });
    expect(instances[0]!.termine).toBe(true);
  });

  it("annulé : issue nulle, travailleur arrêté, une réponse tardive est ignorée", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("Worker", FauxWorker);
    mode = "muet";
    const calcul = calculerMursScan(imageMur(), E, R);
    await attendre();
    calcul.annuler();
    expect(await calcul.issue).toBeNull();
    expect(instances[0]!.termine).toBe(true);
    await attendre(DELAI_SCAN_MS * 2);
    expect(await calcul.issue).toBeNull();
  });

  it("B3-b : travailleur impossible à construire : issue « erreur » rendue, jamais d'exception ni de calcul direct", async () => {
    class WorkerRefuse { constructor() { throw new Error("construction du Worker refusée"); } }
    vi.stubGlobal("Worker", WorkerRefuse);
    const calcul = calculerMursScan(imageMur(), E, R);
    expect(await calcul.issue).toEqual({ genre: "erreur", message: expect.any(String) });
  });

  it("travailleur qui tombe : issue « erreur », travailleur arrêté", async () => {
    vi.stubGlobal("Worker", FauxWorker);
    mode = "plante";
    const issue = await calculerMursScan(imageMur(), E, R).issue;
    expect(issue).toMatchObject({ genre: "erreur", message: expect.any(String) });
    expect(instances[0]!.termine).toBe(true);
  });
});

/** Modèle avec un rectangle (contrôle « non évaluée » faute d'enveloppe désignée). */
const modele = (n: number): Modele => ajouterRectangle(modeleVide(), { x: n, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }, { x: 0, y: 1, z: 0 }).modele;
const URL_ENVELOPPE = new URL("./enveloppe-planche.worker.ts", import.meta.url);

describe("B3-b — contrôle de l'enveloppe, hors du fil principal", () => {
  function controleur() {
    const rendus: [ResultatControleEnveloppe | null, string | null][] = [];
    const c = creerControleurEnveloppe((r, e) => rendus.push([r, e]), (() => new FauxWorker(URL_ENVELOPPE)) as never);
    return { c, rendus };
  }

  it("un seul travailleur, créé à la première demande ; résultat du contrôle du modèle rendu", async () => {
    vi.useFakeTimers();
    const { c, rendus } = controleur();
    expect(instances).toHaveLength(0);
    c.demander(modele(0));
    await attendre(10);
    expect(rendus).toEqual([[controlerEnveloppe(modele(0)), null]]);
    c.demander(modele(1));
    await attendre(10);
    expect(rendus).toHaveLength(2);
    expect(instances).toHaveLength(1);
    c.arreter();
  });

  it("demandes rapprochées : seul le dernier résultat est rendu", async () => {
    vi.useFakeTimers();
    const { c, rendus } = controleur();
    c.demander(modele(0));
    c.demander(modele(1));
    c.demander(modele(2));
    await attendre(10);
    expect(rendus).toEqual([[controlerEnveloppe(modele(2)), null]]);
    c.arreter();
  });

  it("erreur du contrôle : rendue avec son message, le travailleur continue de servir", async () => {
    vi.useFakeTimers();
    const { c, rendus } = controleur();
    let message = "";
    try { controlerEnveloppe(null as unknown as Modele); } catch (e) { message = (e as Error).message; }
    expect(message).not.toBe("");
    c.demander(null as unknown as Modele);
    await attendre(10);
    expect(rendus).toEqual([[null, message]]);
    c.demander(modele(0));
    await attendre(10);
    expect(rendus[1]).toEqual([controlerEnveloppe(modele(0)), null]);
    expect(instances).toHaveLength(1);
    c.arreter();
  });

  it("arrêt : travailleur arrêté, rien n'est rendu ensuite ; une demande suivante en crée un nouveau", async () => {
    vi.useFakeTimers();
    const { c, rendus } = controleur();
    c.demander(modele(0));
    c.arreter();
    await attendre(10);
    expect(rendus).toEqual([]);
    expect(instances[0]!.termine).toBe(true);
    c.demander(modele(1));
    await attendre(10);
    expect(instances).toHaveLength(2);
    expect(rendus).toEqual([[controlerEnveloppe(modele(1)), null]]);
    c.arreter();
  });

  it("B3-b : travailleur qui tombe : erreur rendue ; après trois chutes, « indisponible » sans recréer de travailleur", async () => {
    vi.useFakeTimers();
    mode = "plante";
    const { c, rendus } = controleur();
    for (let i = 1; i <= 3; i++) {
      c.demander(modele(i));
      await attendre(10);
      expect(rendus).toHaveLength(i);
      expect(rendus[i - 1]![0]).toBeNull();
      expect(rendus[i - 1]![1]).toEqual(expect.any(String));
      expect(instances).toHaveLength(i);
      expect(instances[i - 1]!.termine).toBe(true);
    }
    c.demander(modele(4));
    await attendre(10);
    expect(rendus).toHaveLength(4);
    expect(rendus[3]![0]).toBeNull();
    expect(rendus[3]![1]).toMatch(/indisponible/i);
    expect(instances).toHaveLength(3);
    c.arreter();
  });

  it("calcul long : aucun délai imposé, le résultat arrive quand il arrive", async () => {
    vi.useFakeTimers();
    mode = "muet";
    const { c, rendus } = controleur();
    c.demander(modele(0));
    await attendre(60 * 60_000);
    expect(rendus).toEqual([]);
    expect(instances[0]!.termine).toBe(false);
    c.arreter();
  });
});
