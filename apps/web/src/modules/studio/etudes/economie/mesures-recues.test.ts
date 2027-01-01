import { describe, expect, it } from "vitest";
import { FORMAT_RESULTAT_PUBLIE, reprendreMesure, type PublicationRecue, type ResultatPublie, type ScenarioEconomique } from "@parcours/domain-model";
import { motifUniteDifferente, posteDeSaisie, saisieDePoste } from "./estimation";
import { TEXTES_MESURES_STUDIO06 } from "./messages";
import { aMettreAJour, dernieres, lireRecues, postesAutreUnite, postesLies, postesPossibles, quantiteAffichee, remettrePoste, resumeMesures } from "./mesures-recues";

const CLE = "a".repeat(32);
const resultat = (id: string, revision: number, emprise: number, extra: ResultatPublie["mesures"] = []): ResultatPublie => ({
  format: FORMAT_RESULTAT_PUBLIE, publication: { etude: "12", id, revision, empreinte: "b".repeat(64) },
  mesures: [{ cle: CLE, rang: 1, methode: { id: "emprise-couche-sur-perimetre", revision: "1" }, mesureLe: "2026-12-21T10:00:00.000Z", limites: [], limitesNonReprises: 0,
    valeurs: [{ grandeur: "numerateur", valeur: emprise, unite: "m2" }, { grandeur: "pourcentage", valeur: 17.31, unite: "%" }] }, ...extra],
});
const muette = { ...resultat("1", 1, 1).mesures[0]!, cle: "c".repeat(32), rang: 2, valeurs: null };
const recue = (r: ResultatPublie, lisible = true): PublicationRecue => ({ publication: { etude: r.publication.etude, id: r.publication.id }, resultat: lisible ? r : null });
const hyp = (valeur: number, unite: string) => ({ etat: "hypothese" as const, valeur, unite, justification: "Fictive", auteur: "compte-connecte" });
const scenario: ScenarioEconomique = { id: "A", nom: "A", revision: 1, programme: null, hypotheses: [], postes: [
  { id: "p1", libelle: "Démolition", categorie: "investissement", couverture: { relation: "autonome" }, valorisation: { mode: "unitaire", quantite: hyp(380, "m2"), prixUnitaire: hyp(3, "XTS/m2") } },
  { id: "p2", libelle: "Terres", categorie: "investissement", couverture: { relation: "autonome" }, valorisation: { mode: "unitaire", quantite: hyp(2, "m3"), prixUnitaire: hyp(5, "XTS/m3") } },
  { id: "p3", libelle: "Études", categorie: "investissement", couverture: { relation: "autonome" }, valorisation: { mode: "forfait", montant: hyp(100, "XTS") } },
] };
const r3 = resultat("30", 3, 412, [muette]);
const r4 = resultat("40", 4, 398.126);
const reprise = (r: ResultatPublie) => { const x = reprendreMesure(scenario, "p1", r, CLE, "numerateur"); if (!x.ok) throw new Error(x.refus); return x.scenario; };
const resume = (s: ScenarioEconomique, recues: PublicationRecue[], langue: "fr" | "en" = "fr") => resumeMesures(recues, postesLies([s], recues), langue);

describe("QA-29 · quantités reçues de Studio 05 (écran de Studio 06)", () => {
  it("résume d'abord ce qui demande un geste, et n'annonce une mise à jour que si la valeur change", () => {
    expect(resume(scenario, [recue(r3)])).toBe("1 mesure à reprendre, 1 non évaluée");
    expect(resume(scenario, [recue(r3)], "en")).toBe("1 measurement to take over, 1 not evaluated");
    expect(resume(reprise(r3), [recue(r3)])).toBe("1 mesure reprise, 1 non évaluée");
    expect(resume(reprise(r3), [recue(r4), recue(r3)])).toBe("1 poste à mettre à jour");
    expect(resume(reprise(r3), [recue(r4, false), recue(r3, false)])).toBe("Source retirée, 1 poste concerné");
    expect(resume(scenario, [recue(r3, false)])).toBe("Source retirée");
    expect(resume(reprise(r3), [recue({ ...r4, mesures: [muette] }), recue(r3)])).toBe("1 poste à vérifier");
    const meme = [recue(resultat("40", 4, 412)), recue(r3)];
    expect(postesLies([reprise(r3)], meme).some(aMettreAJour)).toBe(false);
  });

  it("garde une publication par étude de site, la plus récente qui se relit", () => {
    expect(dernieres([recue(r3), recue(r4)]).map((r) => r.publication.id)).toEqual(["40"]);
    expect(dernieres([recue(r3), recue(r4, false)]).map((r) => r.publication.id)).toEqual(["30"]);
  });

  it("ne propose que les postes de la même unité, jamais un forfait", () => {
    expect(postesPossibles(scenario, "m2").map((p) => p.id)).toEqual(["p1"]);
    expect(postesPossibles(scenario, "%")).toEqual([]);
    // Les autres sont nommés avec leur unité : l'écran dit pourquoi ils manquent.
    expect(postesAutreUnite(scenario, "m2").map((a) => [a.poste.id, a.unite])).toEqual([["p2", "m³"]]);
  });

  it("retrouve la valeur d'avant après une adoption, sans toucher au prix ni aux autres postes", () => {
    const repris = reprise(r3);
    const adopte = reprendreMesure(repris, "p1", r4, CLE, "numerateur");
    if (!adopte.ok) throw new Error(adopte.refus);
    expect(remettrePoste(adopte.scenario, repris.postes[0]!)).toEqual({ ...repris, revision: 4 });
    // Avant la première reprise : la quantité saisie revient, sans lien.
    expect(remettrePoste(repris, scenario.postes[0]!)).toEqual({ ...scenario, revision: 3 });
  });

  it("garde le lien tant que la quantité reprise n'est pas remplacée dans le formulaire du poste", () => {
    const poste = reprise(r3).postes[0]!;
    const s = saisieDePoste(poste);
    expect(posteDeSaisie({ ...s, libelle: "Démolition partielle" }, [])).toEqual({ ok: true, poste: { ...poste, libelle: "Démolition partielle" } });
    const { conserve: _c, ...vide } = s.quantite;
    const remplace = posteDeSaisie({ ...s, quantite: { ...vide, etat: "hypothese", valeur: "400", unite: "m2", justification: "Relevé" } }, []);
    expect(remplace.ok && remplace.poste).not.toHaveProperty("mesure");
    const forfait = posteDeSaisie({ ...s, mode: "forfait", montant: { ...vide, etat: "hypothese", valeur: "10", unite: "XTS", justification: "x" } }, []);
    expect(forfait.ok && forfait.poste).not.toHaveProperty("mesure");
  });

  it("refuse, en le disant, un prix d'une autre unité que la mesure reprise", () => {
    const s = saisieDePoste(reprise(r3).postes[0]!);
    const auM3 = { ...s, prix: { ...s.prix, unite: "XTS/m³" } };
    expect(s.prix.unite).toBe("XTS/m²");
    expect(motifUniteDifferente(s, "fr")).toBeNull();
    expect(motifUniteDifferente(auM3, "fr")).toMatch(/^Les unités diffèrent/);
    expect(posteDeSaisie(auM3, [])).toEqual({ ok: false, motif: expect.stringMatching(/^Les unités diffèrent : .* en m², le prix porte sur m³\./) });
    expect(posteDeSaisie(auM3, [], "en")).toEqual({ ok: false, motif: expect.stringMatching(/^The units differ: .* per m³\./) });
    const { conserve: _c, ...vide } = s.quantite;
    expect(posteDeSaisie({ ...auM3, quantite: { ...vide, etat: "hypothese", valeur: "4", unite: "m3", justification: "Relevé" } }, []).ok).toBe(true);
  });

  it("ne sépare jamais un nombre de son unité", () => {
    expect(quantiteAffichee({ valeur: 398.126, unite: "m2" }, (n) => n.toLocaleString("fr-FR"), "fr")).toBe("398,13\u00a0m²");
    expect(quantiteAffichee({ valeur: 17.31, unite: "%" }, String, "en")).toBe("17.31%");
  });

  it("refuse une réponse mal formée, et porte les mêmes textes dans les deux langues", () => {
    expect(lireRecues({ recues: [{ publication: { etude: "12", id: "30" }, resultat: r3 }] })).toHaveLength(1);
    expect(lireRecues({ recues: [{ publication: { etude: "12", id: "30" }, resultat: null }] })![0]!.resultat).toBeNull();
    for (const x of [null, {}, { recues: [{}] }, { recues: [{ publication: { etude: "12", id: "30" }, resultat: { ...r3, format: "autre" } }] },
      { recues: [{ publication: { etude: "12", id: "30" }, resultat: { ...r3, mesures: [{ ...muette, valeurs: [{ grandeur: "x", valeur: 1, unite: "m2" }] }] } }] }]) expect(lireRecues(x)).toBeNull();
    const { fr, en } = TEXTES_MESURES_STUDIO06;
    expect(Object.keys(en)).toEqual(Object.keys(fr));
    const trous = (t: unknown) => (JSON.stringify(t).match(/\{\d\}/g) ?? []).sort();
    for (const k of Object.keys(fr) as (keyof typeof fr)[]) expect(trous(en[k]), k).toEqual(trous(fr[k]));
  });
});
