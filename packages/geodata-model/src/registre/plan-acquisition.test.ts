import { describe, expect, it } from "vitest";
import { capacitesDe, USAGES, type EtatDroit, type Usage } from "../index.js";
import {
  ACTIONS_PLAN, ETATS_PLAN, FICHE_ABSENTE, LIMITES_PLAN, appelExterne, budgetDepasse, conditionsActivees, droitsComplets, evaluerPlan, expiree,
  formeDuPlan, libelleMotifPlan, lireDemandePlan, lireSaisieActivation, modalitesAdaptateur, motifsActivation, planEvictionHybride, stockagePour,
  transitionPlan, type ActivationSource, type DemandePlan, type FicheApprouvee,
} from "./plan-acquisition.js";
import type { ConditionsSource } from "./acquisition.js";

const tous = (e: EtatDroit) => Object.fromEntries(USAGES.map((u) => [u, e])) as Record<Usage, EtatDroit>;
const REGISTRE: ConditionsSource = { sourceActive: false, versionId: null, connecteurVerifie: false, couvertureVerifiee: false, qualiteVerifiee: false, droits: {} };
const FICHE: FicheApprouvee = { trouvee: true, versionRef: "terrain:jeu-essai@" + "a".repeat(64), methode: "telechargement", droits: tous("autorise") };
const ACTIVATION: ActivationSource = { versionRef: FICHE.versionRef!, droits: FICHE.droits, qualiteEvaluee: true };
const ACTIVE = conditionsActivees(REGISTRE, ACTIVATION);
const DEMANDE: DemandePlan = {
  sourceId: "MA-ESSAI", cible: { type: "terrain", fiche: "jeu-essai" }, modalite: "permanent", aLaDemande: false, portee: "commune", usage: "consultation",
  budget: { octets: 1_000_000, requetes: 10 }, dureeCacheSecondes: null, versionVisee: null,
};

describe("SU-5 — machine d'états du plan", () => {
  it("chemin nominal : brouillon → autorisé → en cours → terminé", () => {
    expect(transitionPlan("brouillon", "evaluer", true)).toEqual({ ok: true, etat: "brouillon" });
    expect(transitionPlan("brouillon", "autoriser", true)).toEqual({ ok: true, etat: "autorise" });
    expect(transitionPlan("autorise", "lancer", true)).toEqual({ ok: true, etat: "en-cours" });
    expect(transitionPlan("en-cours", "terminer", true)).toEqual({ ok: true, etat: "termine" });
  });
  it("conditions qui ne tiennent plus au moment d'agir : refusé ; un refus se réévalue", () => {
    expect(transitionPlan("brouillon", "evaluer", false)).toEqual({ ok: true, etat: "refuse" });
    expect(transitionPlan("brouillon", "autoriser", false)).toEqual({ ok: true, etat: "refuse" });
    expect(transitionPlan("autorise", "lancer", false)).toEqual({ ok: true, etat: "refuse" });
    expect(transitionPlan("refuse", "evaluer", true)).toEqual({ ok: true, etat: "brouillon" });
    expect(transitionPlan("refuse", "autoriser", true).ok).toBe(false);
  });
  it("échec, reprise idempotente, annulation ; états terminaux", () => {
    expect(transitionPlan("en-cours", "echouer", true)).toEqual({ ok: true, etat: "echoue" });
    expect(transitionPlan("echoue", "reprendre", true)).toEqual({ ok: true, etat: "en-cours" });
    expect(transitionPlan("echoue", "reprendre", false)).toEqual({ ok: true, etat: "refuse" });
    for (const e of ["brouillon", "refuse", "autorise", "en-cours", "echoue"] as const) expect(transitionPlan(e, "annuler", true)).toEqual({ ok: true, etat: "annule" });
    for (const e of ["termine", "annule"] as const) for (const a of ACTIONS_PLAN) expect(transitionPlan(e, a, true).ok).toBe(false);
  });
  it("aucune transition sautée : un brouillon ne se lance pas, un plan autorisé ne se termine pas", () => {
    expect(transitionPlan("brouillon", "lancer", true).ok).toBe(false);
    expect(transitionPlan("autorise", "terminer", true).ok).toBe(false);
    expect(transitionPlan("autorise", "autoriser", true).ok).toBe(false);
    expect(ETATS_PLAN).toHaveLength(7);
  });
});

describe("SU-5 — lecture de la demande", () => {
  const corps = { source: "MA-ESSAI", cible: { type: "terrain", fiche: "jeu-essai" }, modalite: "permanent", aLaDemande: false, budget: { octets: 10, requetes: 1 } };
  it("demande minimale : portée commune et consultation par défaut", () => {
    const r = lireDemandePlan(corps);
    expect(r).toMatchObject({ ok: true, demande: { portee: "commune", usage: "consultation", dureeCacheSecondes: null, versionVisee: null } });
  });
  it("aucune adresse, aucune géométrie, aucun champ inconnu", () => {
    for (const k of ["url", "adresse", "URL", "geometrie", "emprise", "bbox"]) expect(lireDemandePlan({ ...corps, [k]: "https://exemple.test/x.tif" })).toMatchObject({ ok: false, champ: k });
    expect(lireDemandePlan({ ...corps, pays: "MA" })).toMatchObject({ ok: true, demande: { pays: "MA" } });
    expect(lireDemandePlan({ ...corps, pays: "MA", unite: { code: "01", rang: 2 } }))
      .toMatchObject({ ok: true, demande: { pays: "MA", unite: { code: "01", rang: 2 } } });
    expect(lireDemandePlan({ ...corps, pays: "MA", unite: { code: "01", rang: -1 } }))
      .toMatchObject({ ok: false, champ: "unite" });
    expect(lireDemandePlan({ ...corps, pays: "Maroc" })).toMatchObject({ ok: false, champ: "pays" });
    expect(lireDemandePlan({ ...corps, autre: 1 })).toMatchObject({ ok: false, champ: "autre" });
    expect(lireDemandePlan({ ...corps, cible: { type: "terrain", fiche: "jeu-essai", url: "https://x" } })).toMatchObject({ ok: false, champ: "cible" });
    expect(lireDemandePlan({ ...corps, cible: { type: "terrain", fiche: "../etc/passwd" } })).toMatchObject({ ok: false, champ: "cible" });
    expect(lireDemandePlan({ ...corps, cible: { type: "terrain", fiche: "https://exemple.test" } })).toMatchObject({ ok: false, champ: "cible" });
  });
  it("budget entier, durée de cache réservée à l'hybride", () => {
    expect(lireDemandePlan({ ...corps, budget: { octets: 1.5, requetes: 1 } })).toMatchObject({ ok: false, champ: "budget" });
    expect(lireDemandePlan({ ...corps, budget: { octets: 1, requetes: 1, extra: 1 } })).toMatchObject({ ok: false, champ: "budget" });
    expect(lireDemandePlan({ ...corps, dureeCacheSecondes: 60 })).toMatchObject({ ok: false, champ: "dureeCacheSecondes" });
    expect(lireDemandePlan({ ...corps, modalite: "hybride", dureeCacheSecondes: 60 })).toMatchObject({ ok: true });
    expect(lireDemandePlan({ ...corps, usage: "revente" })).toMatchObject({ ok: false, champ: "usage" });
  });
});

describe("SU-5 — porte du plan (conditions réelles)", () => {
  it("source documentaire (registre seul) : tous les motifs, usage commercial compris ; jamais seulement le premier", () => {
    const v = evaluerPlan(REGISTRE, DEMANDE, FICHE);
    expect(v.admissible).toBe(false);
    expect(v.motifs).toEqual(expect.arrayContaining(["source", "version", "couverture", "qualite", "droit:consultation", "droit:stockage", "droit:commercial", "droit:telechargement"]));
    expect(v.droitsRequis).toContain("commercial");
  });
  it("source activée, fiche relue, budget valide : admissible ; stockage permanent = versions publiées", () => {
    expect(evaluerPlan(ACTIVE, DEMANDE, FICHE)).toEqual({ admissible: true, motifs: [], stockage: "versions-publiees", droitsRequis: ["consultation", "stockage", "commercial", "telechargement"] });
  });
  it("droit inconnu bloquant ; usage commercial toujours exigé", () => {
    const sansCommercial = conditionsActivees(REGISTRE, { ...ACTIVATION, droits: { ...tous("autorise"), commercial: "inconnu" } });
    expect(evaluerPlan(sansCommercial, DEMANDE, FICHE).motifs).toEqual(["droit:commercial"]);
    expect(formeDuPlan(DEMANDE).usageCommercial).toBe(true);
  });
  it("fiche modifiée depuis l'activation, ou version visée différente : motif version", () => {
    expect(evaluerPlan(ACTIVE, DEMANDE, { ...FICHE, versionRef: "terrain:jeu-essai@" + "b".repeat(64) }).motifs).toEqual(["version"]);
    expect(evaluerPlan(ACTIVE, { ...DEMANDE, versionVisee: "autre" }, FICHE).motifs).toEqual(["version"]);
    expect(evaluerPlan(ACTIVE, { ...DEMANDE, versionVisee: FICHE.versionRef }, FICHE).admissible).toBe(true);
  });
  it("fiche absente ; adaptateur absent pour la modalité", () => {
    expect(evaluerPlan(ACTIVE, DEMANDE, FICHE_ABSENTE).motifs).toContain("fiche");
    expect(evaluerPlan(ACTIVE, { ...DEMANDE, modalite: "distant" }, FICHE).motifs).toEqual(["adaptateur"]);
  });
  it("hybride : durée de cache obligatoire, bornée à 30 jours ; stockage = cache borné", () => {
    const distante: FicheApprouvee = { ...FICHE, methode: "distant" };
    const h: DemandePlan = { ...DEMANDE, modalite: "hybride", dureeCacheSecondes: 3600 };
    expect(evaluerPlan(ACTIVE, h, distante)).toMatchObject({ admissible: true, stockage: "cache-borne" });
    expect(evaluerPlan(ACTIVE, { ...h, dureeCacheSecondes: null }, distante).motifs).toEqual(["duree-cache"]);
    expect(evaluerPlan(ACTIVE, { ...h, dureeCacheSecondes: LIMITES_PLAN.dureeCacheMaxSecondes + 1 }, distante).motifs).toEqual(["duree-cache"]);
    expect(evaluerPlan(ACTIVE, h, FICHE).motifs).toEqual(["adaptateur"]);
  });
  it("distant sans copie (GWS-517) : une fiche distante seulement ; aucune exception aux droits", () => {
    const distante: FicheApprouvee = { ...FICHE, methode: "distant" };
    const s: DemandePlan = { ...DEMANDE, modalite: "distant" };
    expect(evaluerPlan(ACTIVE, s, distante)).toMatchObject({ admissible: true, stockage: "aucune-copie" });
    expect(evaluerPlan({ ...ACTIVE, droits: { ...ACTIVE.droits, consultation: "refuse" } }, s, distante).motifs).toEqual(["droit:consultation"]);
  });
  it("budget nul : motif budget", () => {
    expect(evaluerPlan(ACTIVE, { ...DEMANDE, budget: { octets: 0, requetes: 1 } }, FICHE).motifs).toEqual(["budget"]);
  });
  it("portée privée : confidentialité et portée (aucune requête externe paramétrée par une donnée privée)", () => {
    const v = evaluerPlan(ACTIVE, { ...DEMANDE, portee: "privee", aLaDemande: true }, FICHE);
    expect(v.motifs).toEqual(expect.arrayContaining(["confidentialite", "portee"]));
    expect(formeDuPlan({ ...DEMANDE, portee: "privee" }).divulgationAutorisee).toBe(false);
  });
  it("libellés en clair de chaque motif", () => {
    expect(libelleMotifPlan("adaptateur")).toMatch(/adaptateur/);
    expect(libelleMotifPlan("droit:commercial", { commercial: "Usage commercial" } as Record<Usage, string>)).toBe("Droit non autorisé : Usage commercial");
    expect(libelleMotifPlan("duree-cache")).toMatch(/30 jours/);
  });
});

describe("SU-5 — adaptateurs et stockage sélectif", () => {
  it("modalités par fiche", () => {
    expect(modalitesAdaptateur("terrain", "telechargement")).toEqual(["permanent"]);
    expect(modalitesAdaptateur("terrain", "fenetre")).toEqual(["permanent"]);
    expect(modalitesAdaptateur("terrain", "distant")).toEqual(["hybride", "distant"]);
    expect(modalitesAdaptateur("terrain", "depot")).toEqual([]);
    expect(modalitesAdaptateur("fiche-qualifiee", "livree")).toEqual(["permanent"]);
    expect(modalitesAdaptateur("fiche-qualifiee", "adresse")).toEqual([]);
  });
  it("stockage : permanent → versions publiées, hybride → cache borné, distant → aucune copie", () => {
    expect(stockagePour("permanent")).toBe("versions-publiees");
    expect(stockagePour("hybride")).toBe("cache-borne");
    expect(stockagePour("distant")).toBe("aucune-copie");
  });
  it("appel externe : jamais pour un fichier livré ni un dépôt", () => {
    expect(appelExterne("livree")).toBe(false);
    expect(appelExterne("depot")).toBe(false);
    expect(appelExterne("telechargement")).toBe(true);
    expect(appelExterne(null)).toBe(false);
  });
});

describe("SU-5 — activation d'une source", () => {
  const saisie = { cible: { type: "terrain", fiche: "jeu-essai" }, couverturePreuve: "Relevé du 4 décembre 2026", qualitePreuve: null, motif: "Recette SU-5" };
  it("saisie stricte : jamais de droits saisis ni d'adresse", () => {
    expect(lireSaisieActivation(saisie)).toMatchObject({ ok: true, saisie: { qualitePreuve: null } });
    expect(lireSaisieActivation({ ...saisie, droits: tous("autorise") })).toMatchObject({ ok: false, champ: "droits" });
    expect(lireSaisieActivation({ ...saisie, url: "https://x" })).toMatchObject({ ok: false, champ: "url" });
    expect(lireSaisieActivation({ ...saisie, couverturePreuve: "" })).toMatchObject({ ok: false, champ: "couverturePreuve" });
    expect(lireSaisieActivation({ ...saisie, motif: " " })).toMatchObject({ ok: false, champ: "motif" });
  });
  it("aucune activation sans fiche approuvée ; usage commercial exigé par la fiche", () => {
    expect(motifsActivation(FICHE_ABSENTE)).toEqual(["fiche"]);
    expect(motifsActivation(FICHE)).toEqual([]);
    expect(motifsActivation({ ...FICHE, droits: { consultation: "autorise" } })).toEqual(["commercial"]);
  });
  it("conditions : registre seul = source inactive ; activation = conditions vérifiées, qualité non évaluée bloquante", () => {
    expect(conditionsActivees({ ...REGISTRE, sourceActive: true }, null).sourceActive).toBe(false);
    const sansQualite = conditionsActivees(REGISTRE, { ...ACTIVATION, qualiteEvaluee: false });
    expect(evaluerPlan(sansQualite, DEMANDE, FICHE).motifs).toEqual(["qualite"]);
    expect(droitsComplets({ consultation: "autorise" }).commercial).toBe("inconnu");
  });
  it("capacités : le gestionnaire prépare, le responsable de publication active et autorise", () => {
    expect(capacitesDe(["gestionnaire-donnees"]).has("preparer-acquisition")).toBe(true);
    expect(capacitesDe(["gestionnaire-donnees"]).has("autoriser-acquisition")).toBe(false);
    expect(capacitesDe(["responsable-publication"]).has("autoriser-acquisition")).toBe(true);
    expect(capacitesDe(["administrateur"]).has("autoriser-acquisition")).toBe(false);
    expect(capacitesDe([]).has("preparer-acquisition")).toBe(false);
  });
});

describe("SU-5 — budget et cache hybride", () => {
  it("budget dépassé", () => {
    expect(budgetDepasse({ octets: 10, requetes: 2 }, { octets: 10, requetes: 2 })).toBeNull();
    expect(budgetDepasse({ octets: 10, requetes: 2 }, { octets: 11, requetes: 1 })).toMatch(/octets/);
    expect(budgetDepasse({ octets: 10, requetes: 2 }, { octets: 1, requetes: 3 })).toMatch(/requêtes/);
  });
  it("éviction : expirées d'abord, puis LRU jusqu'à la cible ; protégées jamais", () => {
    const e = [
      { cle: "a", taille: 10, utiliseLe: 100, ecritLe: 0 },
      { cle: "b", taille: 10, utiliseLe: 50, ecritLe: 900 },
      { cle: "c", taille: 10, utiliseLe: 60, ecritLe: 950 },
      { cle: "d", taille: 10, utiliseLe: 70, ecritLe: 0 },
    ];
    expect(planEvictionHybride(e, { quota: 100, cible: 90, ttlMs: 500, maintenant: 1000, protegees: new Set(["d"]) })).toEqual(["a"]);
    expect(planEvictionHybride(e, { quota: 15, cible: 10, ttlMs: 500, maintenant: 1000 })).toEqual(["a", "d", "b"]);
    expect(planEvictionHybride(e, { quota: 100, cible: 90, ttlMs: null, maintenant: 1000 })).toEqual([]);
    expect(expiree({ ecritLe: 500 }, 500, 1000)).toBe(true);
    expect(expiree({ ecritLe: 501 }, 500, 1000)).toBe(false);
  });
});
