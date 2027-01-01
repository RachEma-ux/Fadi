import { describe, expect, it, vi } from "vitest";
import { COMPOSITION_INITIALE, type ResolutionDiagrammeCE01 } from "@parcours/geodata-model";
import { Ordonnanceur } from "./ordonnanceur";
import { validerValeurStudio } from "../workers/validation-messages";
import { NATURE_DIAGRAMME_SITE, calculerDiagrammeSite, creerPiloteDiagrammeSite } from "./pilote-diagramme-ce04";

const zone = { id: "zone-fixture", revision: 1, geometrie: { type: "Polygon", coordinates: [[[-7.6, 33.5], [-7.59, 33.5], [-7.59, 33.51], [-7.6, 33.5]]] } };
const r: ResolutionDiagrammeCE01 = { genre: "pret", cleCalcul: "essai-stable", composition: COMPOSITION_INITIALE,
  provenance: { zone: { zoneId: zone.id, revision: zone.revision, crsSource: "OGC:CRS84" },
    composition: { carteId: "carte", revision: 1 }, methode: { id: "contour-site", version: "1" }, couches: [] } };
const later = async () => r;
const ordonnanceur = (exec = vi.fn(async (e: Parameters<Ordonnanceur["soumettre"]>[0]["charge"]) => calculerDiagrammeSite(e as Parameters<typeof calculerDiagrammeSite>[0]))) =>
  new Ordonnanceur({ executer: (e) => exec(e.charge), delaiMs: 3000 });

describe("pilote de calcul CE-04", () => {
  it("rend un résultat qu’un Worker peut renvoyer, tracé compris", () => {
    const calcul = calculerDiagrammeSite({ zone, attendue: r.provenance.zone })!;
    expect(structuredClone(calcul)).toEqual(calcul);
    expect(validerValeurStudio(NATURE_DIAGRAMME_SITE, calcul)).toBeNull();
  });

  it("réutilise l’ordonnanceur et le contour natif en conservant la provenance", async () => {
    const pilote = creerPiloteDiagrammeSite(ordonnanceur(), "carte-1");
    const resultat = await pilote.demander(r, zone, later);
    expect(resultat).toMatchObject({ genre: "pret", valeur: { definition: { zoneId: zone.id, revision: zone.revision } }, provenance: r.provenance });
  });

  it("rend des données seules, qui passent d'un fil à l'autre", () => {
    const d = calculerDiagrammeSite({ zone, attendue: { zoneId: zone.id, revision: 1, crsSource: "OGC:CRS84" } });
    expect(structuredClone(d)).toEqual(d);
    expect(d!.chemins).toHaveLength(1);
  });
  it("ne calcule pas une entrée refusée, périmée ou dont le moteur n'implémente pas la méthode", async () => {
    const exec = vi.fn(async () => null);
    const pilote = creerPiloteDiagrammeSite(ordonnanceur(exec), "carte-1");
    expect(await pilote.demander(r, { ...zone, revision: 2 }, later)).toEqual({ genre: "refus" });
    expect(await pilote.demander({ ...r, provenance: { ...r.provenance, methode: { id: "x", version: "1" } } }, zone, later)).toEqual({ genre: "refus" });
    expect(await pilote.demander(r, zone, async () => ({ genre: "indisponible", entree: "acces" }))).toEqual({ genre: "refus" });
    expect(exec).not.toHaveBeenCalled();
  });

  it("refuse un résultat tardif après retrait de droits, sans en transmettre la provenance", async () => {
    const pilote = creerPiloteDiagrammeSite(ordonnanceur(), "carte-1");
    const droit = vi.fn().mockResolvedValueOnce(r).mockResolvedValueOnce({ genre: "indisponible", entree: "acces" });
    expect(await pilote.demander(r, zone, droit)).toEqual({ genre: "refus" });
  });

  it("ne publie pas une demande remplacée et sépare l’annulation d’une erreur", async () => {
    const pilote = creerPiloteDiagrammeSite(ordonnanceur(), "carte-1");
    const a = pilote.demander(r, zone, later);
    const b = pilote.demander(r, zone, later);
    expect(await a).toEqual({ genre: "perime" });
    expect(await b).toMatchObject({ genre: "pret" });
    const ctrl = new AbortController();
    ctrl.abort();
    expect(await pilote.demander(r, zone, later, ctrl.signal)).toEqual({ genre: "annule" });
  });

  it("même empreinte : annuler l'ancienne demande laisse finir la nouvelle", async () => {
    let finir!: (v: unknown) => void;
    const exec = vi.fn(() => new Promise<never>((ok) => { finir = ok as (v: unknown) => void; }));
    const pilote = creerPiloteDiagrammeSite(ordonnanceur(exec as never), "carte-1");
    const ancien = new AbortController();
    const a = pilote.demander(r, zone, later, ancien.signal);
    await vi.waitFor(() => expect(exec).toHaveBeenCalledTimes(1));
    const b = pilote.demander(r, zone, later, new AbortController().signal);
    await later(); await later();
    ancien.abort();
    finir(calculerDiagrammeSite({ zone, attendue: r.provenance.zone }));
    expect(await a).toEqual({ genre: "perime" });
    expect(await b).toMatchObject({ genre: "pret" });
    expect(exec).toHaveBeenCalledTimes(1);
  });

  it("même empreinte : annuler la nouvelle demande arrête la tâche partagée sans attendre le calcul", async () => {
    const exec = vi.fn(() => new Promise<never>(() => {}));
    const pilote = creerPiloteDiagrammeSite(ordonnanceur(exec as never), "carte-1");
    const a = pilote.demander(r, zone, later, new AbortController().signal);
    await vi.waitFor(() => expect(exec).toHaveBeenCalledTimes(1));
    const recent = new AbortController();
    const b = pilote.demander(r, zone, later, recent.signal);
    await new Promise((ok) => setTimeout(ok, 0));
    recent.abort();
    expect(await b).toEqual({ genre: "annule" });
    expect(await a).toEqual({ genre: "perime" });
  });
});

describe("bornes du tracé de site", () => {
  const avec = (chemins: string[]) => validerValeurStudio(NATURE_DIAGRAMME_SITE, { ...calculerDiagrammeSite({ zone, attendue: r.provenance.zone })!, chemins });
  const triangles = (n: number) => ({ id: zone.id, revision: 1, geometrie: { type: "MultiPolygon", coordinates: Array.from({ length: n }, (_, i) => {
    const x = (i % 20) * 0.001, y = Math.floor(i / 20) * 0.001;
    return [[[x, y], [x + 0.0005, y], [x + 0.0005, y + 0.0005], [x, y]]];
  }) } });

  it("256 triangles donnent 256 chemins admis, un de plus est refusé en entier, jamais tronqué", () => {
    for (const [n, admis] of [[256, true], [257, false]] as const) {
      const d = calculerDiagrammeSite({ zone: triangles(n), attendue: r.provenance.zone })!;
      expect(d.chemins).toHaveLength(n);
      expect(validerValeurStudio(NATURE_DIAGRAMME_SITE, d) === null).toBe(admis);
    }
  });

  it("2 000 000 de caractères au plus, tous les chemins comptés", () => {
    const chemin = (n: number) => `M${"0".repeat(n - 2)}Z`;
    expect(avec([chemin(1_000_000), chemin(1_000_000)])).toBeNull();
    expect(avec([chemin(1_000_000), chemin(1_000_001)])).toBe("tracé du diagramme invalide");
  });
});
