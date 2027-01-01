/** Heures légales d'un lien de consultation. Sans base : le lien, la trace et les droits sont simulés. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ajouterRectangle, figerDossierConsultation, modeleVide, v3, type Modele, type RubriqueConsultation } from "@parcours/sandbox-planche-model";

vi.mock("../db/client.js", () => ({ pool: { query: vi.fn() }, db: {} }));
const { pool } = await import("../db/client.js");
const { heuresDuLien } = await import("./heures-du-lien.js");

const LIEU = { longitude: 5.5, latitude: 10.5, altitude: 0, nord: 1, fuseau: "Europe/Zurich" }, CETTE_ANNEE = new Date().getFullYear();
const dessin = (rubriques: RubriqueConsultation[], position = true): Modele => {
  const m = ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(5, 0, 0), v3(0, 4, 0)).modele;
  const scenes = { s1: { id: "s1", nom: "Vue", position: v3(9, 9, 9), cible: v3(0, 0, 0), champDeVision: 35, projection: "perspective", soleil: { jour: 172, heure: 9.5, annee: 1999 } } };
  const avec = { ...m, annotations: { guides: {}, cotes: {}, textes: {}, plansDeCoupe: {}, materiaux: {}, balises: {}, scenes, reglages: { emplacement: LIEU } } } as unknown as Modele;
  return figerDossierConsultation(avec, { revision: "r", rubriques, ...(position ? { position: true as const, planche: "p", projets: ["sien"] } : {}) })!;
};
let modele: Modele, actif: boolean, ouverts: string[], traces: object[], lectures: number, n = 0;
/** Un lien neuf par essai : ce qui est gardé d'un lien ne sert pas à un autre. */
let jeton = "";
beforeEach(() => {
  [modele, actif, ouverts, traces, lectures, jeton] = [dessin(["ombres"]), true, ["sien"], [], 0, `lien-${n++}`];
  vi.mocked(pool.query).mockImplementation(((sql: string, valeurs: unknown[]) => {
    if (/SELECT nom, modele FROM sandbox_consultations/.test(sql)) { lectures++; return Promise.resolve({ rows: [{ nom: "N", modele }] }); }
    if (/FROM sandbox_consultations/.test(sql)) return Promise.resolve({ rows: actif ? [{ proprietaire_id: "u" }] : [] });
    if (/spatial_ref_sys/.test(sql)) return Promise.resolve({ rows: [] });
    if (/atelier_site/.test(sql)) return Promise.resolve({ rows: [{ id: "sien", voit: true, origine: null, crs: null, bornes: [], geographique: { longitude: 5.5, latitude: 10.5 } }] });
    if (/FROM sandbox_planches/.test(sql)) return Promise.resolve({ rows: [{}], rowCount: 1 });
    if (/DISTINCT projet_id/.test(sql)) return Promise.resolve({ rows: [] });
    if (/planches_projets_traces/.test(sql)) return Promise.resolve({ rows: traces });
    return Promise.resolve({ rows: (valeurs.flat() as string[]).filter((p) => ouverts.includes(p)).map((id) => ({ id })) });
  }) as never);
});

describe("heures légales d'un lien", () => {
  it("le dessin n'est lu qu'une fois, toutes années comprises ; les années éloignées ne sont pas calculées", async () => {
    for (const annee of [CETTE_ANNEE, CETTE_ANNEE + 1, CETTE_ANNEE, 1999]) expect(await heuresDuLien(jeton, annee)).toMatchObject({ format: "fuseau-solaire/1" });
    for (const annee of [1998, CETTE_ANNEE + 21, 9999]) expect(await heuresDuLien(jeton, annee)).toBeNull();
    expect(lectures).toBe(1);
  });

  it("lien fermé, ou droit retiré : plus rien dès l'appel suivant, et tout revient avec le droit", async () => {
    expect(await heuresDuLien(jeton, CETTE_ANNEE)).not.toBeNull();
    ouverts = [];
    expect(await heuresDuLien(jeton, CETTE_ANNEE)).toBeNull();
    ouverts = ["sien"];
    expect(await heuresDuLien(jeton, CETTE_ANNEE)).not.toBeNull();
    actif = false;
    expect(await heuresDuLien(jeton, CETTE_ANNEE)).toBeNull();
  });

  it("un lieu retenu depuis fait relire le dessin", async () => {
    expect(await heuresDuLien(jeton, CETTE_ANNEE)).not.toBeNull();
    traces = [{ planche: "q", projet: "autre", lieu: { longitude: -20.12, latitude: 30.76 } }];
    expect(await heuresDuLien(jeton, CETTE_ANNEE)).not.toBeNull();
    expect(await heuresDuLien(jeton, CETTE_ANNEE)).not.toBeNull();
    expect(lectures).toBe(2);
    traces = [{ planche: "q", projet: "autre", lieu: { longitude: 5.5, latitude: 10.5 } }];
    expect(await heuresDuLien(jeton, CETTE_ANNEE)).toBeNull();
  });

  it("sans position, ou sans la rubrique : rien, et le dessin n'est pas relu", async () => {
    for (const m of [dessin(["ombres"], false), dessin(["surfaces"])]) {
      [modele, jeton, lectures] = [m, `lien-${n++}`, 0];
      for (let k = 0; k < 3; k += 1) expect(await heuresDuLien(jeton, CETTE_ANNEE)).toBeNull();
      expect(lectures).toBe(1);
    }
  });
});
