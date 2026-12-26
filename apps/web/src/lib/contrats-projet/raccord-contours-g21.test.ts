import { describe, expect, it, vi } from "vitest";
import { exemple } from "./exemple-k1.test-utils";
import { controlerContoursG21, type DemandeContoursG21, type ReponseContoursK1 } from "./raccord-fabrication-g21";

/** G21-b : la découpe relit le document, le compare au dessin, relit les contours au serveur, puis analyse sans réparer. */
const { contrat, attendu: portee } = exemple();
const source = contrat.site.sources[contrat.contexte[0]!]!;
const dessin = { longitude: 0, latitude: 33, nord: 0, zero: 0, systemeVertical: contrat.terrain!.systemeVertical };
const d = 0.0001; // ≈ 9,3 m en longitude, 11,1 m en latitude
const carre = (lon: number, lat: number, c: number): [number, number][] => [[lon, lat], [lon + c, lat], [lon + c, lat + c], [lon, lat + c], [lon, lat]];
const reponse = (o: Partial<ReponseContoursK1> = {}): ReponseContoursK1 => ({
  versionId: source.versionId, empreinteVersion: source.empreinteVersion, titre: "Parcelles d'essai", licence: "Essai", attribution: "© Producteur d'essai",
  emprise: [[-10 * d, 33 - 10 * d], [10 * d, 33 - 10 * d], [10 * d, 33 + 10 * d], [-10 * d, 33 + 10 * d]],
  polygones: [[carre(0, 33, 2 * d)], [carre(2 * d, 33, 2 * d)], [carre(6 * d, 33, 4 * d)]],
  nonDecoupes: 2, invalides: 0, ...o,
});
const relire = vi.fn(async () => ({ contrat, portee, recu: null, qualification: null }));
const demande: DemandeContoursG21 = { versionId: source.versionId, empreinteVersion: source.empreinteVersion, echelle: 1000, plateauMm: [600, 400], largeurMinMm: 0.2 };
const controler = (o: { r?: ReponseContoursK1 | (() => Promise<never>); dem?: Partial<DemandeContoursG21>; d?: typeof dessin | null; signal?: AbortSignal; refus?: (e: unknown) => boolean } = {}) =>
  controlerContoursG21(contrat, o.d === undefined ? dessin : o.d, { ...demande, ...o.dem }, relire,
    typeof o.r === "function" ? o.r : async () => o.r ?? reponse(), o.signal ?? new AbortController().signal, o.refus ?? (() => false), (e) => (e as { statut?: number }).statut === 413);

describe("controlerContoursG21", () => {
  it("contours conformes : taille, contacts (un trait commun) et attribution rendus", async () => {
    const r = await controler();
    expect(r.resultat).toMatchObject({ ok: true, mode: "laser", contours: { exterieurs: 3, interieurs: 0 } });
    expect(r.analyse?.contacts).toEqual({ traitsCommuns: 1, ponctuels: 0, chevauchements: 0 });
    expect(r.couche).toMatchObject({ attribution: "© Producteur d'essai", nonDecoupes: 2 });
  });

  it("autre site ou aucun emplacement : refus « site » avant toute lecture des contours", async () => {
    const r = vi.fn(async () => reponse());
    expect((await controlerContoursG21(contrat, { ...dessin, latitude: 34 }, demande, relire, r, new AbortController().signal, () => false, () => false)).resultat).toEqual({ ok: false, motif: "site" });
    expect((await controler({ d: null })).resultat).toEqual({ ok: false, motif: "site" });
    expect(r).not.toHaveBeenCalled();
  });

  it("version hors du contexte, réponse d'une autre version : refus", async () => {
    expect((await controler({ dem: { versionId: "autre" } })).resultat).toEqual({ ok: false, motif: "hors-contexte" });
    expect((await controler({ r: reponse({ versionId: "autre" }) })).resultat).toEqual({ ok: false, motif: "document" });
  });

  it("403 : droits ; 413 : volume ; annulation : annule", async () => {
    const leve = (statut: number) => async () => { throw Object.assign(new Error("refus"), { statut }); };
    expect((await controler({ r: leve(403), refus: () => true })).resultat).toEqual({ ok: false, motif: "droits" });
    expect((await controler({ r: leve(413) })).resultat).toEqual({ ok: false, motif: "volume" });
    const a = new AbortController();
    expect((await controler({ r: async () => { a.abort(); throw new Error("abandon"); }, signal: a.signal })).resultat).toEqual({ ok: false, motif: "annule" });
  });

  it("objets invalides ou anneaux ouverts : refus avec leur nombre, rien n'est réparé", async () => {
    expect((await controler({ r: reponse({ invalides: 2 }) })).resultat).toEqual({ ok: false, motif: "invalides", invalides: 2 });
    const ouvert = carre(0, 33, d).slice(0, -1);
    expect((await controler({ r: reponse({ polygones: [[carre(0, 33, d)], [ouvert]] }) })).resultat).toEqual({ ok: false, motif: "ouverts", ouverts: 1, total: 2 });
    expect((await controler({ r: reponse({ polygones: [] }) })).resultat).toEqual({ ok: false, motif: "vide" });
  });

  it("plateau dépassé, bande plus fine que la largeur minimale", async () => {
    expect((await controler({ dem: { plateauMm: [50, 50] } })).resultat).toEqual({ ok: false, motif: "plateau" });
    // Bande entre le 2ᵉ et le 3ᵉ carré : 2 × 0,0001° ≈ 18,6 m, soit 0,93 mm au 1:20 000.
    expect((await controler({ dem: { echelle: 20_000, largeurMinMm: 1 } })).resultat).toEqual({ ok: false, motif: "bande" });
    expect((await controler({ dem: { echelle: 20_000, largeurMinMm: 0.5 } })).resultat).toMatchObject({ ok: true });
  });
});
