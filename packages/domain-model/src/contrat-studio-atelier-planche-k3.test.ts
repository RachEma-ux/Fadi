import { describe, expect, it, vi } from "vitest";
import { FORMAT_K3, lireContratK3, type ContratK3, type DecisionK3 } from "./contrat-studio-atelier-planche-k3.js";
import type { DroitsReferencesContrat } from "./droits-contrat.js";
import type { ReferenceEtudeStudio } from "./reference-etude-studio.js";
import type { ReferenceModele } from "./reference-modele.js";

const source = { projet: "p1", etude: "s1", variante: "v1", revision: "r1" };
const cible = { origine: "planche", id: "modele1", revision: 0 } as const;
const contenu = {
  source,
  cible,
  empreinte: "a".repeat(64),
  programme: [{ id: "p", texte: "Ajouter une entrée" }, { id: "p2", texte: "Décrire les usages" }],
  contraintes: [{ id: "c", texte: "Ne pas modifier le nord" }],
  recommandations: [{ id: "r", texte: "Examiner une autre variante" }],
};
const decision: DecisionK3 = { id: "d1", etat: "approuvee", ...contenu };
const contrat: ContratK3 = { format: FORMAT_K3, decision: decision.id, ...contenu };
const portee = { projetStudio: source.projet, cible };
type ReferenceK3 = ReferenceEtudeStudio | ReferenceModele;
const relire = (reference: Readonly<ReferenceK3>): ReferenceK3 => reference;
const droits: DroitsReferencesContrat<ReferenceK3> = { auteur: relire, destinataire: relire };

describe("K3 : lire le programme, les contraintes et les recommandations approuvés", () => {
  it("préserve le contenu de l'enveloppe et ses catégories, dans une copie indépendante", () => {
    const recu: ContratK3 = JSON.parse(JSON.stringify(contrat));
    const resultat = lireContratK3(recu, portee, decision, droits);
    expect(resultat).toEqual({ ok: true, contrat });
    expect(resultat.ok && resultat.contrat.programme).not.toBe(recu.programme);
    expect(resultat.ok && resultat.contrat.source).not.toBe(recu.source);
  });

  it("accepte le même jeu approuvé dans un autre ordre tout en conservant l'ordre reçu", () => {
    const recu = { ...contrat, programme: [...contrat.programme].reverse() };
    expect(lireContratK3(recu, portee, decision, droits)).toEqual({ ok: true, contrat: recu });
  });

  it("écarte le mauvais format, l'autre projet et la révision cible de type différent avant les droits", () => {
    const relireDroits = { auteur: vi.fn(relire), destinataire: vi.fn(relire) };
    expect(lireContratK3({ ...contrat, format: "studio-vers-atelier-planche/2" }, portee, decision, relireDroits))
      .toEqual({ ok: false, erreur: "format-inconnu" });
    expect(lireContratK3(contrat, { ...portee, projetStudio: "autre" }, decision, relireDroits))
      .toEqual({ ok: false, erreur: "portee-interdite" });
    expect(lireContratK3({ ...contrat, cible: { ...cible, revision: "0" } }, portee, decision, relireDroits))
      .toEqual({ ok: false, erreur: "portee-interdite" });
    expect(relireDroits.auteur).not.toHaveBeenCalled();
    expect(relireDroits.destinataire).not.toHaveBeenCalled();
  });

  it("contrôle pour l'auteur et le destinataire l'étude et le modèle à leurs révisions exactes", () => {
    const relireDroits = { auteur: vi.fn(relire), destinataire: vi.fn(relire) };
    expect(lireContratK3(contrat, portee, decision, relireDroits).ok).toBe(true);
    expect(relireDroits.auteur.mock.calls).toEqual([[source], [cible]]);
    expect(relireDroits.destinataire.mock.calls).toEqual([[source], [cible]]);
  });

  it("refuse sans autorité de droits et après le retrait du droit d'un des deux acteurs", () => {
    expect(lireContratK3(contrat, portee, decision, null)).toEqual({ ok: false, erreur: "portee-interdite" });
    let auteurAutorise = true;
    let destinataireAutorise = true;
    const droitsCourants: DroitsReferencesContrat<ReferenceK3> = {
      auteur: reference => auteurAutorise ? reference : null,
      destinataire: reference => destinataireAutorise ? reference : null,
    };
    expect(lireContratK3(contrat, portee, decision, droitsCourants).ok).toBe(true);
    auteurAutorise = false;
    expect(lireContratK3(contrat, portee, decision, droitsCourants)).toEqual({ ok: false, erreur: "portee-interdite" });
    auteurAutorise = true;
    destinataireAutorise = false;
    expect(lireContratK3(contrat, portee, decision, droitsCourants)).toEqual({ ok: false, erreur: "portee-interdite" });
  });

  it("n'étend pas le droit de consulter une révision voisine à la révision reçue", () => {
    const revisionVoisine = { ...source, revision: "r2" };
    const droitsVoisins: DroitsReferencesContrat<ReferenceK3> = {
      auteur: relire,
      destinataire: reference => "origine" in reference ? reference : revisionVoisine,
    };
    expect(lireContratK3(contrat, portee, decision, droitsVoisins)).toEqual({ ok: false, erreur: "portee-interdite" });
    expect(lireContratK3({ ...contrat, source: revisionVoisine }, portee, decision, droitsVoisins))
      .toEqual({ ok: false, erreur: "decision-divergente" });
  });

  it("distingue deux révisions de modèle égales en apparence mais de types différents", () => {
    const cibleVoisine = { ...cible, revision: "0" };
    const droitsVoisins: DroitsReferencesContrat<ReferenceK3> = {
      auteur: reference => "origine" in reference ? cibleVoisine : reference,
      destinataire: relire,
    };
    expect(lireContratK3(contrat, portee, decision, droitsVoisins)).toEqual({ ok: false, erreur: "portee-interdite" });
  });

  it.each(["perimee", "retiree", "non-validee"] as const)("refuse la décision %s séparément des droits", etat => {
    expect(lireContratK3(contrat, portee, { ...decision, etat }, droits)).toEqual({ ok: false, erreur: "decision-non-valide" });
  });

  it("refuse une décision absente et une décision dont l'identifiant diffère", () => {
    expect(lireContratK3(contrat, portee, null, droits)).toEqual({ ok: false, erreur: "decision-non-valide" });
    expect(lireContratK3(contrat, portee, { ...decision, id: "autre" }, droits)).toEqual({ ok: false, erreur: "decision-non-valide" });
  });

  it("refuse le texte modifié, même si l'empreinte annoncée reste identique", () => {
    const modifie = { ...contrat, programme: [{ ...contrat.programme[0]!, texte: "Modifier la façade" }, contrat.programme[1]!] };
    expect(lireContratK3(modifie, portee, decision, droits)).toEqual({ ok: false, erreur: "decision-divergente" });
  });

  it("refuse la permutation de catégories et les identifiants répétés dans deux listes", () => {
    const categoriesInversees = { ...contrat, programme: contrat.contraintes, contraintes: contrat.programme };
    expect(lireContratK3(categoriesInversees, portee, decision, droits)).toEqual({ ok: false, erreur: "decision-divergente" });
    expect(lireContratK3({ ...contrat, recommandations: contrat.programme }, portee, decision, droits))
      .toEqual({ ok: false, erreur: "contenu-invalide" });
  });
});
