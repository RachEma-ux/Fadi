import { describe, expect, it } from "vitest";
import { NON_PERSISTED_QUERIES } from "../../lib/query-persister";
import type { Contenu, ContenusDuProjet } from "./client";
import { cheminImportStudio } from "../sandbox/routes-sandbox";
import { lireRouteStudio } from "../studio/routes-studio";
import { adresse, adresseStudio, detail, etendue, resume, genreDe } from "./textes";

const c = (x: Partial<Contenu>): Contenu => ({ id: "i", genre: "planche", cible: "p1", nom: "N", date: null, nombre: null, mien: true, auteur: "", montre: false, present: true, detacheLe: null, refus: null, ...x });
const page = (contenus: Contenu[], prives: Partial<ContenusDuProjet["prives"]> = {}): ContenusDuProjet => ({ role: "lecteur", membres: 1, contenus, prives: { planche: 0, carte: 0, site: 0, presentation: 0, etude: 0, ...prives } });
const texte = (x: ContenusDuProjet) => resume(x).join("");

describe("contenus du projet : textes et adresses", () => {
  it("résume pour le membre ce qui s'ouvre et ce qui reste privé", () => {
    const autre = { mien: false, montre: true, cible: null };
    expect(texte(page([c(autre), c({ ...autre, genre: "carte" })], { site: 1, etude: 2 }))).toBe("2 contenus à ouvrir : 1 Planche, 1 carte · 3 contenus privés");
    expect(texte(page([], { site: 1 }))).toBe("Aucun contenu à ouvrir · 1 contenu privé");
    expect(texte(page([c({ ...autre, refus: { motif: "x", message: "y" } })]))).toBe("Aucun contenu à ouvrir");
    expect(texte(page([]))).toBe("Aucun contenu rattaché");
  });

  it("résume pour l'auteur ce qui est montré", () => {
    expect(texte(page([c({}), c({ genre: "site" })]))).toBe("1 Planche, 1 site · aucun montré aux membres");
    expect(texte(page([c({ montre: true }), c({ montre: true })]))).toBe("2 Planches · 2 montrés aux membres");
  });

  it("ouvre l'original pour son auteur, la lecture filtrée pour un membre", () => {
    expect(adresse("pr", c({}))).toBe("/sandbox?planche=p1");
    expect(adresse("pr", c({ genre: "carte" }))).toBe("/geodata#carte=p1");
    expect([genreDe(c({ auteur: "Dana" })), genreDe(c({ auteur: "Élise", genre: "presentation" })), genreDe(c({}))]).toEqual(["Planche de Dana", "Présentation d’Élise", "Planche"]);
    expect(adresse("pr", c({ mien: false, cible: null }))).toBe("/projets/pr/contenus/i/planche");
  });

  it("les liens vers Studio, écrits en toutes lettres des deux côtés, sont ceux que Studio lit", () => {
    const lire = (x: string) => lireRouteStudio(...(x.split(/(?=\?)/) as [string, string]));
    expect(lire(adresseStudio("pr", "p1"))).toMatchObject({ vue: "projet", projectId: "pr", importer: "p1" });
    expect(lire(cheminImportStudio("p1"))).toMatchObject({ vue: "accueil", importer: "p1" });
  });

  it("dit ce qui n'est pas connu", () => {
    expect(detail({ genre: "site", nombre: 0 }, null)).toBe("altitude non évaluée");
    expect(etendue(null)).toBe("emprise inconnue");
  });

  it("ne garde aucune lecture dans le navigateur", () => {
    expect(NON_PERSISTED_QUERIES).toEqual(expect.arrayContaining(["projet-contenus", "contenu-montre"]));
  });
});
