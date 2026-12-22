/** Mémoire d'un site importé (IP-1b) : vrai moteur de solides, historique de la Planche, session à plusieurs. */
import { describe, expect, it } from "vitest";
import { aContenuSite, creerGroupeDepuisFaces, definirDonneesOccurrence, ecreterParEnveloppe, effacerEntites, modeleVide, opererSolides, originesObjet, soustraireEnGardant, v3, type ContexteOutil, type Modele } from "@parcours/sandbox-planche-model";
import { chargerBooleens } from "./booleens-manifold";
import { annuler, enregistrer, historiqueInitial, retablir, suivreSiteHistorique, type Historique } from "./historique";

function boite(m: Modele, x: number, l: number, nom: string) {
  const p = (a: number, b: number, c: number) => v3(x + a * l, b * l, c * l);
  return creerGroupeDepuisFaces(m, [
    [[p(0, 0, 0), p(0, 1, 0), p(1, 1, 0), p(1, 0, 0)]], [[p(0, 0, 1), p(1, 0, 1), p(1, 1, 1), p(0, 1, 1)]], [[p(0, 0, 0), p(1, 0, 0), p(1, 0, 1), p(0, 0, 1)]],
    [[p(1, 1, 0), p(0, 1, 0), p(0, 1, 1), p(1, 1, 1)]], [[p(0, 1, 0), p(0, 0, 0), p(0, 0, 1), p(0, 1, 1)]], [[p(1, 0, 0), p(1, 1, 0), p(1, 1, 1), p(1, 0, 1)]],
  ], { nom });
}
/** Une boîte, puis un terrain qui la recoupe. */
function depart() {
  const b = boite(modeleVide(), 0, 2, "Boîte"), t = boite(b.modele, 1, 2, "Talus");
  return { avant: b.modele, avec: definirDonneesOccurrence(t.modele, t.occurrence, { "contexte-analyses": { a: 1 } } as never).modele, boite: b.occurrence, talus: t.occurrence };
}
/** Un pas comme `poserHistorique` le pose. */
const pas = (h: Historique, m: Modele, nom: string) => suivreSiteHistorique(h, enregistrer(h, m, nom));

describe("mémoire d'un site importé", () => {
  it.each(["enveloppe-exterieure", "union", "soustraction", "ajuster", "intersection", "scinder"] as const)("vrai moteur, %s avec le terrain : le résultat ne porte rien, le dessin s'en souvient", async (op) => {
    const booleens = await chargerBooleens(), d = depart();
    const r = opererSolides({ modele: d.avec, selection: [], separateurDecimal: ",", booleens } as ContexteOutil, op, d.talus, d.boite);
    expect(r.crees.length).toBeGreaterThan(0);
    for (const id of r.crees) { const o = r.modele.racine.occurrences[id]!; expect(originesObjet(o, r.modele.definitions[o.definition], new Set())).toEqual([]); }
    expect(aContenuSite(pas(historiqueInitial(d.avec), effacerEntites(r.modele, [d.talus]).modele, op).present.modele)).toBe(true);
  });

  it("vrai moteur, soustraire en gardant et écrêter", async () => {
    const booleens = await chargerBooleens(), d = depart(), h = historiqueInitial(d.avec);
    for (const m of [soustraireEnGardant(booleens, d.avec, d.talus, d.boite, { garder: true, nom: "Déblai" }).modele, effacerEntites(ecreterParEnveloppe(booleens, d.avec, [d.boite], d.talus).modele, [d.talus]).modele])
      expect(aContenuSite(pas(h, m, "solide").present.modele)).toBe(true);
  });

  it("annuler l'import ne l'efface pas ; rétablir garde les mêmes pas ; un dessin ouvert ensuite ne reçoit rien", () => {
    const d = depart(), h0 = historiqueInitial(d.avant), h1 = pas(h0, d.avec, "Importer");
    const h2 = annuler(h1)!;
    expect(suivreSiteHistorique(h1, h2)).toBe(h2);
    expect(Object.keys(h2.present.modele.racine.occurrences)).toEqual([d.boite]);
    expect(aContenuSite(h2.present.modele)).toBe(true);
    expect(suivreSiteHistorique(h2, retablir(h2)!).present).toBe(h1.present);
    expect(aContenuSite(pas(h2, boite(h2.present.modele, 9, 1, "Banc").modele, "Banc").present.modele)).toBe(true);
    const ouvert = historiqueInitial(d.avant);
    expect(suivreSiteHistorique(h1, ouvert)).toBe(ouvert);
    // Sans site, l'historique est rendu tel quel.
    const sans = enregistrer(h0, boite(d.avant, 9, 1, "Banc").modele, "Banc");
    expect(suivreSiteHistorique(h0, sans)).toBe(sans);
  });
});
