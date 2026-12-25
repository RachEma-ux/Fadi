import { describe, expect, it } from "vitest";
import { champsDe, erreursLimite, limiteAEnregistrer, lireLimite, lireSurface, type SaisieLimite } from "./limite-emprise";

const limite = { valeurM2: 1200.5, fichier: "f-1", documentNom: "Règlement fictif.pdf", reference: "Article 7", dateDocument: "2026-03-01" };
const reponse = { rattachee: true, lisible: true, fichiers: [{ id: "f-1", nom: "Règlement fictif.pdf" }, { id: 2 }], limite, etat: "tombee", motif: "document" };
const champs = { valeur: "1 200,5", fichier: "f-1", reference: "Article 7", date: "01.03.2026" };
const saisie: SaisieLimite = { etude: "4", champs, retirer: false };

describe("limite d'emprise au sol, saisie", () => {
  it("lit la réponse du serveur et refuse ce qui se contredit", () => {
    expect(lireLimite(reponse)).toEqual({ ...reponse, fichiers: [{ id: "f-1", nom: "Règlement fictif.pdf" }] });
    expect(lireLimite({ ...reponse, limite: null, etat: "vide", motif: null })?.limite).toBeNull();
    for (const faux of [null, {}, { ...reponse, etat: "autre" }, { ...reponse, limite: null }, { ...reponse, etat: "vide" }, { ...reponse, limite: { ...limite, valeurM2: 0 } }]) expect(lireLimite(faux)).toBeNull();
  });
  it("lit une surface dans la langue de l'écran, jamais mille fois trop petite", () => {
    expect([lireSurface("1 200,5", "fr"), lireSurface("1'200", "fr"), lireSurface("450", "fr")]).toEqual([1200.5, 1200, 450]);
    expect([lireSurface("1,200", "en"), lireSurface("1,200.5", "en"), lireSurface("450.5", "en")]).toEqual([1200, 1200.5, 450.5]);
    for (const faux of ["", "0", "-4", "m²", "1e12"]) expect(lireSurface(faux, "fr"), faux).toBeUndefined();
  });
  it("rend la limite enregistrée telle qu'elle se relit", () => {
    expect(champsDe({ ...limite }, "fr")).toEqual({ valeur: "1200,5", fichier: "f-1", reference: "Article 7", date: "01.03.2026" });
    expect(champsDe({ ...limite, fichier: null }, "en")).toEqual({ valeur: "1200.5", fichier: "", reference: "Article 7", date: "01/03/2026" });
  });
  it("nomme chaque champ à corriger et n'envoie rien d'incomplet", () => {
    expect(erreursLimite({ valeur: "", fichier: "", reference: " ", date: "31.02.2026" }, "fr")).toEqual({ valeur: true, fichier: true, reference: true, date: true });
    expect(erreursLimite({ ...champs, date: "" }, "fr")).toEqual({});
    expect(limiteAEnregistrer(saisie, "fr")).toEqual({ valeurM2: 1200.5, fichier: "f-1", reference: "Article 7", dateDocument: "2026-03-01" });
    expect(limiteAEnregistrer({ ...saisie, champs: { ...champs, fichier: "" } }, "fr")).toBeUndefined();
    expect(limiteAEnregistrer({ ...saisie, champs: { ...champs, date: "hier" } }, "fr")).toBeUndefined();
    expect(limiteAEnregistrer({ ...saisie, retirer: true }, "fr")).toBeNull();
  });
});
