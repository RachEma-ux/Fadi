import { describe, expect, it } from "vitest";
import { acceptParcel, type NativeParcelDomain, type ParcelSnapshot } from "./parcel-transmission.js";

const parcelle = (points: [number, number][], recul: number): ParcelSnapshot => ({
  name: "Parcelle fictive", crs: "EPSG:26191", parcelNumber: "1", source: "s01",
  points: points.map(([x, y], i) => ({ id: `B${i + 1}`, x: 1000 + x, y: 2000 + y })),
  design: { setback: { mode: "uniform", value: recul, rule: "Hypothèse de travail" } },
}) as unknown as ParcelSnapshot;
const RECTANGLE: [number, number][] = [[0, 0], [30, 0], [30, 8], [0, 8]];
const accepter = (snapshot: ParcelSnapshot, currentParcel: NativeParcelDomain | null = null) =>
  acceptParcel({ snapshot, currentParcel, currentFootprint: null, buildingDrawn: false, now: "2026-12-25T00:00:00.000Z" });

describe("acceptParcel : recul uniforme", () => {
  it("un recul possible donne son enveloppe et sa surface", () => {
    const { transmission, writes } = accepter(parcelle(RECTANGLE, 3));
    expect(transmission.status).toBe("linked");
    expect(writes.nativeParcel!.setback!.envelope).toHaveLength(4);
    expect(writes.nativeParcel!.setback!.area).toBeCloseTo(24 * 2);
  });

  it("un recul trop grand est refusé avec sa raison, sans surface constructible inventée", () => {
    const { transmission, writes } = accepter(parcelle(RECTANGLE, 5));
    expect(transmission).toMatchObject({ status: "setback-pending", reason: "Le recul saisi ne laisse aucune surface dans la parcelle ; enveloppe non évaluée. Corrigez le recul de la parcelle." });
    expect(writes.nativeParcel!.setback).toEqual({ mode: "uniform", distance: 5, uniformValue: 5, rule: "Hypothèse de travail" });
  });

  it("l'enveloppe d'un recul antérieur ne reste pas à côté de la nouvelle distance", () => {
    const avant = accepter(parcelle(RECTANGLE, 3)).writes.nativeParcel!;
    const apres = accepter(parcelle(RECTANGLE, 5), avant).writes.nativeParcel!;
    expect(apres.setback).toMatchObject({ distance: 5 });
    expect(apres.setback).not.toHaveProperty("envelope");
    expect(apres.setback).not.toHaveProperty("area");
  });

  it.each([["vidé", { mode: "uniform", value: null }], ["« aucun »", { mode: "none" }], ["par côté", { mode: "per-edge", perEdge: [] }]])("recul %s : l'enveloppe calculée avant est retirée, contour changé ou non", (_nom, setback) => {
    const avant = accepter(parcelle(RECTANGLE, 3)).writes.nativeParcel!;
    for (const points of [RECTANGLE, [[0, 0], [25, 0], [25, 8], [0, 8]] as [number, number][]]) {
      const snapshot = { ...parcelle(points, 3), design: { setback } } as unknown as ParcelSnapshot;
      const apres = accepter(snapshot, avant).writes.nativeParcel!;
      expect(apres.setback).not.toHaveProperty("envelope");
      expect(apres.setback).not.toHaveProperty("area");
    }
  });

  it("rien n'est dit du recul : l'enveloppe reste si le contour est le même, elle est retirée s'il a changé", () => {
    const avant = accepter(parcelle(RECTANGLE, 3)).writes.nativeParcel!;
    const sansRecul = (points: [number, number][]) => ({ ...parcelle(points, 3), design: {} }) as unknown as ParcelSnapshot;
    expect(accepter(sansRecul(RECTANGLE), avant).writes.nativeParcel!.setback!.envelope).toEqual(avant.setback!.envelope);
    expect(accepter(sansRecul([[0, 0], [25, 0], [25, 8], [0, 8]]), avant).writes.nativeParcel!.setback).not.toHaveProperty("envelope");
  });

  it("un angle rentrant : l'enveloppe est non évaluée, et c'est dit", () => {
    const { transmission, writes } = accepter(parcelle([[0, 0], [20, 0], [20, 10], [10, 10], [10, 20], [0, 20]], 2));
    expect(transmission).toMatchObject({ status: "setback-pending", reason: "La parcelle a un angle rentrant : enveloppe de recul non évaluée." });
    expect(writes.nativeParcel!.setback).not.toHaveProperty("envelope");
  });
});
