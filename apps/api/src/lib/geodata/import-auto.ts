/**
 * Import automatique des données GeoData au démarrage de l'API (D-GD-23, D-GD-29) : la chaîne d'import
 * (`geodata-reference.js --archiver --fiche toutes …`) tourne en arrière-plan, l'API répond pendant ce temps :
 *   1. chaque fichier de données livré avec le code est copié tel quel en base (`geodata_fichiers`) ;
 *   2. chaque fiche qualifiée est préparée puis publiée si elle n'est pas déjà en base (même empreinte : rien n'est
 *      recréé), les retraits déclarés (`donnees/retraits-sources.json`) sont appliqués, le découpage territorial est écrit.
 * Sans réglage, tout est fait **par la livraison** (`--livraison`, aucun compte : l'interface et ses outils ne portent
 * aucune donnée, la base les reçoit toutes au premier démarrage). `GEODATA_IMPORT_AUTO_PAR=<courriel>` fait la même
 * chose au nom de ce compte GeoData (rôles « gestionnaire-donnees » et « responsable-publication »).
 * `GEODATA_IMPORT_AUTO=non` ne lance rien (recettes de la CI, tests). L'état est lu par `GET /version/donnees`.
 * Une seule instance importe à la fois (`--exclusif`, verrou consultatif de session dans la chaîne d'import, BD-8.1) ;
 * chaque fiche est ensuite importée et publiée en une transaction, sous un verrou par source.
 */
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { setPriority } from "node:os";
import { fileURLToPath } from "node:url";
import { accord } from "@parcours/geodata-model";

export interface EtatImportAuto {
  /** « incomplet » : la chaîne est allée au bout, mais au moins un chargement a été refusé ; `message` le nomme. */
  etat: "desactive" | "en-cours" | "termine" | "incomplet" | "echec";
  debut: string | null;
  fin: string | null;
  /** Bilan lisible : versions préparées, publiées, retirées, fiches déjà présentes ; ou motif de l'échec. */
  message: string | null;
}

let etat: EtatImportAuto = { etat: "desactive", debut: null, fin: null, message: "Import automatique non lancé." };

export const etatImportAuto = (): EtatImportAuto => ({ ...etat });

let enfantCourant: import("node:child_process").ChildProcess | null = null;

/** Arrêt de l'API (SIGTERM) : l'import en cours est arrêté avec elle, jamais laissé tourner seul. */
export function arreterImportAuto(): void {
  if (!enfantCourant || enfantCourant.exitCode !== null) return;
  etat = { ...etat, etat: "echec", fin: new Date().toISOString(), message: "Import interrompu par l'arrêt de l'API ; il reprend au prochain démarrage." };
  enfantCourant.kill("SIGTERM");
}

const COURRIEL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

/**
 * Ligne écrite par `geodata-reference.js --exclusif` quand une autre instance tient déjà le verrou de session de l'import
 * automatique (`pg_try_advisory_lock`, BD-8.1) ; même texte que `IMPORT_DEJA_EN_COURS` de la chaîne d'import (non
 * importée ici : ce module ne charge pas l'outil d'import).
 */
export const IMPORT_DEJA_EN_COURS = "Import automatique déjà en cours sur cette base (autre instance) : rien n'est fait.";

/** Bilan d'une sortie de `geodata-reference.js --fiche toutes` (lignes de journal de la chaîne d'import). */
export function bilanImport(sortie: string): string {
  // Verrou de l'import automatique pris par une autre instance (BD-8.1) : cette instance n'importe rien.
  if (sortie.includes(IMPORT_DEJA_EN_COURS)) return IMPORT_DEJA_EN_COURS;
  const n = (re: RegExp) => (sortie.match(re) ?? []).length;
  const archive = sortie.match(/^Archive des fichiers : .*$/m)?.[0];
  return `${archive ? `${archive} ` : ""}${accord(n(/^Version préparée/gm), "version préparée", "versions préparées")}, ${accord(n(/^Version \S+ publiée/gm), "publiée")}, ${accord(n(/^Retrait :/gm), "retirée")}, ${accord(n(/^Version déjà présente/gm), "fiche déjà en base", "fiches déjà en base")}.`;
}

/**
 * Chargements refusés sans arrêter la chaîne d'import (`geodata-reference.js` les écrit sur la sortie d'erreur : « Catalogue
 * du globe non chargé : motif »). `nom` va dans l'état public ; `motif`, qui peut citer un fichier, au journal seulement.
 */
export function chargementsRefuses(erreurs: string): { nom: string; motif: string }[] {
  return [...erreurs.matchAll(/^(\S.* non chargée?s?(?: \([^)\n]*\))?|Retrait refusé) : (.*)$/gm)].map(([, nom, motif]) => ({ nom: nom!, motif: motif! }));
}

export function lancerImportAuto(env: Record<string, string | undefined> = process.env, script = fileURLToPath(new URL("./geodata-reference.js", import.meta.url))): void {
  if (env["GEODATA_ENABLED"] === "false") return;
  if (env["GEODATA_IMPORT_AUTO"]?.trim() === "non") { etat = { etat: "desactive", debut: null, fin: null, message: "GEODATA_IMPORT_AUTO=non : import automatique désactivé." }; return; }
  const par = env["GEODATA_IMPORT_AUTO_PAR"]?.trim();
  const debut = new Date().toISOString();
  if (!existsSync(script)) { etat = { etat: "echec", debut, fin: debut, message: "Outil d'import absent de cette construction (geodata-reference.js)." }; return; }
  // Un réglage qui n'est pas une adresse de courriel (vide, texte d'exemple…) n'empêche jamais les données d'arriver en
  // base : il est ignoré, signalé dans la quittance, et la livraison fait l'import.
  const compte = par && COURRIEL.test(par) ? par : null;
  const note = par && !compte ? " GEODATA_IMPORT_AUTO_PAR ignoré (pas une adresse de courriel) : import par la livraison." : "";
  const acteur = compte ? ["--preparateur", compte, "--publier-par", compte] : ["--livraison"];
  // `--exclusif` : un seul import automatique à la fois sur la base (plusieurs instances, redéploiements qui se chevauchent).
  executer(script, ["--exclusif", "--archiver", "--fiche", "toutes", ...acteur], env, debut, `Archive des fichiers et import des fiches livrées en cours (${compte ? `par ${compte}` : "par la livraison"}).${note}`, note);
}

function executer(script: string, args: string[], env: Record<string, string | undefined>, debut: string, enCours: string, note = ""): void {
  etat = { etat: "en-cours", debut, fin: null, message: enCours };
  let sortie = "";
  let erreurs = "";
  let reste = "";
  const refus: { nom: string; motif: string }[] = [];
  const enfant = spawn(process.execPath, [script, ...args], { env: { ...process.env, ...env }, stdio: ["ignore", "pipe", "pipe"] });
  enfantCourant = enfant;
  // Travail de fond de plusieurs minutes : il passe après les demandes de l'API et les calculs des membres.
  if (enfant.pid !== undefined) try { setPriority(enfant.pid, 10); } catch { /* sans effet sur l'import */ }
  enfant.stdout.on("data", (b: Buffer) => { sortie += b.toString(); if (sortie.length > 2_000_000) sortie = sortie.slice(-1_000_000); });
  enfant.stderr.on("data", (b: Buffer) => { 
    erreurs = (erreurs + b.toString()).slice(-4000);
    // Les refus sont relevés au fil de l'eau : la fin seule des erreurs est gardée.
    const lignes = (reste + b.toString()).split("\n");
    reste = lignes.pop()!.slice(-4000);
    if (refus.length < 20) refus.push(...chargementsRefuses(lignes.join("\n")));
  });
  enfant.on("close", (code) => {
    if (enfantCourant === enfant) enfantCourant = null;
    if (etat.etat !== "en-cours") return; // interrompu par l'arrêt de l'API : état déjà consigné
    const fin = new Date().toISOString();
    refus.push(...chargementsRefuses(reste));
    const nommes = [...new Set(refus.map((r) => r.nom))];
    const bilan = bilanImport(sortie) + (nommes.length ? ` Refusé : ${nommes.join(", ")} ; motif au journal du serveur.` : "") + note;
    etat = code === 0
      ? { etat: refus.length ? "incomplet" : "termine", debut, fin, message: bilan }
      : { etat: "echec", debut, fin, message: `${bilan} Dernière erreur : ${erreurs.trim().split("\n").filter(Boolean).slice(-2).join(" ").slice(0, 600) || `code ${code}`}` };
    // eslint-disable-next-line no-console
    console.log(JSON.stringify({ level: code === 0 && !refus.length ? "info" : "error", message: "geodata_import_auto", etat: etat.etat, detail: etat.message, ...(refus.length ? { refus: refus.map((r) => `${r.nom} : ${r.motif.slice(0, 300)}`) } : {}) }));
  });
  enfant.on("error", (e) => { etat = { etat: "echec", debut, fin: new Date().toISOString(), message: `Lancement impossible : ${e.message}` }; });
}
