import { expect, it } from "vitest";
import { empreinteAttendue, type EmpreintesFiche } from "./empreinte-fiche.js";

const f = "a".repeat(64), piece = (c: string) => ({ releve: { fichier: "donnees/releve.pdf", empreinte: c.repeat(64) } });
const fiche = (annotation?: object, suite: Partial<EmpreintesFiche> = {}): EmpreintesFiche =>
  ({ version: { empreinte: f }, indicateurs: [{ titre: "Hauteur", ...(annotation ? { annotation } : {}) }], ...suite });

it("L08 : sans statut déclaré, l'empreinte d'édition ne change pas", () => {
  expect(empreinteAttendue({ version: { empreinte: f } })).toBe(f);
  expect(empreinteAttendue(fiche(undefined, { archives: piece("b") }))).toBe(f);
});

it("L08 : statut, méthode, pièce ou octets de la pièce changés donnent une autre édition", () => {
  const a = { statut: "mesure", versionMethode: "v1" };
  const empreintes = [
    fiche(a), fiche({ ...a, statut: "estime" }), fiche({ ...a, versionMethode: "v2" }),
    fiche({ ...a, piece: "releve" }, { archives: piece("b") }), fiche({ ...a, piece: "releve" }, { archives: piece("c") }),
  ].map(empreinteAttendue);
  expect(new Set([f, ...empreintes]).size).toBe(6);
  expect(empreinteAttendue(fiche({ versionMethode: "v1", statut: "mesure" }))).toBe(empreintes[0]);
});
