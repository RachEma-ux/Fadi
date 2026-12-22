/** Réouverture d'une Planche que le serveur a déjà : ni envoi, ni date qui avance, ni incarnation perdue. */
import { describe, expect, it } from "vitest";
import { dejaSurServeurSelonSuivi, lireSuiviServeur, suiviApresEnregistre, type SuiviServeur } from "./brouillon";

const E = "a".repeat(64);
const vide: SuiviServeur = { versions: {}, envois: {}, empreintes: {} };

/** Un envoi accepté : version, empreinte, et la réponse du serveur gardée (comme le fait la Planche). */
function apresEnvoi(s: SuiviServeur, maintenant: string, reponse: { version: number; modifieLe: string; incarnation?: string }): SuiviServeur {
  const v = { ...s, versions: { ...s.versions, p: reponse.version }, empreintes: { ...(s.empreintes ?? {}), p: E } };
  return suiviApresEnregistre(v, "p", reponse, maintenant);
}

/** Liste du serveur qui confirme la réponse gardée (la Planche n'a pas bougé là-bas). */
const confirme = (s: SuiviServeur) => ({ nom: "P", liste: Object.entries(s.acceptes ?? {}).map(([id, a]) => ({ id, nom: "P", ...a })) });

describe("suivi du serveur à la réouverture", () => {
  it("rouvrir deux fois sans envoi : la date reste celle du serveur, l'instant d'envoi ne bouge pas", () => {
    let s = apresEnvoi(vide, "2026-12-22T10:00:05Z", { version: 3, modifieLe: "2026-12-22T10:00:04Z", incarnation: "inc-3" });
    for (const reouverture of ["2026-12-22T11:00:00Z", "2026-12-22T12:00:00Z"]) {
      const deja = dejaSurServeurSelonSuivi(s, "p", E, confirme(s));
      expect(deja).toEqual({ version: 3, modifieLe: "2026-12-22T10:00:04Z", incarnation: "inc-3" });
      s = suiviApresEnregistre(s, "p", deja!, reouverture);
      // Relu tel quel après un aller-retour par le stockage.
      s = lireSuiviServeur(JSON.stringify(s));
    }
    expect(s.envois["p"]).toBe("2026-12-22T10:00:05Z");
    expect(dejaSurServeurSelonSuivi(s, "p", E, confirme(s))?.modifieLe).toBe("2026-12-22T10:00:04Z");
  });

  it("un vrai envoi suivant garde la nouvelle réponse et son instant", () => {
    let s = apresEnvoi(vide, "t1", { version: 3, modifieLe: "s3", incarnation: "inc-3" });
    s = apresEnvoi(s, "t2", { version: 4, modifieLe: "s4", incarnation: "inc-4" });
    expect(s.envois["p"]).toBe("t2");
    expect(dejaSurServeurSelonSuivi(s, "p", E, confirme(s))).toEqual({ version: 4, modifieLe: "s4", incarnation: "inc-4" });
  });

  it("sans réponse gardée (suivi d'avant ce lot), autre empreinte ou autre version : null, le dessin part", () => {
    const ancien = lireSuiviServeur(JSON.stringify({ versions: { p: 3 }, envois: { p: "t" }, empreintes: { p: E } }));
    expect(dejaSurServeurSelonSuivi(ancien, "p", E, { nom: "P", liste: [{ id: "p", nom: "P", version: 3, modifieLe: "t" }] })).toBeNull();
    const s = apresEnvoi(vide, "t1", { version: 3, modifieLe: "s3" });
    expect(dejaSurServeurSelonSuivi(s, "p", "b".repeat(64), confirme(s))).toBeNull();
    expect(dejaSurServeurSelonSuivi({ ...s, versions: { p: 5 } }, "p", E, confirme(s))).toBeNull();
    expect(dejaSurServeurSelonSuivi(s, "p", E, confirme(s))).toEqual({ version: 3, modifieLe: "s3" });
  });

  it("une réponse illisible dans le stockage est ignorée", () => {
    const s = lireSuiviServeur(JSON.stringify({ versions: { p: 3 }, envois: {}, empreintes: { p: E }, acceptes: { p: { version: "3", modifieLe: 1 }, q: { version: 2, modifieLe: "s2", incarnation: 7 } } }));
    expect(s.acceptes).toEqual({ q: { version: 2, modifieLe: "s2" } });
  });
});

describe("réouverture : la liste légère du serveur confirme, sinon l'ancien chemin (envoi, conflit éventuel)", () => {
  const s = apresEnvoi(vide, "t1", { version: 3, modifieLe: "s3", incarnation: "inc-3" });
  const fiche = { id: "p", nom: "P", version: 3, modifieLe: "s3", incarnation: "inc-3" };
  it("identique : confirmé, le dessin ne repart pas", () => {
    expect(dejaSurServeurSelonSuivi(s, "p", E, { nom: "P", liste: [fiche] })).toEqual({ version: 3, modifieLe: "s3", incarnation: "inc-3" });
  });
  it("version plus récente ailleurs : null, l'envoi part et ouvre le conflit", () => {
    expect(dejaSurServeurSelonSuivi(s, "p", E, { nom: "P", liste: [{ ...fiche, version: 4, modifieLe: "s4", incarnation: "inc-4" }] })).toBeNull();
    expect(dejaSurServeurSelonSuivi(s, "p", E, { nom: "P", liste: [{ ...fiche, incarnation: "inc-autre" }] })).toBeNull();
    expect(dejaSurServeurSelonSuivi(s, "p", E, { nom: "P", liste: [{ ...fiche, modifieLe: "s3b" }] })).toBeNull();
    expect(dejaSurServeurSelonSuivi(s, "p", E, { nom: "P", liste: [{ ...fiche, nom: "Renommée" }] })).toBeNull();
  });
  it("Planche retirée du serveur : null, l'envoi part (retirée : la copie d'ici y repart)", () => {
    expect(dejaSurServeurSelonSuivi(s, "p", E, { nom: "P", liste: [{ ...fiche, id: "q" }] })).toBeNull();
  });
  it("serveur muet (liste illisible ou injoignable) : null, l'envoi part comme avant", () => {
    expect(dejaSurServeurSelonSuivi(s, "p", E, { nom: "P", liste: null })).toBeNull();
  });
});
