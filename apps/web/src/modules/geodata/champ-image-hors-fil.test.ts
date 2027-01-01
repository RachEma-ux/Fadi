/**
 * Compute Engine, lot B8.1 (CE-08, extension au SIG) : caractérisation de l'image d'un champ GeoData et de son calcul hors
 * du fil principal. Les octets d'`imageGrille` sont figés à part (`champ-image-caracterisation.test.ts`). Le
 * Worker (vrai module, exécuté dans le processus d'essai par un faux Worker) et l'exécution directe rendent les mêmes
 * octets ; une demande remplacée n'est jamais rendue ; la même clé ne recalcule pas ; une panne est dite, sans image.
 * Grilles synthétiques d'essai : aucune donnée de projet.
 */
import { createHash } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { grilleDuPas, grilleTypeeDuPas, imageGrille } from "./champs-ops";
import { cleImageChamp, creerCalculImageChamp, MESSAGE_IMAGE_INDISPONIBLE } from "./champ-image-hors-fil";
import { motifDemandeChampImage, motifReponseChampImage } from "./champ-image-traitements";
import type { GrilleServie, PasServi } from "./client";

/** Mêmes grilles que `champ-image-caracterisation.test.ts`. */
const grille = (width: number, height: number, values: (number | null)[] | null, mask?: boolean[]): GrilleServie =>
  ({ x0: -7, y0: 33, dx: 0.5, dy: 0.5, width, height, values, ...(mask ? { mask } : {}) }) as GrilleServie;
const PAS_SCALAIRE: PasServi = { instant: "2026-01-01T00:00:00Z", grille: grille(4, 3, [0, 1, 2, 3, null, 5, Number.NaN, 7, 8, 9, 10, 11], [true, true, true, true, true, true, true, false, true, true, true, true]) };
const PAS_VECTORIEL: PasServi = { instant: "2026-01-01T01:00:00Z", u: grille(3, 2, [3, 0, null, 1, 2, 5]), v: grille(3, 2, [4, 1, 2, 1, null, 12]) };
const BORNES = { min: 0, max: 13 };
const empreinte = (o: { rgba: Uint8ClampedArray } | null) => (o ? createHash("sha256").update(o.rgba).digest("hex") : null);
const couche = { id: "champ-essai", revision: "r1", crs: "EPSG:4326", unite: "m/s" };


type Mode = "reel" | "plante";
const CHARGEURS: Record<string, () => Promise<unknown>> = { "champ-image.worker.ts": () => import("./champ-image.worker") };

class FauxWorker extends EventTarget {
  onmessage: ((e: MessageEvent) => void) | null = null;
  onerror: ((e: Event) => void) | null = null;
  termine = false;
  private readonly portee: { onmessage: ((e: { data: unknown }) => unknown) | null; postMessage: (m: unknown, t?: Transferable[]) => void };
  private readonly pret: Promise<void>;
  constructor(private readonly mode: Mode) {
    super();
    this.portee = { onmessage: null, postMessage: (m, t) => this.rendre(m, t) };
    this.pret = mode === "reel" ? this.charger() : Promise.resolve();
  }
  private async charger(): Promise<void> {
    const g = globalThis as { self?: unknown };
    const avant = g.self;
    g.self = this.portee;
    vi.resetModules();
    try { await CHARGEURS["champ-image.worker.ts"]!(); } finally { g.self = avant; }
  }
  private rendre(m: unknown, transfert?: Transferable[]): void {
    const data = structuredClone(m, transfert ? { transfer: transfert } : undefined);
    setTimeout(() => { if (!this.termine) { const e = new MessageEvent("message", { data }); this.onmessage?.(e); this.dispatchEvent(e); } }, 0);
  }
  postMessage(m: unknown): void {
    const data = structuredClone(m);
    void this.pret.then(() => {
      if (this.termine) return;
      if (this.mode === "plante") {
        setTimeout(() => { if (!this.termine) { const e = new Event("error"); this.onerror?.(e); this.dispatchEvent(e); } }, 0);
        return;
      }
      (globalThis as { self?: unknown }).self = this.portee;
      void this.portee.onmessage?.({ data });
    });
  }
  terminate(): void { this.termine = true; }
}

const avecFaux = (mode: Mode) => {
  const crees: FauxWorker[] = [];
  const calcul = creerCalculImageChamp({ creer: () => { const w = new FauxWorker(mode); crees.push(w); return w as unknown as Worker; }, workerDisponible: () => true });
  return { calcul, crees };
};

describe("B8.1 — image d'un champ hors du fil principal", () => {
  it("sans Worker, l'exécution directe rend les octets d'imageGrille", async () => {
    const calcul = creerCalculImageChamp({ workerDisponible: () => false });
    for (const [i, p] of [PAS_SCALAIRE, PAS_VECTORIEL].entries()) {
      const r = await calcul.demander(cleImageChamp(couche, i, BORNES), { grille: grilleTypeeDuPas(p), bornes: BORNES });
      expect(r.genre).toBe("image");
      expect(empreinte(r.genre === "image" ? r.image : null)).toBe(empreinte(imageGrille(grilleDuPas(p), BORNES)));
    }
  });

  it("par le Worker (vrai module), mêmes octets, tampon transféré ; la même clé ne recalcule pas", async () => {
    const { calcul, crees } = avecFaux("reel");
    const cle = cleImageChamp(couche, 0, BORNES);
    const r = await calcul.demander(cle, { grille: grilleTypeeDuPas(PAS_SCALAIRE), bornes: BORNES });
    expect(r.genre === "image" ? empreinte(r.image) : r).toBe(empreinte(imageGrille(grilleDuPas(PAS_SCALAIRE), BORNES)));
    const encore = await calcul.demander(cleImageChamp(couche, 0, BORNES), { grille: grilleTypeeDuPas(PAS_SCALAIRE), bornes: BORNES });
    expect(encore.genre).toBe("image");
    expect(calcul.diagnostic).toEqual({ creations: 1, calculs: 1 });
    expect(crees).toHaveLength(1);
    calcul.arreter();
  });

  it.each([false, true])("GWS-520 : la rampe RVB compte pour le cache et les pixels (Worker : %s)", async (parWorker) => {
    const calcul = parWorker ? avecFaux("reel").calcul : creerCalculImageChamp({ workerDisponible: () => false });
    const rampe = [[255, 255, 255], [17, 34, 51]] as const;
    const demande = { grille: grilleTypeeDuPas(PAS_SCALAIRE), bornes: BORNES };
    const source = grilleDuPas(PAS_SCALAIRE);
    const native = await calcul.demander(cleImageChamp(couche, 0, BORNES), demande);
    const coloree = await calcul.demander(cleImageChamp(couche, 0, BORNES, rampe), { ...demande, rampe });
    const relue = await calcul.demander(cleImageChamp(couche, 0, BORNES, rampe), { ...demande, rampe });
    const pixels = empreinte(imageGrille(source, BORNES, rampe));
    expect(native.genre === "image" ? empreinte(native.image) : native).toBe(empreinte(imageGrille(source, BORNES)));
    expect(coloree.genre === "image" ? empreinte(coloree.image) : coloree).toBe(pixels);
    expect(pixels).not.toBe(empreinte(imageGrille(source, BORNES)));
    expect(relue.genre === "image" ? empreinte(relue.image) : relue).toBe(pixels);
    expect(calcul.diagnostic.calculs).toBe(2);
    calcul.arreter();
  });

  it("version du calcul : même version, image relue ; version changée, recalcul", async () => {
    const calcul = creerCalculImageChamp({ workerDisponible: () => false });
    const cle = cleImageChamp(couche, 0, BORNES);
    const demande = { grille: grilleTypeeDuPas(PAS_SCALAIRE), bornes: BORNES };
    await calcul.demander(cle, demande);
    await calcul.demander({ ...cle }, demande);
    expect(calcul.diagnostic.calculs).toBe(1);
    await calcul.demander({ ...cle, versionAlgorithme: `${cle.versionAlgorithme}-suivante` }, demande);
    expect(calcul.diagnostic.calculs).toBe(2);
  });

  it("B8.1-c : avec un Worker, une copie typée est transférée ; la grille de la couche reste lisible", async () => {
    const { calcul } = avecFaux("reel");
    const { estTransfere } = await import("../../lib/calcul/transferts");
    const g = grilleTypeeDuPas(PAS_SCALAIRE);
    const r = await calcul.demander(cleImageChamp(couche, 0, BORNES), { grille: g, bornes: BORNES });
    expect(r.genre === "image" ? empreinte(r.image) : r).toBe(empreinte(imageGrille(grilleDuPas(PAS_SCALAIRE), BORNES)));
    expect(estTransfere(g.values!.buffer as ArrayBuffer)).toBe(false);
    expect(estTransfere(g.mask!.buffer as ArrayBuffer)).toBe(false);
    expect(g.values![0]).toBe(0);
    calcul.arreter();
  });

  it("une demande plus récente écarte la précédente sans arrêter le Worker", async () => {
    const { calcul, crees } = avecFaux("reel");
    const premiere = calcul.demander(cleImageChamp(couche, 0, BORNES), { grille: grilleTypeeDuPas(PAS_SCALAIRE), bornes: BORNES });
    const seconde = calcul.demander(cleImageChamp(couche, 1, BORNES), { grille: grilleTypeeDuPas(PAS_VECTORIEL), bornes: BORNES });
    expect(await premiere).toEqual({ genre: "ecartee" });
    const r = await seconde;
    expect(r.genre === "image" ? empreinte(r.image) : r).toBe(empreinte(imageGrille(grilleDuPas(PAS_VECTORIEL), BORNES)));
    expect(crees.filter((w) => w.termine)).toHaveLength(0);
    calcul.arreter();
  });

  it("panne du Worker : erreur dite, aucune image ; indisponible après trois pannes, sans nouveau Worker", async () => {
    const { calcul, crees } = avecFaux("plante");
    for (let k = 0; k < 4; k++) {
      expect(await calcul.demander(cleImageChamp(couche, k, BORNES), { grille: grilleTypeeDuPas(PAS_SCALAIRE), bornes: BORNES })).toEqual({ genre: "erreur", message: MESSAGE_IMAGE_INDISPONIBLE });
    }
    expect(crees).toHaveLength(3);
  });

  it("entrées et réponses validées : grille hors de ses dimensions refusée, image incohérente refusée", () => {
    expect(motifDemandeChampImage({ grille: grilleTypeeDuPas(PAS_SCALAIRE), bornes: BORNES })).toBeNull();
    expect(motifDemandeChampImage({ grille: grilleTypeeDuPas(PAS_SCALAIRE), bornes: BORNES, rampe: [[0, 128, 256], [0, 0, 0]] })).toBe("rampe invalide");
    expect(motifDemandeChampImage({ grille: { width: 4, height: 3, values: new Float64Array(2), mask: null }, bornes: BORNES })).toBe("valeurs hors de la grille");
    expect(motifDemandeChampImage({ grille: { width: 4, height: 3, values: [1, 2], mask: null }, bornes: BORNES })).toBe("valeurs hors de la grille");
    expect(motifDemandeChampImage({ grille: { width: 4, height: 3, values: null, mask: new Uint8Array(3) }, bornes: BORNES })).toBe("masque hors de la grille");
    expect(motifDemandeChampImage({ pas: PAS_SCALAIRE, bornes: { min: 2, max: 1 } })).toBe("bornes invalides");
    expect(motifReponseChampImage({ image: null, ms: 0 })).toBeNull();
    expect(motifReponseChampImage({ image: { largeur: 2, hauteur: 2, rgba: new Uint8ClampedArray(12) }, ms: 1 })).toBe("image hors de ses dimensions");
  });
});
