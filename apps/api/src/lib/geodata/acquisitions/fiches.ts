/**
 * Fiches approuvées désignées par un plan d'acquisition (lot SU-5) : la liste fermée des fiches relues et versées au dépôt
 * (`docs/geodata/terrain/<nom>.json` et `docs/geodata/sources/<nom>.json`, copiées à côté du bundle). Une fiche est
 * désignée par son nom, jamais par un chemin ni une adresse ; l'adresse lue à l'exécution est **construite depuis la
 * fiche relue**, et la référence de version change dès que la fiche change (empreinte SHA-256 de son contenu).
 * Aucun réseau ici : seule la fiche est lue.
 */
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import {
  FICHE_ABSENTE, NOM_FICHE_APPROUVEE, adresseDistante, lireDroits, validerDeclarationTerrain,
  type CibleAcquisition, type DeclarationTerrain, type FicheApprouvee, type MethodeFiche,
} from "@parcours/geodata-model";
import { lireConnecteur, type Connecteur } from "./connecteurs.js";
import { dossierFiches as dossierFichesTerrain } from "../terrain/fiches.js";

export interface FicheResolue extends FicheApprouvee {
  readonly connecteur?: Connecteur;
  readonly prix?: boolean;
  readonly empreinteFiche: string | null;
  /** Nom de la source écrit dans la fiche relue ; absent : non évalué. */
  readonly titre?: string;
  /** Adresse construite depuis la fiche relue (`https://` seulement) ; null : aucune sortie réseau. */
  readonly adresse: string | null;
  /** Fiche de terrain validée (cible `terrain`), sinon null. */
  readonly declarationTerrain: DeclarationTerrain | null;
  /** Fichiers de données livrés avec une fiche qualifiée (chemins absolus), sinon vide. */
  readonly fichiersLivres: readonly string[];
}

export type Resolveur = (c: CibleAcquisition) => FicheResolue;

const ABSENTE: FicheResolue = Object.freeze({ ...FICHE_ABSENTE, empreinteFiche: null, adresse: null, declarationTerrain: null, fichiersLivres: Object.freeze([]) as readonly string[] });
const sha256 = (b: Uint8Array | string) => createHash("sha256").update(b).digest("hex");
const https = (u: unknown): string | null => (typeof u === "string" && /^https:\/\/[^\s]+$/.test(u) ? u : null);

/** Dossier des fiches qualifiées livrées (à côté du bundle, ou dans le dépôt en développement), ou null. */
export function dossierFichesQualifiees(): string | null {
  for (const base of ["./geodata-sources/", "../../../../../../docs/geodata/sources/"]) {
    const d = fileURLToPath(new URL(base, import.meta.url));
    if (existsSync(d)) return d;
  }
  return null;
}

function dossierTerrain(): string | null {
  try { return dossierFichesTerrain(); } catch { return null; }
}

/** Fiche de terrain livrée : méthode, adresse construite, droits, version. */
export function resoudreFicheTerrain(nom: string, dossier: string | null = dossierTerrain()): FicheResolue {
  if (!NOM_FICHE_APPROUVEE.test(nom) || !dossier) return ABSENTE;
  const chemin = join(dossier, `${nom}.json`);
  if (!existsSync(chemin)) return ABSENTE;
  const octets = readFileSync(chemin);
  let brut: unknown;
  try { brut = JSON.parse(octets.toString("utf8")); } catch { return ABSENTE; }
  const r = validerDeclarationTerrain(brut);
  if (!r.ok || r.declaration.cle !== nom) return ABSENTE;
  const d = r.declaration;
  const a = d.acquisition;
  const adresse = a.methode === "telechargement" || a.methode === "fenetre" ? https(a.url) : a.methode === "distant" ? https(adresseDistante(a, a.dalleReference)) : null;
  const empreinte = sha256(octets);
  return {
    trouvee: true, versionRef: `terrain:${nom}@${empreinte}`, methode: a.methode, droits: d.droits,
    empreinteFiche: empreinte, titre: d.titre, adresse, declarationTerrain: d, fichiersLivres: [],
  };
}

/**
 * Fiche qualifiée livrée (chaîne d'import) : `livree` quand ses fichiers de données sont livrés avec elle (aucun réseau),
 * `adresse` quand la chaîne téléchargerait `version.url`. Les fiches provisoires ne sont pas des cibles de plan.
 */
export function resoudreFicheQualifiee(nom: string, dossier: string | null = dossierFichesQualifiees()): FicheResolue {
  if (!NOM_FICHE_APPROUVEE.test(nom) || !dossier) return ABSENTE;
  const chemin = join(dossier, `${nom}.json`);
  if (!existsSync(chemin)) return ABSENTE;
  const octets = readFileSync(chemin);
  let fiche: Record<string, unknown>;
  try { fiche = JSON.parse(octets.toString("utf8")) as Record<string, unknown>; } catch { return ABSENTE; }
  const version = fiche["version"] as Record<string, unknown> | undefined;
  if (fiche["cle"] !== nom || !version || typeof version !== "object") return ABSENTE;
  // Tout fichier que la chaîne d'import lit compte dans le budget : données, tableau et annexes (douars, concepts,
  // tableau de bord, prix publiés).
  const annexes = version["annexes"] && typeof version["annexes"] === "object" ? Object.values(version["annexes"] as Record<string, unknown>) : [];
  const relatifs = [version["fichier"], (version["tableau"] as Record<string, unknown> | undefined)?.["fichier"],
    ...annexes.map((x) => (x && typeof x === "object" ? (x as Record<string, unknown>)["fichier"] : undefined))]
    .filter((f): f is string => typeof f === "string" && /^[A-Za-z0-9][A-Za-z0-9._/-]{0,200}$/.test(f) && !f.includes(".."));
  const livres = relatifs.map((f) => join(dossier, f));
  const toutLivre = typeof version["fichier"] === "string" && livres.every((f) => existsSync(f));
  let connecteur: Connecteur | undefined;
  if (version["connecteur"] !== undefined) {
    try { connecteur = lireConnecteur(version["connecteur"]); } catch { return ABSENTE; }
    if (version["url"] != null || toutLivre) return ABSENTE;
  }
  const methode: MethodeFiche | null = connecteur ? "connecteur" : toutLivre ? "livree" : https(version["url"]) ? "adresse" : null;
  const empreinte = sha256(octets);
  return {
    trouvee: true, versionRef: `fiche-qualifiee:${nom}@${empreinte}`, methode, droits: lireDroits(version["droits"]),
    ...(connecteur ? { connecteur } : {}),
    prix: fiche["theme"] === "prix-immobiliers" || Object.hasOwn(version["annexes"] ?? {}, "prixPublies"),
    ...(typeof fiche["titre"] === "string" && fiche["titre"].trim() ? { titre: fiche["titre"].trim() } : {}),
    empreinteFiche: empreinte, adresse: methode === "adresse" ? https(version["url"]) : null, declarationTerrain: null,
    fichiersLivres: toutLivre ? livres : [],
  };
}

/** Résolveur par défaut : la liste fermée des fiches livrées. */
export const resoudreFiche: Resolveur = (c) => (c.type === "terrain" ? resoudreFicheTerrain(c.fiche) : resoudreFicheQualifiee(c.fiche));
