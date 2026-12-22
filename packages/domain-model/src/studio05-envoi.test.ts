import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { CHAMPS_ENVOYES, FORMAT_RESULTAT_PUBLIE, LienMesureSchema, resultatPublie, type ResultatPublie } from "./studio05-envoi.js";
import type { PublicationSite } from "./studio05-publication.js";
import type { PosteEconomique, ScenarioEconomique } from "./studio06-etude.js";
import { PosteEconomiqueSchema, valoriserScenario, FORMAT_ETUDE_ECONOMIQUE, type EtudeEconomique } from "./studio06-etude.js";
import { liensMesureIncoherents, quantiteRecue, reprendreMesure, situationMesure } from "./studio06-mesures.js";

const sha = (s: string) => createHash("sha256").update(s).digest("hex");
const LIMITES = ["Limite de la méthode."];
const ratio = (emprise: number, zone = 1000) => [
  { grandeur: "pourcentage", valeur: (100 * emprise) / zone, unite: "%" }, { grandeur: "numerateur", valeur: emprise, unite: "m2" },
  { grandeur: "denominateur", valeur: zone, unite: "m2" }, { grandeur: "non-classe", valeur: zone - emprise, unite: "m2" },
];
const mesure = (carte: string, valeurs: ReturnType<typeof ratio> | null, extra: object = {}) => ({
  carte, resultat: { id: `resultat-${carte}`, revision: "1" }, methode: { id: "emprise-couche-sur-perimetre", revision: "1" }, projection: "EPSG:6933",
  mesureLe: "2026-12-22T10:00:00.000Z", sources: [{ id: "couche-secrete", revision: "a".repeat(64) }], valeurs, limites: LIMITES,
  perimetre: "zone-etude", periode: null, couverture: null, ...extra,
});
/** Publication de recette : tous les textes libres portent le mot SECRET, qui ne doit jamais partir. */
const publication = (revision: number, resultats: unknown[]) => ({
  etude: "7", etudeRevision: revision, projet: "projet-SECRET", empreinte: "b".repeat(64),
  rapport: {
    etude: "7", etudeRevision: revision, projet: "projet-SECRET", cadre: { nom: "SECRET", question: "SECRET", territoire: "SECRET", phase: "SECRET", scenario: "A" },
    sources: [{ id: "couche-SECRET", empreinte: "c", titre: "Couche SECRET" }], recit: [{ id: "SECRET" }], conclusion: "SECRET",
    zoneEtude: { nom: "Parcelle SECRET", surfaceM2: 1000 }, limites: { obligatoires: [], declarees: ["SECRET"] }, resultats,
  },
}) as unknown as PublicationSite;
const envoi = (id: string, revision: number, resultats: unknown[]) => resultatPublie(id, publication(revision, resultats), LIMITES, sha);

const chemins = (v: unknown, base = ""): string[] => Array.isArray(v) ? v.flatMap((x) => chemins(x, base))
  : v && typeof v === "object" ? Object.entries(v).flatMap(([k, x]) => [base + k, ...chemins(x, `${base}${k}.`)]) : [];

describe("QA-29 · contenu envoyé par Studio 05", () => {
  it("n'envoie que les champs de la liste blanche, et tous", () => {
    const r = envoi("12", 2, [mesure("carte-1", ratio(398)), mesure("carte-2", null)]);
    expect(r.format).toBe(FORMAT_RESULTAT_PUBLIE);
    // Un champ ajouté au contrat ou recopié de la publication fait échouer cet essai : le juger avant de l'admettre.
    expect([...new Set(chemins(r))].sort()).toEqual([...CHAMPS_ENVOYES].sort());
    expect(CHAMPS_ENVOYES).toHaveLength(19);
  });

  it("ne laisse partir aucun nom, titre, période, identifiant de couche ni texte de l'auteur", () => {
    const r = envoi("12", 2, [mesure("carte-SECRET", ratio(398), {
      periode: "Relevé SECRET", limites: [...LIMITES, "Limite SECRET"], titreSECRET: "SECRET", projection: "SECRET",
      valeurs: [...ratio(398), { grandeur: "SECRET", valeur: 1, unite: "SECRET" }],
    })]);
    expect(JSON.stringify(r)).not.toMatch(/SECRET|secrete|EPSG|carte/);
    expect(r.mesures[0]).toMatchObject({ rang: 1, limites: LIMITES, limitesNonReprises: 1 });
    expect(r.mesures[0]!.valeurs).toHaveLength(4);
  });

  it("garde une mesure illisible ou d'une méthode inconnue, non évaluée", () => {
    const r = envoi("12", 2, [mesure("a", null), mesure("b", ratio(1), { methode: { id: "autre", revision: "9" } })]);
    expect(r.mesures.map((m) => [m.rang, m.valeurs, m.methode?.id ?? null])).toEqual([[1, null, "emprise-couche-sur-perimetre"], [2, null, null]]);
    for (const m of r.mesures) expect(quantiteRecue(r, m.cle, "numerateur")).toBeNull();
  });

  it("n'a aucune mesure quand la publication n'en fige pas", () => {
    expect(resultatPublie("1", { ...publication(1, []), rapport: { ...publication(1, []).rapport, resultats: undefined } } as never, LIMITES, sha).mesures).toEqual([]);
  });

  it("retrouve la même mesure après l'ajout d'une carte avant elle", () => {
    const [avant] = envoi("12", 2, [mesure("x", ratio(398))]).mesures;
    const apres = envoi("13", 3, [mesure("neuve", ratio(5)), mesure("x", ratio(412))]).mesures;
    expect(apres.find((m) => m.cle === avant!.cle)?.rang).toBe(2);
  });
});

const hyp = (valeur: number, unite: string) => ({ etat: "hypothese" as const, valeur, unite, justification: "Recette", auteur: "u" });
const manquante = { etat: "manquante" as const, motif: "À saisir" };
const poste = (id: string, valorisation: PosteEconomique["valorisation"]): PosteEconomique =>
  ({ id, libelle: id, categorie: "investissement", valorisation, couverture: { relation: "autonome" } });
const scenario: ScenarioEconomique = {
  id: "A", nom: "A", revision: 1, programme: null, hypotheses: [], postes: [
    poste("surface", { mode: "unitaire", quantite: manquante, prixUnitaire: hyp(3, "XTS/m2") }),
    poste("volume", { mode: "unitaire", quantite: hyp(2, "m3"), prixUnitaire: manquante }),
    poste("forfait", { mode: "forfait", montant: hyp(100, "XTS") }),
    poste("libre", { mode: "unitaire", quantite: manquante, prixUnitaire: manquante }),
  ],
};

describe("QA-29 · reprise dans un poste de Studio 06", () => {
  const r2 = envoi("12", 2, [mesure("x", ratio(398)), mesure("vide", null)]);
  const [x, vide] = r2.mesures;
  const reprise = (id: string, cle = x!.cle, r: ResultatPublie = r2) => reprendreMesure(scenario, id, r, cle, "numerateur");
  const adoptee = () => { const a = reprise("surface"); if (!a.ok) throw new Error(a.refus); return a.scenario; };

  it("entre calculée, avec sa méthode et son origine ; le prix ne change pas et le montant suit", () => {
    const s = adoptee();
    const p = s.postes[0]!;
    expect(s.revision).toBe(2);
    expect(p.valorisation).toEqual({ mode: "unitaire", prixUnitaire: hyp(3, "XTS/m2"),
      quantite: { etat: "calculee", valeur: 398, unite: "m2", methode: "studio05.emprise-couche-sur-perimetre/1" } });
    expect(p.mesure).toEqual({ origine: "studio05.publication", publication: r2.publication, mesure: { cle: x!.cle, rang: 1 }, grandeur: "numerateur" });
    expect(PosteEconomiqueSchema.parse(p)).toEqual(p);
    expect(scenario.postes[0]!.mesure).toBeUndefined();
    const etude = { format: FORMAT_ETUDE_ECONOMIQUE, conventions: { devise: "XTS" }, sources: [], scenarios: [s] } as unknown as EtudeEconomique;
    expect(valoriserScenario(etude, "A")!.lignes[0]).toMatchObject({ etat: "valorise", montant: 1194 });
  });

  it("refuse un forfait, une autre unité, une mesure non évaluée ou inconnue ; rien n'est converti", () => {
    expect(["forfait", "volume", "absent"].map((id) => reprise(id))).toEqual([
      { ok: false, refus: "poste-forfaitaire" }, { ok: false, refus: "unite-differente" }, { ok: false, refus: "poste-inconnu" }]);
    expect(reprise("surface", vide!.cle)).toEqual({ ok: false, refus: "mesure-non-evaluee" });
    expect(reprise("surface", "0".repeat(32))).toEqual({ ok: false, refus: "mesure-inconnue" });
    expect(reprise("libre").ok).toBe(true);
  });

  it("reçoit la mesure sous les deux écritures d'une même unité, donne un montant et ne réécrit rien", () => {
    const montant = (p: PosteEconomique) => valoriserScenario({ format: FORMAT_ETUDE_ECONOMIQUE, conventions: { devise: "XTS" }, sources: [],
      scenarios: [{ ...scenario, postes: [p] }] } as unknown as EtudeEconomique, "A")!.lignes[0];
    const recevoir = (prix: string) => reprendreMesure({ ...scenario, postes: [poste("p", { mode: "unitaire", quantite: manquante, prixUnitaire: hyp(3, prix) })] },
      "p", r2, x!.cle, "numerateur");
    const lue = recevoir("XTS/m²");
    if (!lue.ok) throw new Error(lue.refus);
    expect(lue.scenario.postes[0]!.valorisation).toMatchObject({ quantite: { unite: "m2" }, prixUnitaire: { unite: "XTS/m²" } });
    expect(montant(lue.scenario.postes[0]!)).toMatchObject({ etat: "valorise", montant: 1194 });
    for (const [q, prix] of [["m²", "XTS/m2"], ["m2", "XTS/m²"], ["m³", "XTS/m3"]] as const)
      expect(montant(poste("p", { mode: "unitaire", quantite: hyp(2, q), prixUnitaire: hyp(3, prix) }))).toMatchObject({ etat: "valorise", montant: 6 });
    expect(recevoir("XTS/m³")).toEqual({ ok: false, refus: "unite-differente" });
    expect(montant(poste("p", { mode: "unitaire", quantite: hyp(2, "m²"), prixUnitaire: hyp(3, "XTS/m³") }))).toMatchObject({ etat: "non-valorise", motif: "unites-incompatibles" });
  });

  it("propose une révision plus récente sans rien changer, et dit la source retirée", () => {
    const p = adoptee().postes[0]!;
    const recue = (r: ResultatPublie, lisible = true) => ({ publication: { etude: "7", id: r.publication.id }, resultat: lisible ? r : null });
    const r3 = envoi("103", 3, [mesure("neuve", ratio(5)), mesure("x", ratio(412))]);
    expect(situationMesure(p, [recue(r2)])).toEqual({ etat: "a-jour" });
    expect(situationMesure(p, [recue(r2), recue(r3)])).toMatchObject({ etat: "a-mettre-a-jour", nature: "modifiee", avant: { valeur: 398 }, apres: { valeur: 412 } });
    expect(situationMesure(p, [recue(r2), recue(envoi("103", 3, [mesure("x", ratio(398))]))])).toMatchObject({ nature: "inchangee" });
    expect(situationMesure(p, [recue(r2), recue(envoi("103", 3, [mesure("autre", ratio(1))]))])).toEqual({ etat: "absente-de-la-revision", revision: 3 });
    expect(situationMesure(p, [recue(r2, false)])).toEqual({ etat: "source-retiree" });
    expect(situationMesure(p, [])).toEqual({ etat: "source-retiree" });
    // Une autre étude de site n'est jamais proposée à ce poste.
    expect(situationMesure(p, [recue(r2), { publication: { etude: "8", id: "200" }, resultat: r3 }])).toEqual({ etat: "a-jour" });
    expect(p.valorisation).toMatchObject({ quantite: { valeur: 398 } });
    expect(situationMesure(scenario.postes[0]!, [recue(r2)])).toBeNull();
  });

  it("signale un lien gardé sur une quantité saisie ou un forfait", () => {
    const lien = adoptee().postes[0]!.mesure!;
    expect(liensMesureIncoherents([adoptee()])).toEqual([]);
    expect(liensMesureIncoherents([{ ...scenario, postes: [{ ...scenario.postes[1]!, mesure: lien }, { ...scenario.postes[2]!, mesure: lien }] }]))
      .toEqual([{ scenario: "A", poste: "volume" }, { scenario: "A", poste: "forfait" }]);
    expect(LienMesureSchema.safeParse({ ...lien, couche: "nom" }).success).toBe(false);
  });
});
