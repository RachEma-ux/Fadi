import type { ModeleAtelier } from "../modele.js";
import { importerModeleNatif, type JeuNatif } from "./natif.js";

import { lireIdentifiantNatif, lireNombreNatif, lireObjetNatif } from "./qualification-champs.js";
import { evaluerMursNatifs, lireLignesMursEtBaies, type RapportMursQualifies } from "./qualification-murs.js";

import { evaluerBaiesNatives, modeleTemoinBaies, type RapportBaiesQualifiees } from "./qualification-baies.js";

type MotifNiveau = "source-absente-ou-contradictoire" | "listes-absentes" | "identifiant-invalide" | "identifiant-duplique"
  | "niveau-sans-correspondance" | "identifiant-du-plan-divergent" | "altitude-non-declaree" | "altitude-divergente";

export interface RapportNiveauxQualifies {
  source: number;
  plans: number;
  apparies: number;
  motifs: Partial<Record<MotifNiveau, number>>;
  studio: "documents-par-niveau-source";
  planche: "NE";
  acceptationP118: "NE";
}

type ImportNatif = ReturnType<typeof importerModeleNatif>;
export type ImportNatifQualifie =
  | { etat: "refuse"; niveaux: RapportNiveauxQualifies }
  | { etat: "importe"; niveaux: RapportNiveauxQualifies; murs: RapportMursQualifies; baies: RapportBaiesQualifiees; import: ImportNatif; modeleTemoinIfc: ModeleAtelier };

/**
 * Point d'entrée opt-in de qualification. Les motifs sont agrégés, jamais les identités, cotes ou coordonnées.
 * Les deux listes ont des rôles distincts : la référence unique de source porte la liste de niveaux,
 * floorDesign porte la vue par niveau. Le rapprochement exige leurs identifiants exacts et leurs altitudes déclarées.
 * Rien n'est écrit ; le chemin historique et ses archives ne sont pas modifiés.
 */
export function importerModeleNatifQualifie(jeu: JeuNatif): ImportNatifQualifie {
  const sourceId = lireIdentifiantNatif(jeu.nativeId ?? jeu.registry?.id);
  const registre = jeu.registry?.id;
  const domaines = lireObjetNatif(jeu.domains);
  const source = domaines?.["levels"];
  const plans = lireObjetNatif(lireObjetNatif(domaines?.["floorDesign"])?.["levels"]);
  const motifs: RapportNiveauxQualifies["motifs"] = {};
  const ajouter = (motif: MotifNiveau) => { motifs[motif] = (motifs[motif] ?? 0) + 1; };
  const rapport: RapportNiveauxQualifies = {
    source: Array.isArray(source) ? source.length : 0, plans: plans ? Object.keys(plans).length : 0,
    apparies: 0, motifs, studio: "documents-par-niveau-source", planche: "NE", acceptationP118: "NE",
  };
  if (sourceId === null || (registre !== undefined && registre !== sourceId)) ajouter("source-absente-ou-contradictoire");
  if (!Array.isArray(source) || source.length === 0 || !plans || rapport.plans === 0) {
    ajouter("listes-absentes");
    return { etat: "refuse", niveaux: rapport };
  }

  const comptes = new Map<string, number>();
  for (const brut of source) {
    const id = lireIdentifiantNatif(lireObjetNatif(brut)?.["id"]);
    if (id === null) ajouter("identifiant-invalide");
    else comptes.set(id, (comptes.get(id) ?? 0) + 1);
  }
  for (const brut of source) {
    const niveau = lireObjetNatif(brut);
    const id = lireIdentifiantNatif(niveau?.["id"]);
    if (id === null) continue;
    if (comptes.get(id) !== 1) { ajouter("identifiant-duplique"); continue; }
    const plan = Object.hasOwn(plans, id) ? lireObjetNatif(plans[id]) : null;
    if (!plan) { ajouter("niveau-sans-correspondance"); continue; }
    if (plan["id"] !== id) { ajouter("identifiant-du-plan-divergent"); continue; }
    const altitude = lireNombreNatif(niveau?.["elevation"]);
    const altitudePlan = lireNombreNatif(plan["elevation"]);
    if (altitude === null || altitudePlan === null) { ajouter("altitude-non-declaree"); continue; }
    if (altitude !== altitudePlan) { ajouter("altitude-divergente"); continue; }
    rapport.apparies++;
  }
  for (const id of Object.keys(plans)) if (!comptes.has(id)) ajouter("niveau-sans-correspondance");
  if (Object.keys(motifs).length) return { etat: "refuse", niveaux: rapport };
  const importe = importerModeleNatif(jeu);
  const lignes = lireLignesMursEtBaies(jeu.domains);
  const murs = evaluerMursNatifs(lignes, importe.modele);
  const baies = evaluerBaiesNatives(lignes, importe.modele, murs.geometries);
  return { etat: "importe", niveaux: rapport, murs: murs.rapport, baies: baies.rapport, import: importe,
    modeleTemoinIfc: modeleTemoinBaies(importe.modele, baies.admissibles) };
}
