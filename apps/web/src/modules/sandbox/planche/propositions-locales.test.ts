import { describe, expect, it, vi } from "vitest";
import { modeleVide } from "@parcours/sandbox-planche-model";
import { annuler, enregistrer, historiqueInitial, pasDOrigine } from "./historique";
import { creerSessionPropositionsLocales, MAX_OCTETS_PROPOSITION_LOCALE, type EtatPropositionLocale } from "./propositions-locales";

const rectangle = { action: "rectangle", params: { coin: [0, 0, 0], cote1: [3, 0, 0], cote2: [0, 2, 0] } };
const fichier = (actions: unknown[] = [rectangle], nom = "Pièce") => JSON.stringify({ contrat: "planche-actions/1", nom, actions, hypotheses: [{ texte: "Largeur 3 m", motif: "Cote saisie" }] });
const contexte = (): EtatPropositionLocale => ({ planche: "A", revision: {}, modele: modeleVide(), dans: undefined, portee: [], lecture: false });

describe("propositions locales de la Planche", () => {
  it("simule sans toucher au modèle ; applique une fois avec un seul Annuler exact", () => {
    const e = contexte();
    const avant = historiqueInitial(e.modele);
    const s = creerSessionPropositionsLocales();
    const a = s.lire(fichier(), e);
    if (!a.ok) throw Error(a.raison);
    expect(a.bilan.crees.length).toBeGreaterThan(0);
    expect(a.proposition.hypotheses[0]?.texte).toBe("Largeur 3 m");
    expect(e.modele).toEqual(modeleVide());
    expect(avant.passe).toHaveLength(0);
    let hist = avant;
    const poser = vi.fn((modele) => { hist = enregistrer(hist, modele, "Proposition", false); return true; });
    expect(s.appliquer(a, e, poser)).toEqual({ ok: true });
    expect(hist.passe).toHaveLength(1);
    expect(pasDOrigine(annuler(hist)!.present).modele).toBe(e.modele);
    expect(s.appliquer(a, e, poser)).toMatchObject({ ok: false, raison: "deja" });
    expect(s.lire(fichier([{ action: "rectangle", params: { cote2: [0, 2, 0], coin: [0, 0, 0], cote1: [3, 0, 0] } }], "Renommée"), e)).toMatchObject({ ok: false, raison: "deja" });
    expect(poser).toHaveBeenCalledTimes(1);
  });

  it("fermer/rejeter, remplacer l'aperçu et un consentement reconstruit ne modifient rien", () => {
    const e = contexte();
    const s = creerSessionPropositionsLocales();
    const a = s.lire(fichier(), e);
    if (!a.ok) throw Error(a.raison);
    const poser = vi.fn();
    expect(s.appliquer({ ...a }, e, poser)).toMatchObject({ raison: "deja" });
    s.fermer();
    expect(s.appliquer(a, e, poser)).toMatchObject({ raison: "deja" });
    const b = s.lire(fichier(), e);
    if (!b.ok) throw Error(b.raison);
    expect(s.lire("<html>", e)).toMatchObject({ raison: "fichier" });
    expect(s.appliquer(b, e, poser)).toMatchObject({ raison: "deja" });
    expect(poser).not.toHaveBeenCalled();
  });

  it("lie l'accord à la Planche, à la révision, au modèle, au contexte, à la portée et au droit d'écrire", () => {
    const e = contexte();
    const poser = vi.fn();
    for (const changement of [{ planche: "B" }, { revision: {} }, { modele: modeleVide() }, { dans: "o1" }, { portee: ["f1"] }]) {
      const s = creerSessionPropositionsLocales();
      const a = s.lire(fichier(), e);
      if (!a.ok) throw Error(a.raison);
      expect(s.appliquer(a, { ...e, ...changement }, poser)).toMatchObject({ raison: "perimee" });
    }
    const s = creerSessionPropositionsLocales();
    const a = s.lire(fichier(), { ...e, lecture: true });
    if (!a.ok) throw Error(a.raison);
    expect(s.appliquer(a, { ...e, lecture: true }, poser)).toMatchObject({ raison: "lecture" });
    expect(poser).not.toHaveBeenCalled();
  });

  it("ne permet pas de toucher un élément non sélectionné", () => {
    const e = contexte();
    const fabriquer = creerSessionPropositionsLocales();
    const a = fabriquer.lire(fichier(), e);
    if (!a.ok) throw Error(a.raison);
    let m = e.modele;
    fabriquer.appliquer(a, e, (apres) => { m = apres; return true; });
    const ids = [...Object.keys(m.racine.faces), ...Object.keys(m.racine.aretes), ...Object.keys(m.racine.sommets)];
    const enlever = fichier([{ action: "effacer", params: { elements: Object.keys(m.racine.faces) } }]);
    const s = creerSessionPropositionsLocales();
    expect(s.lire(enlever, { ...e, modele: m })).toMatchObject({ raison: "execution", refus: { genre: "hors_portee" } });
    expect(s.lire(enlever, { ...e, modele: m, portee: ids })).toMatchObject({ ok: true });
  });

  it("refuse les actions hors catalogue, les fichiers trop grands et une liste d'actions vide", () => {
    const s = creerSessionPropositionsLocales();
    expect(s.lire(fichier([{ action: "capture", params: {} }]), contexte())).toMatchObject({ raison: "invalide", code: "action_inconnue", action: 0, detail: expect.stringContaining("n'est pas au catalogue") });
    expect(s.lire(" ".repeat(MAX_OCTETS_PROPOSITION_LOCALE + 1), contexte())).toMatchObject({ raison: "fichier" });
    expect(s.lire(fichier([]), contexte())).toMatchObject({ ok: false });
  });
});
