import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { USAGES } from "../droits.js";
import {
  CORRESPONDANCE_POLITIQUES, MODALITES_DISPONIBILITE, PORTEES_DONNEE, correspondancePolitique, modalitesCandidates, porteeCandidate,
} from "./disponibilite.js";
import { diagnostiquerAcquisition, droitsRequis, evaluerAcquisition, libelleMotif, type ConditionsSource, type FormeAcquisition } from "./acquisition.js";
import { RegistreInvalide, conditionsDeSource, lireFiltresRegistre, lireRegistreSources, texteRechercheSource } from "./registre-sources.js";

const FICHIER = new URL("../../../../docs/geodata/sources/registre/registre-universel-v2.json", import.meta.url);

/** Registre synthétique minimal (aucune donnée réelle). */
const fixture = () => ({
  schema: "fadi-geodata/source-registry-seed/2",
  "légende_preuves": { D: "Documentée (synthétique)", C: "Candidate (synthétique)" },
  taxonomie: {
    domaines: { A: "Domaine A" }, familles: { A01: "Famille A01" },
    sous_familles: [
      { code: "A01.01", nom: "Sous-famille 1", famille: "A01", pistes_ordonnees: ["S2", "S1"] },
      { code: "A01.02", nom: "Sous-famille 2", famille: "A01", pistes_ordonnees: ["S1"] },
    ],
  },
  sources: [
    { id: "S1", producteur: "Producteur Été", jeu_ou_service: "J1", territoire_declare: "T", url_documentaire: null, niveau_preuve: "D", preuve: "P", acces: "A", formats: "F", licence_indicative: "L", limites: "L", statut: "x", verification_connecteur: "non_testee", couverture_effective: "inconnue", stockage_effectif: "inconnu", droits: { consultation: "inconnu" }, politique_candidate: ["Permanent", "Hybride"], taxonomie: ["A01.01", "A01.02"], autorisation_exploitation: false, champ_libre: 1 },
    { id: "S2", producteur: "P2", jeu_ou_service: "J2", territoire_declare: "T", niveau_preuve: "C", preuve: "P", acces: "A", formats: "F", licence_indicative: "L", limites: "L", statut: "x", verification_connecteur: "non_testee", couverture_effective: "inconnue", stockage_effectif: "inconnu", droits: {}, politique_candidate: ["Privé"], taxonomie: ["A01.01"], autorisation_exploitation: false },
  ] as Record<string, unknown>[],
  comptages: { entrees: 2, liens: 3 },
});

describe("registre universel des sources (SU-1)", () => {
  it("lit le registre synthétique : taxonomie, liens ordonnés, droits inconnus par défaut, objet brut conservé", () => {
    const r = lireRegistreSources(fixture());
    expect(r.domaines).toEqual([{ code: "A", nom: "Domaine A", ordre: 1 }]);
    expect(r.familles[0]).toMatchObject({ code: "A01", domaine: "A" });
    expect(r.liens).toEqual([{ sousFamille: "A01.01", source: "S2", ordre: 1 }, { sousFamille: "A01.01", source: "S1", ordre: 2 }, { sousFamille: "A01.02", source: "S1", ordre: 1 }]);
    expect(Object.values(r.sources[1]!.droits).every((d) => d === "inconnu")).toBe(true);
    expect(Object.keys(r.sources[0]!.droits)).toEqual([...USAGES]);
    expect(r.sources[0]!.brut["champ_libre"]).toBe(1);
    expect(r.niveauxPreuve.map((n) => n.code)).toEqual(["D", "C"]);
    expect(r.comptages).toMatchObject({ entrees: 2, liens: 3, niveauxPreuve: { D: 1, C: 1 } });
  });

  it("refuse une activation, un doublon, un lien inverse absent, un niveau hors légende, un droit inconnu, un comptage faux", () => {
    const cas: ((r: ReturnType<typeof fixture>) => void)[] = [
      (r) => { r.sources[0]!["autorisation_exploitation"] = true; },
      (r) => { delete r.sources[0]!["autorisation_exploitation"]; },
      (r) => { r.sources.push(r.sources[0]!); },
      (r) => { r.taxonomie.sous_familles[1]!.pistes_ordonnees = []; },
      (r) => { r.sources[1]!["taxonomie"] = ["A01.01", "A01.02"]; },
      (r) => { r.sources[0]!["niveau_preuve"] = "Z"; },
      (r) => { r.sources[0]!["droits"] = { diffusion: "autorise" }; },
      (r) => { r.sources[0]!["droits"] = { consultation: "oui" }; },
      (r) => { r.comptages.liens = 4; },
      (r) => { r.schema = "autre"; },
      (r) => { r.taxonomie.sous_familles[0]!.code = "B01.01"; },
    ];
    for (const muter of cas) { const r = fixture(); muter(r); expect(() => lireRegistreSources(r)).toThrow(RegistreInvalide); }
  });

  it("le registre livré est valide, documentaire seulement (aucune source activée, aucun droit autorisé)", () => {
    const r = lireRegistreSources(JSON.parse(readFileSync(FICHIER, "utf8")));
    expect(r.sources.length).toBeGreaterThan(0);
    expect(r.domaines.length).toBe(r.comptages.domaines);
    for (const s of r.sources) {
      expect(s.autorisationExploitation).toBe(false);
      expect(diagnostiquerAcquisition(conditionsDeSource(s), { usage: "consultation", modalite: "distant", aLaDemande: false, portee: "commune", divulgationAutorisee: false, usageCommercial: false })).toContain("source");
    }
    // Chaque valeur de politique du fichier a sa ligne dans la table de correspondance (aucune devinée).
    for (const s of r.sources) for (const p of s.politiqueCandidate) expect(correspondancePolitique(p), p).not.toBeNull();
  });

  it("E58 : licence lue ou motif écrit pour chaque référence documentaire ; millésime cité ou non évalué, jamais déduit", () => {
    const { sources } = JSON.parse(readFileSync(FICHIER, "utf8")) as { sources: Record<string, any>[] };
    for (const s of sources) {
      const e = s["revue_e58"], m = s["millesime"], id = s["id"] as string;
      if ("DRC".includes(s["niveau_preuve"])) expect(Boolean(s["preuve_licence_url"] ?? e?.motif), id).toBe(true);
      if (e?.licence === "lue") expect([e.url, Boolean(e.citation)], id).toEqual([s["preuve_licence_url"], true]);
      else if (e) expect(new Set(Object.values(s["droits"])), id).toEqual(new Set(["inconnu"]));
      expect(["affiche", "non_affiche", "non_evalue"], id).toContain(m?.etat);
      expect("valeur" in m, id).toBe(m.etat === "affiche");
      if (m.etat === "affiche") expect(Boolean(m.citation && m.url && m.lu_le), id).toBe(true);
    }
  });

  it("recherche normalisée et filtres contrôlés", () => {
    const r = lireRegistreSources(fixture());
    expect(texteRechercheSource(r.sources[0]!)).toContain("producteur ete");
    expect(lireFiltresRegistre({ domaine: "A", famille: "A01", "sous-famille": "A01.02", "niveau-preuve": "D", texte: "Été" })).toEqual({ ok: true, filtres: { domaine: "A", famille: "A01", sousFamille: "A01.02", niveauPreuve: "D", texte: "ete" } });
    expect(lireFiltresRegistre({ famille: "A1" })).toEqual({ ok: false, champ: "famille" });
    expect(lireFiltresRegistre({ texte: "x".repeat(121) })).toEqual({ ok: false, champ: "texte" });
    expect(lireFiltresRegistre({})).toEqual({ ok: true, filtres: {} });
  });
});

describe("modalités de disponibilité", () => {
  it("une seule énumération, combinable avec l'acquisition à la demande, et deux portées", () => {
    expect([...MODALITES_DISPONIBILITE]).toEqual(["permanent", "distant", "hybride"]);
    expect([...PORTEES_DONNEE]).toEqual(["commune", "privee"]);
  });
  it("correspondance documentée avec les valeurs du JSON, jamais devinée", () => {
    expect(CORRESPONDANCE_POLITIQUES.map((c) => c.valeur)).toEqual(["Permanent", "Hybride", "Distant", "Privé", "Calcul dérivé"]);
    expect(correspondancePolitique("Hybride")).toMatchObject({ modalite: "hybride", portee: "commune" });
    expect(correspondancePolitique("Privé")).toMatchObject({ modalite: null, portee: "privee" });
    expect(correspondancePolitique("Inconnue")).toBeNull();
    expect(modalitesCandidates(["Permanent", "Privé", "Hybride", "Permanent"])).toEqual(["permanent", "hybride"]);
    expect(porteeCandidate(["Permanent", "Privé"])).toBe("privee");
    expect(porteeCandidate(["Calcul dérivé"])).toBeNull();
  });
});

describe("porte d'acquisition", () => {
  const tous = Object.fromEntries(USAGES.map((u) => [u, "autorise"])) as ConditionsSource["droits"];
  const ok: ConditionsSource = { sourceActive: true, versionId: "V-SYNTH", connecteurVerifie: true, couvertureVerifiee: true, qualiteVerifiee: true, droits: tous };
  const forme: FormeAcquisition = { usage: "calcul", modalite: "hybride", aLaDemande: true, portee: "commune", divulgationAutorisee: false, usageCommercial: false };
  const plan = { maxOctets: 1024, maxRequetes: 2, dureeCacheSecondes: 60 };

  it("plan synthétique admissible", () => expect(evaluerAcquisition(ok, forme, plan)).toEqual({ autorise: true, motifs: [] }));
  it("source documentaire : tous les motifs, sans s'arrêter au premier", () => {
    const m = diagnostiquerAcquisition({ sourceActive: false, versionId: null, connecteurVerifie: false, couvertureVerifiee: false, qualiteVerifiee: false, droits: {} }, forme);
    expect(m).toEqual(["source", "version", "connecteur", "couverture", "qualite", "droit:consultation", "droit:stockage", "droit:calcul"]);
  });
  it("droits requis selon la modalité ; un droit inconnu bloque", () => {
    expect(droitsRequis({ ...forme, modalite: "permanent", usageCommercial: true })).toEqual(["consultation", "stockage", "calcul", "commercial", "telechargement"]);
    expect(droitsRequis({ ...forme, modalite: "distant", usage: "consultation" })).toEqual(["consultation"]);
    expect(diagnostiquerAcquisition({ ...ok, droits: { ...tous, stockage: "inconnu" } }, forme)).toEqual(["droit:stockage"]);
  });
  it("permanent sans demande ponctuelle n'exige pas de connecteur ; à la demande, si", () => {
    expect(diagnostiquerAcquisition({ ...ok, connecteurVerifie: false }, { ...forme, modalite: "permanent", aLaDemande: false })).toEqual([]);
    expect(diagnostiquerAcquisition({ ...ok, connecteurVerifie: false }, { ...forme, modalite: "permanent", aLaDemande: true })).toEqual(["connecteur"]);
  });
  it("donnée privée : transmission non autorisée, stockage commun refusé", () => {
    expect(diagnostiquerAcquisition(ok, { ...forme, portee: "privee" })).toEqual(["confidentialite"]);
    expect(diagnostiquerAcquisition(ok, { ...forme, portee: "privee", divulgationAutorisee: true, porteeStockage: "commune" })).toEqual(["portee"]);
    expect(diagnostiquerAcquisition(ok, { ...forme, porteeStockage: "privee" })).toEqual(["portee"]);
  });
  it("budget et durée de cache", () => {
    expect(evaluerAcquisition(ok, forme, { maxOctets: Infinity, maxRequetes: 1, dureeCacheSecondes: 0 }).motifs).toEqual(["budget", "duree-cache"]);
    expect(evaluerAcquisition(ok, { ...forme, modalite: "distant" }, { maxOctets: 1, maxRequetes: 1 }).motifs).toEqual([]);
  });
  it("libellés des motifs", () => {
    expect(libelleMotif("connecteur")).toBe("Connecteur non vérifié");
    expect(libelleMotif("droit:stockage", { stockage: "Stockage" } as never)).toBe("Droit non autorisé : Stockage");
  });
});
