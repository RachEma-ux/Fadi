/** Contrôle commun à l'ouverture d'une copie partagée. Sans base : la trace et les droits sont simulés. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ajouterNiveau, ajouterRectangle, creerLocal, figerDossierConsultation, modeleVide, v3, type Modele } from "@parcours/sandbox-planche-model";

vi.mock("../db/client.js", () => ({ pool: { query: vi.fn() }, db: {} }));
const { pool } = await import("../db/client.js");
const { positionAccordee, refusDuDessin } = await import("./position-accordee.js");

const LIEU = { longitude: -20.12, latitude: 30.76 }, PROJETE = { e: 111111.25, n: 222222.75, systeme: "FICTIF" };
const site = (longitude: number, latitude: number) => ({ id: "sien", voit: true, origine: null, crs: null, bornes: [], geographique: { longitude, latitude } });
let traces: { planche: string; projet: string; lieu: object }[] = [], ouverts: string[] = [], sites: object[] = [];
beforeEach(() => {
  traces = [];
  ouverts = ["sien"];
  sites = [site(5.5, 10.5), site(-20.12, 30.76)];
  vi.mocked(pool.query).mockImplementation(((sql: string, valeurs: unknown[]) => {
    if (/spatial_ref_sys/.test(sql)) return Promise.resolve({ rows: [] });
    if (/atelier_site/.test(sql)) return Promise.resolve({ rows: sites });
    if (/FROM sandbox_planches/.test(sql)) return Promise.resolve({ rows: [{}], rowCount: 1 });
    if (/DISTINCT projet_id/.test(sql)) return Promise.resolve({ rows: [] });
    if (/planches_projets_traces/.test(sql)) return Promise.resolve({ rows: traces });
    return Promise.resolve({ rows: (valeurs.flat() as string[]).filter((p) => ouverts.includes(p)).map((id) => ({ id })) });
  }) as never);
});
const dessin = (reglages: object, plus: object = {}): Modele => {
  const m = ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(5, 0, 0), v3(0, 4, 0)).modele;
  return { ...m, ...plus, annotations: { ...m.annotations, reglages } } as Modele;
};
const ailleurs = { emplacement: { latitude: 10.5, longitude: 5.5, nord: 0 } };
const texte = (t: string) => ({ racine: { ...modeleVide().racine, occurrences: { o: { id: "o", definition: "d", transformation: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], nom: t } } }, definitions: { d: { id: "d", nom: "D", genre: "groupe", contenu: modeleVide().racine } } });
const accordee = (d: Modele) => positionAccordee("u", { planche: "p", nom: "N", projets: ["sien"], dessin: d });

describe("contrôle commun d'une copie partagée", () => {
  it("projets ouverts : accordée", async () => {
    expect(await accordee(dessin(ailleurs))).toBe(true);
    traces = [{ planche: "q", projet: "sien", lieu: LIEU }];
    expect(await accordee(dessin(ailleurs))).toBe(true);
  });

  it("plus aucun projet ouvert n'a son site à cet endroit : refusée", async () => {
    sites = [site(-20.12, 30.76)];
    expect(await accordee(dessin(ailleurs))).toBe(false);
    sites = [];
    expect(await accordee(dessin(ailleurs))).toBe(false);
  });

  it("même Planche ou même lieu qu'un projet fermé : refusée", async () => {
    traces = [{ planche: "p", projet: "autre", lieu: {} }];
    expect(await accordee(dessin(ailleurs))).toBe(false);
    traces = [{ planche: "q", projet: "autre", lieu: LIEU }];
    expect(await accordee(dessin({ emplacement: { ...LIEU, nord: 0 } }))).toBe(false);
  });

  it("ce qui ne se rapproche pas avec certitude est refusé, avec son motif", async () => {
    expect(await refusDuDessin("u", "N", dessin({ ...ailleurs, pointDeBase: { e: 0, n: 0, systeme: "local", rotation: 0 } }))).toEqual({ motif: "repere" });
    expect(await refusDuDessin("u", "N", dessin({ pointDeBase: { ...PROJETE, rotation: 0 } }))).toEqual({ motif: "repere" });
    expect(await refusDuDessin("u", "N", dessin(ailleurs, texte("Site 10.5 / 5.5")))).toMatchObject({ motif: "texte", objets: [{ genre: "objet" }] });
    expect(await refusDuDessin("u", "N", dessin(ailleurs, texte("E 111111.25 N 222222.75")))).toMatchObject({ motif: "texte" });
    expect(await refusDuDessin("u", "10,5 et 5,5", dessin(ailleurs))).toMatchObject({ motif: "texte", objets: [{ genre: "planche" }] });
    expect(await refusDuDessin("u", "N", dessin(ailleurs, texte("Mur de 30.76 m")))).toBeNull();
  }, 30_000);

  it("visite et position ensemble : acceptées à la création ; une visite impossible garde son propre refus", async () => {
    const visitable = (local: string): Modele => {
      const n = ajouterNiveau(dessin(ailleurs), { nom: "REZ", altitude: 0, hauteur: 3 });
      if (!n.ok) throw Error(n.erreur);
      const l = creerLocal(n.modele, Object.keys(n.modele.racine.faces)[0]!, { numero: "1", nom: local, hauteur: 3 });
      if (!l.ok) throw Error(l.erreur);
      return l.modele;
    };
    const avec = (m: Modele) => figerDossierConsultation(m, { revision: "r", rubriques: ["visite"], position: true, planche: "p" })!;
    expect(await refusDuDessin("u", "N", avec(visitable("SALLE")), true)).toBeNull();
    expect(await refusDuDessin("u", "N", avec(dessin(ailleurs)), true)).toBeNull();
    expect(await refusDuDessin("u", "N", avec(visitable("Site 10.5 / 5.5")), true)).toMatchObject({ motif: "texte" });
    expect(await refusDuDessin("u", "N", avec(dessin(ailleurs))), "à la lecture, une visite absente ne montre rien").toMatchObject({ motif: "texte" });
  }, 30_000);

  it("données jointes qui gardent un lieu fermé à l'auteur : refusées", async () => {
    const joint = (donnees: object) => dessin(ailleurs, { donnees: { x: donnees } });
    const cas = [joint({ e: 111100, n: 222200 }), joint({ points: [[-20.121, 30.761]] }), joint({ note: "30,76 et 20,12" })];
    for (const d of cas) expect(await refusDuDessin("u", "N", d)).toBeNull();
    traces = [{ planche: "q", projet: "autre", lieu: { ...LIEU, ...PROJETE } }];
    for (const d of cas) expect(await refusDuDessin("u", "N", d)).toEqual({ motif: "export" });
    expect(await refusDuDessin("u", "N", joint({ a: 30.76, b: 4 }))).toBeNull();
    expect(await accordee(dessin(ailleurs))).toBe(true);
  }, 30_000);
});
