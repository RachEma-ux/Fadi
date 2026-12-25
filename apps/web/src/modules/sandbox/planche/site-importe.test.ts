/** Mémoire d'un site importé (IP-1b) : vrai moteur de solides, historique de la Planche, session à plusieurs. */
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { aContenuSite, creerGroupeDepuisFaces, definirDonneesOccurrence, ecreterParEnveloppe, effacerEntites, modeleVide, opererSolides, originesObjet, soustraireEnGardant, v3, type ContexteOutil, type Modele } from "@parcours/sandbox-planche-model";
import { chargerBooleens } from "./booleens-manifold";
import { annuler, enregistrer, historiqueInitial, repererHistorique, retablir, suivreSiteHistorique, type Historique } from "./historique";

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

  it("un relief crédité reçoit son repère avec l'opération qui le pose, et à l'ouverture d'une session s'il n'en a pas", () => {
    const { modele: g, occurrence: id } = boite(modeleVide(), 0, 2, "Relief"), o = g.racine.occurrences[id]!;
    const relief: Modele = { ...g, racine: { ...g.racine, occurrences: { [id]: { ...o, donnees: { "origine-objets": { objet: [{ credits: ["© Source témoin"] }] } } } } } };
    const repere = (h: Historique) => (h.present.modele.racine.occurrences[id]!.donnees!["origine-objets"] as { objet: { repereCredit?: string }[] }).objet[0]!.repereCredit;
    const pose = pas(historiqueInitial(modeleVide()), relief, "Importer"), ouvert = repererHistorique(historiqueInitial(relief));
    for (const h of [pose, ouvert]) expect(repere(h)).toMatch(/^[0-9a-f]{32}$/);
    expect(repere(pose)).not.toBe(repere(ouvert));
    expect(repererHistorique(ouvert)).toBe(ouvert);
  });

  it("toutes les sorties qui enregistrent ou posent un dessin sont connues : une nouvelle se déclare ici, avec ce qui garde la mémoire", () => {
    const lire = (chemin: string) => readFileSync(new URL(`../../../../../../${chemin}`, import.meta.url), "utf8");
    const sources = (dossier: string): string[] => readdirSync(new URL(`../../../../../../${dossier}/`, import.meta.url), { recursive: true, encoding: "utf8" }).filter((f) => /\.tsx?$/.test(f) && !/\.test\.|node_modules/.test(f)).map((f) => `${dossier}/${f}`);
    const compter = (dossier: string, motif: RegExp) => Object.fromEntries(sources(dossier).map((f) => [f, [...lire(f).matchAll(motif)].length] as const).filter(([, n]) => n));
    // Écran : un seul endroit pose l'historique, et il suit la mémoire. Ce qu'il reçoit `distant` la porte déjà :
    // le dessin de session (chaque auteur la pose chez lui), les deux propositions d'agent (`simulerPropositionAgent`) et, à l'ouverture d'une
    // session, le dessin affiché dont les reliefs reçoivent le repère de leurs crédits.
    const planche = lire("apps/web/src/modules/sandbox/planche/Planche.tsx");
    expect([...planche.matchAll(/histRef\.current\s*=[^=]/g)]).toHaveLength(1);
    expect(planche).toContain("if (!_options.distant) h = suivreSiteHistorique(avantHist, h);");
    expect([...planche.matchAll(/distant:\s*true/g)]).toHaveLength(4);
    // Serveur : l'écran enregistre son dessin (déjà suivi), l'agent enregistre le résultat de la simulation. Le témoin
    // DB-3 des scénarios de Studio 05 pose une Planche de départ en base jetable, sans site importé : rien à suivre.
    expect(compter("apps/api/src", /(INSERT INTO|UPDATE) sandbox_planches\b/g)).toEqual({
      "apps/api/src/routes/sandbox-planches.ts": 1, "apps/api/src/routes/sandbox-agents.ts": 1,
      "apps/api/src/testing/analyse-sites-scenarios-postgres.scenarios.ts": 1,
    });
    // Fonctions qui rendent un dessin neuf ou remplacé : chacune appelle le suivi.
    for (const [f, n] of Object.entries({ "agents-propositions.ts": 1, "geometrie-libre.ts": 1, "versions-l7.ts": 1 })) expect([...lire(`packages/sandbox-planche-model/src/${f}`).matchAll(/suivreSiteImporte\(/g)], f).toHaveLength(n);
    expect(lire("apps/web/src/modules/sandbox/planche/session-dessin.ts")).toMatch(/suivreSiteImporte\(/);
  });
});
