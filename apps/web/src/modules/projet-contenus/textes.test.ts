import { describe, expect, it } from "vitest";
import { NON_PERSISTED_QUERIES } from "../../lib/query-persister";
import type { Contenu, ContenusDuProjet } from "./client";
import { adresse, detail, etatDe, etendue, facesNonMontrees, resume, genreDe } from "./textes";

const c = (x: Partial<Contenu>): Contenu => ({ id: "i", genre: "planche", cible: "p1", nom: "N", date: null, nombre: null, mien: true, auteur: "", montre: false, partages: 0, present: true, detacheLe: null, refus: null, ...x });
const page = (contenus: Contenu[], prives: Partial<ContenusDuProjet["prives"]> = {}): ContenusDuProjet => ({ role: "lecteur", membres: 1, contenus, prives: { planche: 0, carte: 0, site: 0, presentation: 0, etude: 0, jeu: 0, collection: 0, ...prives } });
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
    const partagee = c({ genre: "carte", partages: 2 });
    expect(texte(page([partagee]))).toBe("1 carte · aucun montré aux membres · 1 partagé avec des membres choisis");
    expect([etatDe(partagee), etatDe({ ...partagee, partages: 1 })]).toEqual(["Partagée avec 2 personnes, en lecture seule", "Partagée avec 1 personne, en lecture seule"]);
  });

  it("ouvre l'original pour son auteur, la lecture filtrée pour un membre", () => {
    expect(adresse("pr", c({}))).toBe("/sandbox?planche=p1");
    expect(adresse("pr", c({ genre: "carte" }))).toBe("/geodata#carte=p1");
    expect([genreDe(c({ auteur: "Dana" })), genreDe(c({ auteur: "Élise", genre: "presentation" })), genreDe(c({}))]).toEqual(["Planche de Dana", "Présentation d’Élise", "Planche"]);
    expect(adresse("pr", c({ mien: false, cible: null }))).toBe("/projets/pr/contenus/i/planche");
  });

  it("dit ce qui n'est pas connu", () => {
    expect(facesNonMontrees(1234)).toMatch(/^1\s234 faces sans groupe ne seront pas montrées : /);
    expect(facesNonMontrees(1)).toMatch(/^1 face sans groupe ne sera pas montrée : /);
    expect(detail({ genre: "site", nombre: 0 }, null)).toBe("altitude non évaluée");
    expect(etendue(null)).toBe("emprise inconnue");
  });

  it("ne garde aucune lecture dans le navigateur", () => {
    expect(NON_PERSISTED_QUERIES).toEqual(expect.arrayContaining(["projet-contenus", "contenu-montre"]));
  });

  it("jeu de contexte et collection : partagés nommément, ouverts par la page de lecture", () => {
    const jeu = c({ genre: "jeu", nombre: 2, partages: 2 }), collection = c({ genre: "collection", nombre: 1 });
    expect([etatDe(jeu), etatDe({ ...jeu, partages: 0 }), detail(jeu, null)]).toEqual(["Partagé avec 2 personnes, en lecture seule", "Privé : visible de vous uniquement", "2 couches"]);
    expect([etatDe(collection), detail(collection, null)]).toEqual(["Privée : visible de vous uniquement", "1 carte"]);
    expect(etatDe({ ...jeu, mien: false, cible: null })).toBe("Lecture seule, sans le lieu");
    expect(adresse("p", jeu)).toBe("/projets/p/contenus/i/jeu");
    expect(texte(page([c({ genre: "collection", mien: false, montre: true, cible: null })], { jeu: 1 }))).toBe("1 contenu à ouvrir : 1 collection · 1 contenu privé");
  });
});
