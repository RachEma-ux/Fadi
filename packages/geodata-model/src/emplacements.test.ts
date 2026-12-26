import { describe, expect, it } from "vitest";
import { lireSaisieEmplacementGeoData, validerEmplacementGeoData } from "./emplacements.js";

describe("emplacements GeoData", () => {
  it("valide un emplacement complet et ramène le nord dans [0, 360)", () => {
    const r = validerEmplacementGeoData({ lieu: "  Casablanca  ", latitude: 33.57, longitude: -7.59, altitude: 50, nord: -10 });
    expect(r).toEqual({ ok: true, emplacement: { lieu: "Casablanca", latitude: 33.57, longitude: -7.59, altitude: 50, altitudeSource: null, altitudeStatut: null, nord: 350 } });
  });
  it("une altitude absente reste absente (jamais zéro) ; un nord absent reste non précisé", () => {
    const r = validerEmplacementGeoData({ lieu: "A", latitude: 0, longitude: 0 });
    expect(r).toEqual({ ok: true, emplacement: { lieu: "A", latitude: 0, longitude: 0, altitude: null, altitudeSource: null, altitudeStatut: null, nord: null } });
  });
  it("un angle arrondi à un tour complet reste dans [0, 360) (contrainte de la base)", () => {
    const r = validerEmplacementGeoData({ lieu: "A", latitude: 0, longitude: 0, nord: -0.0000001 });
    expect(r.ok && r.emplacement.nord).toBe(0);
  });
  it("un nord saisi à zéro reste zéro, un nord vide n'est pas zéro", () => {
    const base = { lieu: "A", latitude: "0", longitude: "0", altitude: "" };
    const zero = lireSaisieEmplacementGeoData({ ...base, nord: "0" }), vide = lireSaisieEmplacementGeoData({ ...base, nord: " " });
    expect(zero.ok && zero.emplacement.nord).toBe(0);
    expect(vide.ok && vide.emplacement.nord).toBeNull();
    expect(lireSaisieEmplacementGeoData({ ...base, nord: "est" })).toEqual({ ok: false, champ: "nord" });
  });
  it("nomme le premier champ refusé", () => {
    expect(validerEmplacementGeoData({ lieu: "", latitude: 0, longitude: 0 })).toEqual({ ok: false, champ: "lieu" });
    expect(validerEmplacementGeoData({ lieu: "x".repeat(121), latitude: 0, longitude: 0 })).toEqual({ ok: false, champ: "lieu" });
    expect(validerEmplacementGeoData({ lieu: "A", latitude: 91, longitude: 0 })).toEqual({ ok: false, champ: "latitude" });
    expect(validerEmplacementGeoData({ lieu: "A", latitude: 0, longitude: "3" })).toEqual({ ok: false, champ: "longitude" });
    expect(validerEmplacementGeoData({ lieu: "A", latitude: 0, longitude: 0, altitude: Number.NaN })).toEqual({ ok: false, champ: "altitude" });
    expect(validerEmplacementGeoData({ lieu: "A", latitude: 0, longitude: 0, nord: "nord" })).toEqual({ ok: false, champ: "nord" });
  });
  it("lit une saisie à virgule décimale", () => {
    const r = lireSaisieEmplacementGeoData({ lieu: "Rabat", latitude: "34,02", longitude: "-6,83", altitude: "", nord: "" });
    expect(r).toEqual({ ok: true, emplacement: { lieu: "Rabat", latitude: 34.02, longitude: -6.83, altitude: null, altitudeSource: null, altitudeStatut: null, nord: null } });
    expect(lireSaisieEmplacementGeoData({ lieu: "Rabat", latitude: "34", longitude: "-6", altitude: "haut", nord: "" })).toEqual({ ok: false, champ: "altitude" });
  });
  it("garde la source et le statut de l'altitude, sans rien supposer (F9-012)", () => {
    const base = { lieu: "A", latitude: "0", longitude: "0", nord: "" };
    const lu = lireSaisieEmplacementGeoData({ ...base, altitude: "42,8", altitudeSource: " Plan de l'architecte ", altitudeStatut: "estimee" });
    expect(lu.ok && lu.emplacement).toMatchObject({ altitude: 42.8, altitudeSource: "Plan de l'architecte", altitudeStatut: "estimee" });
    const sans = lireSaisieEmplacementGeoData({ ...base, altitude: "42,8", altitudeSource: " ", altitudeStatut: "" });
    expect(sans.ok && sans.emplacement).toMatchObject({ altitudeSource: null, altitudeStatut: null });
    // Ni source ni statut sans altitude ; aucun autre statut, « vérifiée » compris.
    expect(lireSaisieEmplacementGeoData({ ...base, altitude: "", altitudeSource: "Plan", altitudeStatut: "" })).toEqual({ ok: false, champ: "altitudeSource" });
    expect(lireSaisieEmplacementGeoData({ ...base, altitude: "", altitudeSource: "", altitudeStatut: "estimee" })).toEqual({ ok: false, champ: "altitudeStatut" });
    expect(lireSaisieEmplacementGeoData({ ...base, altitude: "1", altitudeSource: "", altitudeStatut: "verifiee" })).toEqual({ ok: false, champ: "altitudeStatut" });
    expect(lireSaisieEmplacementGeoData({ ...base, altitude: "1", altitudeSource: "x".repeat(301), altitudeStatut: "" })).toEqual({ ok: false, champ: "altitudeSource" });
  });
});
