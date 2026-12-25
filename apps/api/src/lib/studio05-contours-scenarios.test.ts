import { versDessin } from "@parcours/sandbox-planche-model";
import { expect, it } from "vitest";
import { contoursScenario } from "./studio05-contours-scenarios.js";

const emplacement = { latitude: 46, longitude: 7, nord: 30, nordStatut: "declaree" } as const;
type P = [number, number, number];
function planche(lignes: [P, P][], lieu: unknown = emplacement) {
  const sommets: Record<string, unknown> = {}, aretes: Record<string, unknown> = {};
  const sommet = ([x, y, z]: P) => { const id = `s${x},${y},${z}`; sommets[id] = { id, position: { x, y, z } }; return id; };
  lignes.forEach(([a, b], i) => { aretes[`a${i}`] = { id: `a${i}`, a: sommet(a), b: sommet(b) }; });
  return { racine: { sommets, aretes }, annotations: { reglages: { ...(lieu ? { emplacement: lieu } : {}) } } };
}
const boucle = (points: P[]): [P, P][] => points.map((p, i) => [p, points[(i + 1) % points.length]!]);
const carre = (z = 0, d = 0): P[] => [[d, 0, z], [d + 10, 0, z], [d + 10, 5, z], [d, 5, z]];

it("place un contour fermé d'après l'Emplacement et le nord de la Planche", () => {
  const { repere, contours, trouves } = contoursScenario("00", planche(boucle(carre())));
  expect([repere, trouves]).toEqual([{ etat: "qualifie", nordStatut: "declaree" }, 1]);
  const relus = contours[0]!.points.map(([lon, lat]) => versDessin(emplacement, lon, lat));
  expect(relus.map(({ x, y }) => [Math.round(x) + 0, Math.round(y) + 0]).sort()).toEqual([[0, 0], [0, 5], [10, 0], [10, 5]]);
});

it("d'un volume, garde une fois son contour le plus bas", () => {
  const montants = carre().map(([x, y]): [P, P] => [[x, y, 0], [x, y, 3]]);
  const { contours, trouves } = contoursScenario("00", planche([...boucle(carre(3)), ...montants, ...boucle(carre())]));
  expect(trouves).toBe(1);
  expect(contours[0]!.points).toHaveLength(4);
});

it("écarte un contour ouvert ou ramifié, sans toucher aux autres", () => {
  const ouvert = boucle(carre(0, 20)).slice(1);
  const ramifie: [P, P][] = [...boucle(carre(0, 40)), [[40, 0, 0], [40, -4, 0]]];
  expect(contoursScenario("00", planche([...ouvert, ...ramifie, ...boucle(carre())])).trouves).toBe(1);
  expect(contoursScenario("00", planche(ouvert)).trouves).toBe(0);
});

it("sans position ou sans statut du nord, dit le motif et ne place rien", () => {
  const { nordStatut: _, ...sansStatut } = emplacement;
  for (const [lieu, motif] of [[null, "position_absente"], [{ latitude: 95 }, "position_absente"], [sansStatut, "statut_nord_absent"]] as const) {
    expect(contoursScenario("00", planche(boucle(carre()), lieu))).toEqual({ repere: { etat: "non_evalue", motif }, contours: [], trouves: 1 });
  }
  const objets = boucle(carre()).map(([a, b], i) => ({ id: `l${i}`, type: "line", start: { x: a[0], y: a[1] }, end: { x: b[0], y: b[1] } }));
  expect(contoursScenario("01", { schemaVersion: "studio-document/1", units: "m", frame: "local-2d", objects: objets, annotations: { reglages: { emplacement } } }))
    .toEqual({ repere: { etat: "non_evalue", motif: "position_absente" }, contours: [], trouves: 1 });
  expect(contoursScenario("00", null)).toEqual({ repere: { etat: "non_evalue", motif: "position_absente" }, contours: [], trouves: 0 });
});
