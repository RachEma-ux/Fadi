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
});
