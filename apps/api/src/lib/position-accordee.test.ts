/** Contrôle commun à l'ouverture d'une copie partagée. Sans base : la trace et les droits sont simulés. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ajouterRectangle, modeleVide, v3, type Modele } from "@parcours/sandbox-planche-model";

vi.mock("../db/client.js", () => ({ pool: { query: vi.fn() }, db: {} }));
const { pool } = await import("../db/client.js");
const { ditUnLieuRetenu, positionAccordee } = await import("./position-accordee.js");

const LIEU = { longitude: -20.12, latitude: 30.76 }, PROJETE = { e: 111111.25, n: 222222.75, systeme: "FICTIF" };
let traces: { planche: string; projet: string; lieu: object }[] = [], ouverts: string[] = [];
beforeEach(() => {
  traces = [];
  ouverts = ["sien"];
  vi.mocked(pool.query).mockImplementation(((sql: string, valeurs: unknown[]) => {
    if (/spatial_ref_sys/.test(sql)) return Promise.resolve({ rows: [] });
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
const accordee = (d: Modele) => positionAccordee("u", { planche: "p", projets: ["sien"], dessin: d });

describe("contrôle commun d'une copie partagée", () => {
  it("projets ouverts, aucun lieu retenu : accordée, textes et système libres", async () => {
    expect(await accordee(dessin(ailleurs))).toBe(true);
    traces = [{ planche: "q", projet: "sien", lieu: LIEU }];
    expect(await accordee(dessin({ pointDeBase: { ...PROJETE, rotation: 0 } }, texte("E 111111.25 N 222222.75")))).toBe(true);
  });

  it("même Planche ou même lieu qu'un projet fermé : refusée", async () => {
    traces = [{ planche: "p", projet: "autre", lieu: {} }];
    expect(await accordee(dessin(ailleurs))).toBe(false);
    traces = [{ planche: "q", projet: "autre", lieu: LIEU }];
    expect(await accordee(dessin({ emplacement: { ...LIEU, nord: 0 } }))).toBe(false);
  });

  it("un lieu retenu écarte un dessin qui le répète autrement que par son emplacement", async () => {
    traces = [{ planche: "q", projet: "autre", lieu: { ...LIEU, ...PROJETE } }];
    const joint = (donnees: object) => ({ donnees: { x: donnees } });
    for (const d of [
      dessin(ailleurs, texte("Site 30.76 / -20.12")), dessin(ailleurs, texte("E 111111.25 N 222222.75")), dessin({ pointDeBase: { e: 500000, n: 600000, systeme: "Inconnu", rotation: 0 } }),
      dessin(ailleurs, joint({ e: 111100, n: 222200 })), dessin(ailleurs, joint({ points: [[-20.121, 30.761]] })), dessin(ailleurs, joint({ note: "30,76 et 20,12" })),
    ]) expect(await ditUnLieuRetenu("u", d)).toBe(true);
    expect(await ditUnLieuRetenu("u", dessin(ailleurs, joint({ a: 30.76, b: 4 })))).toBe(false);
    expect(await accordee(dessin(ailleurs))).toBe(true);
  }, 30_000);
});
