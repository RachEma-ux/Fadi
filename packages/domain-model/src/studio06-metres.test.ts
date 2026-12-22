import { describe, expect, it } from "vitest";
import {
  FORMAT_ETUDE_ECONOMIQUE, cleCalculScenario, lireEtudeEconomique, valoriserScenario,
  type EtudeEconomique, type PosteEconomique, type ScenarioEconomique, type ValeurEconomique,
} from "./studio06-etude.js";
import {
  adopterActualisation, controlerLiensMetre, modifierPrixUnitaire, origineMontant, proposerActualisation, quantitesDuMetre,
  reprendreQuantite, valeurDuMetre, type MetreSource,
} from "./studio06-metres.js";

// Valeurs artificielles de test : aucune n'est un prix, une quantité ou un ratio réel.
const hyp = (valeur: number, unite: string): ValeurEconomique =>
  ({ etat: "hypothese", valeur, unite, justification: "Valeur de test", auteur: "recette" });
const manquante: ValeurEconomique = { etat: "manquante", motif: "Quantité attendue" };
const unitaire = (id: string, q: ValeurEconomique, pu: ValeurEconomique, extra: Partial<PosteEconomique> = {}): PosteEconomique => ({
  id, libelle: `Poste ${id}`, categorie: "investissement",
  valorisation: { mode: "unitaire", quantite: q, prixUnitaire: pu }, couverture: { relation: "autonome" }, ...extra,
});
const scenario = (postes: PosteEconomique[]): ScenarioEconomique => ({ id: "A", nom: "A", revision: 1, programme: null, postes, hypotheses: [] });
const etude = (s: ScenarioEconomique): EtudeEconomique => ({
  format: FORMAT_ETUDE_ECONOMIQUE, question: "Chiffrer un programme", responsable: "recette", perimetre: "Test",
  usage: null, rattachement: { type: "autonome" },
  conventions: { devise: "XTS", dateReference: "2026-12-21", taxes: "hors-taxes", montants: "courants", definitionSurface: null, pas: null, horizon: null },
  sources: [], scenarios: [s],
});
const metre = (revision: number, lignes: MetreSource["mesure"]["lignes"]): MetreSource => ({
  origine: "planche.f11", modele: { origine: "planche", id: "planche-1", revision },
  unites: { aretes: "m", faces: "m2", volume: "m3" }, mesure: { lignes },
});
const dalle = { cle: "g1", nom: "Dalle", aretes: 40, faces: 100, volume: 20, motifVolume: null } as const;
const facade = { cle: "g2", nom: "Façade", aretes: 30, faces: 60, volume: null, motifVolume: "non-solide" } as const;
const m1 = metre(1, [dalle, facade]);

describe("métrés F11 repris comme quantités (ECO-L04a)", () => {
  it("rend toutes les quantités d'un métré avec origine et limites, sans session Planche (ECO-A02)", () => {
    const q = quantitesDuMetre(m1);
    expect(q).toHaveLength(6);
    expect(q[1]).toEqual({
      lien: { origine: "planche.f11", modele: { origine: "planche", id: "planche-1", revision: 1 }, ligne: "g1", grandeur: "faces" },
      libelle: "Dalle",
      valeur: { etat: "observee", valeur: 100, unite: "m2", source: { id: "planche.f11/planche/planche-1", revision: "1", titre: "Dalle" } },
    });
    // Volume non évalué d'une ligne non solide : manquant avec son motif, jamais zéro ni estimé.
    expect(valeurDuMetre(m1, "g2", "volume")).toEqual({ etat: "manquante", motif: "Volume non évalué : non-solide" });
    expect(valeurDuMetre(m1, "g9", "faces")).toMatchObject({ etat: "manquante" });
  });

  it("reprend une quantité dans un poste unitaire, prix inchangé, nouvelle révision ; refuse forfait et ligne inconnue", () => {
    const s = scenario([unitaire("p1", manquante, hyp(3, "XTS/m2")),
      { id: "f", libelle: "Forfait", categorie: "investissement", valorisation: { mode: "forfait", montant: hyp(5, "XTS") }, couverture: { relation: "autonome" } }]);
    const r = reprendreQuantite(s, "p1", m1, "g1", "faces");
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.scenario.revision).toBe(2);
    expect(r.scenario.postes[0]!.valorisation).toMatchObject({ quantite: { etat: "observee", valeur: 100, unite: "m2" }, prixUnitaire: hyp(3, "XTS/m2") });
    expect(s.postes[0]!.valorisation).toMatchObject({ quantite: manquante });
    expect(valoriserScenario(etude(r.scenario), "A")!.lignes[0]).toEqual({ poste: "p1", categorie: "investissement", etat: "valorise", montant: 300 });
    expect(lireEtudeEconomique(JSON.parse(JSON.stringify(etude(r.scenario))))).toMatchObject({ ok: true, problemes: [] });
    expect(reprendreQuantite(s, "f", m1, "g1", "faces")).toEqual({ ok: false, refus: "poste-forfaitaire" });
    expect(reprendreQuantite(s, "p1", m1, "g9", "faces")).toEqual({ ok: false, refus: "ligne-inconnue" });
    expect(reprendreQuantite(s, "x", m1, "g1", "faces")).toEqual({ ok: false, refus: "poste-inconnu" });
  });

  it("distingue prix absent, nul et non applicable sur une quantité de métré (ECO-A04)", () => {
    let s = scenario([unitaire("absent", manquante, { etat: "manquante", motif: "Devis attendu" }),
      unitaire("nul", manquante, hyp(0, "XTS/m2")), unitaire("na", manquante, { etat: "non-applicable", motif: "Hors programme" })]);
    for (const id of ["absent", "nul", "na"]) { const r = reprendreQuantite(s, id, m1, "g1", "faces"); if (r.ok) s = r.scenario; }
    const v = valoriserScenario(etude(s), "A")!;
    expect(v.lignes.map((l) => l.etat)).toEqual(["non-valorise", "valorise", "non-applicable"]);
    expect(v.lignes[0]).toMatchObject({ motif: "prix-absent", detail: "Devis attendu" });
    expect(v.totaux.investissement).toBe(0);
  });

  it("bloque une quantité de métré face à un prix d'une autre unité, sans conversion (ECO-A05)", () => {
    const r = reprendreQuantite(scenario([unitaire("p", manquante, hyp(3, "XTS/m3"))]), "p", m1, "g1", "faces");
    expect(r.ok && valoriserScenario(etude(r.scenario), "A")!.lignes[0]).toMatchObject({ etat: "non-valorise", motif: "unites-incompatibles", detail: "m2|m3" });
  });

  it("ratio global remplacé par le détail du métré : chevauchement signalé, aucun double comptage (ECO-A06)", () => {
    let s = scenario([
      unitaire("global", hyp(1, "m2"), hyp(500, "XTS/m2"), { couverture: { relation: "remplace-par", postes: ["detail"] } }),
      unitaire("detail", manquante, hyp(3, "XTS/m2")),
    ]);
    const r = reprendreQuantite(s, "detail", m1, "g1", "faces");
    if (r.ok) s = r.scenario;
    const v = valoriserScenario(etude(s), "A")!;
    expect(v.totaux.investissement).toBe(300);
    expect(v.lignes[0]).toMatchObject({ etat: "couvert", chevauchement: true });
    expect(v.avertissements).toContainEqual({ code: "chevauchement", poste: "global", detail: "detail" });
  });

  it("modifier un prix crée une révision et laisse la quantité source et son lien identiques (ECO-A07)", () => {
    const r = reprendreQuantite(scenario([unitaire("p", manquante, hyp(3, "XTS/m2"))]), "p", m1, "g1", "faces");
    if (!r.ok) throw new Error("reprise");
    const m = modifierPrixUnitaire(r.scenario, "p", hyp(4, "XTS/m2"));
    if (!m.ok) throw new Error("prix");
    expect(m.scenario.revision).toBe(r.scenario.revision + 1);
    const [avant, apres] = [r.scenario.postes[0]!, m.scenario.postes[0]!];
    expect(apres.metre).toEqual(avant.metre);
    expect(apres.valorisation.mode === "unitaire" && avant.valorisation.mode === "unitaire" && apres.valorisation.quantite).toEqual(
      avant.valorisation.mode === "unitaire" && avant.valorisation.quantite);
    expect(cleCalculScenario(etude(m.scenario), "A")).not.toBe(cleCalculScenario(etude(r.scenario), "A"));
    expect(modifierPrixUnitaire(r.scenario, "x", hyp(4, "XTS/m2"))).toEqual({ ok: false, refus: "poste-inconnu" });
  });

  it("un nouveau métré est proposé, jamais appliqué ; l'adoption est explicite et ciblée (ECO-A08)", () => {
    let s = scenario([unitaire("a", manquante, hyp(3, "XTS/m2")), unitaire("b", manquante, hyp(2, "XTS/m")),
      unitaire("c", manquante, hyp(1, "XTS/m2")), unitaire("libre", hyp(7, "m2"), hyp(1, "XTS/m2"))]);
    for (const [id, ligne, g] of [["a", "g1", "faces"], ["b", "g1", "aretes"], ["c", "g2", "faces"]] as const) {
      const r = reprendreQuantite(s, id, m1, ligne, g); if (r.ok) s = r.scenario;
    }
    const m2 = metre(2, [{ ...dalle, faces: 120 }]);
    const props = proposerActualisation(s, m2);
    expect(props.map((p) => [p.poste, p.nature])).toEqual([["a", "modifiee"], ["b", "inchangee"], ["c", "ligne-absente"]]);
    expect(proposerActualisation(s, m1)).toEqual([]);
    expect(proposerActualisation(s, { ...m2, modele: { ...m2.modele, id: "autre" } })).toEqual([]);
    // Rien n'est appliqué tant qu'aucune proposition n'est choisie.
    expect(adopterActualisation(s, props, [])).toBe(s);
    const adopte = adopterActualisation(s, props, ["a"]);
    expect(adopte.revision).toBe(s.revision + 1);
    expect(adopte.postes[0]).toMatchObject({ metre: { modele: { revision: 2 } }, valorisation: { quantite: { valeur: 120 }, prixUnitaire: hyp(3, "XTS/m2") } });
    expect(adopte.postes.slice(1)).toEqual(s.postes.slice(1));
    expect(controlerLiensMetre(adopte)).toEqual([]);
  });

  it("signale un lien incohérent et rend l'origine d'un montant (ECO-A16)", () => {
    const r = reprendreQuantite(scenario([unitaire("p", manquante, hyp(3, "XTS/m2"))]), "p", m1, "g1", "faces");
    if (!r.ok) throw new Error("reprise");
    expect(origineMontant(r.scenario, "p")).toEqual({
      mode: "unitaire", prixUnitaire: hyp(3, "XTS/m2"),
      quantite: { etat: "observee", valeur: 100, unite: "m2", source: { id: "planche.f11/planche/planche-1", revision: "1", titre: "Dalle" } },
      metre: { origine: "planche.f11", modele: { origine: "planche", id: "planche-1", revision: 1 }, ligne: "g1", grandeur: "faces" },
    });
    expect(origineMontant(r.scenario, "x")).toBeNull();
    const p = r.scenario.postes[0]!;
    const main = { ...r.scenario, postes: [{ ...p, valorisation: { mode: "unitaire" as const, quantite: hyp(90, "m2"), prixUnitaire: hyp(3, "XTS/m2") } }] };
    expect(controlerLiensMetre(main)).toEqual([{ code: "quantite-hors-metre", poste: "p" }]);
    const forfait = { ...r.scenario, postes: [{ ...p, valorisation: { mode: "forfait" as const, montant: hyp(5, "XTS") } }] };
    expect(controlerLiensMetre(forfait)).toEqual([{ code: "lien-sur-forfait", poste: "p" }]);
  });

  it("garde la clé de calcul des études antérieures sans lien de métré", () => {
    const s = scenario([unitaire("p", hyp(2, "m2"), hyp(3, "XTS/m2"))]);
    expect(cleCalculScenario(etude(s), "A")).not.toContain("metre");
  });
});
