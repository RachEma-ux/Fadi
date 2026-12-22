/**
 * Lecture d'une fiche de connecteur à la demande (`docs/geodata/sources/connecteurs/<cle>.json`, embarquée sous
 * `dist/geodata-sources/connecteurs/`) : octets lus à chaque appel, empreinte SHA-256 des octets, validation au schéma
 * du modèle (`validerFicheConnecteur`). Règle du 22.12.2026 (`docs/geodata/CONNECTEURS-A-LA-DEMANDE.md`) : aucune
 * valeur de repli ; fiche absente ou invalide = couche inactive, avec le motif. Aucune mise en cache : une fiche modifiée
 * vaut dès l'appel suivant, et les lectures passées gardent l'empreinte qui était en vigueur.
 */
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { validerFicheConnecteur, type LectureFicheConnecteur } from "@parcours/geodata-model";
import { dossierFichesQualifiees } from "./acquisitions/fiches.js";

const CLE = /^[a-z0-9][a-z0-9-]{1,79}$/;

export function lireFicheConnecteur(cle: string, dossier: string | null = dossierFichesQualifiees()): LectureFicheConnecteur {
  if (!CLE.test(cle)) return { etat: "absente", motif: `clé ${cle} invalide` };
  const chemin = dossier ? join(dossier, "connecteurs", `${cle}.json`) : null;
  if (!chemin || !existsSync(chemin)) return { etat: "absente", motif: `connecteurs/${cle}.json introuvable` };
  const octets = readFileSync(chemin);
  const empreinte = createHash("sha256").update(octets).digest("hex");
  let brut: unknown;
  try { brut = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(octets)); } catch { return { etat: "invalide", motif: "JSON illisible" }; }
  const v = validerFicheConnecteur(brut);
  if (!v.ok) return { etat: "invalide", motif: v.motif };
  if (v.fiche.cle !== cle) return { etat: "invalide", motif: `clé ${v.fiche.cle} différente du nom du fichier` };
  return { etat: "valide", fiche: v.fiche, empreinte };
}
