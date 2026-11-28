/**
 * Cas 4, lot C1, étape 1c, deuxième partie (D4-F23-046) : arase relevée par zone, raccord au niveau neuf plan, épaisseur
 * de reprise par zone ; sans relevé ou sans raccord, « non évaluée ».
 */
import { describe, expect, it } from "vitest";
import { lireModelePlanche } from "./delta.js";
import { lirePointsMesures, lireRaccord, mesurerZone, modifierRaccord, plageArase, poserZoneArase, retirerZoneArase } from "./altitude-variable.js";
import { modeleVide } from "./geometrie-libre.js";
import { ajouterNiveau, estNiveau, modifierNiveau } from "./niveaux.js";

const ok = <T extends { ok: boolean }>(r: T): Extract<T, { ok: true }> => {
  if (!r.ok) throw new Error(JSON.stringify(r));
  return r as Extract<T, { ok: true }>;
};
const rdc = () => ok(ajouterNiveau(modeleVide(), { nom: "RDC", altitude: 0, hauteur: 2.85 }));

describe("altitude variable (lot C1, étape 1c, D4-F23-046)", () => {
  it("zone A relevée de +0,02 à +0,11, niveau neuf à +0,14 : reprise de 0,03 à 0,12 (maquette)", () => {
    const n = rdc();
    const pts = lirePointsMesures("0;0;0,02\n4;0;0,11\n\n4;3;0,05");
    if ("erreur" in pts) throw new Error(pts.erreur);
    let m = ok(poserZoneArase(n.modele, n.id, { nom: "Zone A", source: "relevé du 12.11", points: pts.points })).modele;
    const niv = () => m.annotations!.niveaux![n.id]!;
    expect(plageArase(niv())).toEqual({ min: 0.02, max: 0.11 });
    expect(mesurerZone(niv().arase!.zones[0]!, null).reprise).toBeNull();
    m = ok(modifierRaccord(m, n.id, 0.14)).modele;
    const z = mesurerZone(niv().arase!.zones[0]!, niv().arase!.raccord ?? null);
    expect(z.altitude).toEqual({ min: 0.02, max: 0.11 });
    expect(z.reprise!.min).toBeCloseTo(0.03, 9);
    expect(z.reprise!.max).toBeCloseTo(0.12, 9);
    expect(niv().arase!.zones[0]!.source).toBe("relevé du 12.11");
    // L'arase suit le niveau modifié et passe la relecture du document.
    m = ok(modifierNiveau(m, n.id, { nom: "Rez", altitude: 0, hauteur: 3 })).modele;
    expect(niv().arase?.raccord).toBe(0.14);
    expect(estNiveau(n.id, niv())).toBe(true);
    expect(lireModelePlanche(JSON.parse(JSON.stringify(m)))!.annotations?.niveaux).toEqual(m.annotations?.niveaux);
  });

  it("sans point : plage non évaluée ; une arase plus haute que le raccord donne une reprise négative, telle quelle", () => {
    const n = rdc();
    let m = ok(poserZoneArase(n.modele, n.id, { nom: "Zone B", points: [] })).modele;
    expect(plageArase(m.annotations!.niveaux![n.id]!)).toBeNull();
    expect(mesurerZone(m.annotations!.niveaux![n.id]!.arase!.zones[0]!, 0.1)).toMatchObject({ altitude: null, reprise: null });
    m = ok(poserZoneArase(m, n.id, { nom: "Zone B", points: [{ x: 0, y: 0, z: 0.2 }] }, "z1")).modele;
    expect(mesurerZone(m.annotations!.niveaux![n.id]!.arase!.zones[0]!, 0.1).reprise!.min).toBeCloseTo(-0.1, 9);
  });

  it("refus nommés ; retirer la dernière zone sans raccord efface l'arase", () => {
    const n = rdc();
    expect(lirePointsMesures("1;2")).toEqual({ erreur: "points" });
    expect(lirePointsMesures("a;b;c")).toEqual({ erreur: "points" });
    expect(lireRaccord("")).toEqual({ raccord: null });
    expect(lireRaccord("+0,14")).toEqual({ raccord: 0.14 });
    expect(lireRaccord("x")).toEqual({ erreur: "raccord" });
    expect(poserZoneArase(n.modele, "n999", { nom: "A", points: [] })).toEqual({ ok: false, erreur: "absent" });
    expect(poserZoneArase(n.modele, n.id, { nom: " ", points: [] })).toEqual({ ok: false, erreur: "nom" });
    const m = ok(poserZoneArase(n.modele, n.id, { nom: "Zone A", points: [] })).modele;
    expect(poserZoneArase(m, n.id, { nom: "zone a", points: [] })).toEqual({ ok: false, erreur: "nom-pris" });
    expect(retirerZoneArase(m, n.id, "z9")).toEqual({ ok: false, erreur: "zone" });
    expect(ok(retirerZoneArase(m, n.id, "z1")).modele.annotations!.niveaux![n.id]!.arase).toBeUndefined();
    expect(estNiveau(n.id, { ...m.annotations!.niveaux![n.id]!, arase: { zones: [{ id: "z1", nom: "A", points: [{ x: 0, y: 0, z: Number.NaN }] }] } })).toBe(false);
  });
});
