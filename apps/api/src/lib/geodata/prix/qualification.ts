/** G02. Le registre fixe le produit et l'édition couverte. Une fiche d'agrégats
 * n'accorde aucun droit sur les observations de ses fournisseurs. */
import { createHash } from "node:crypto";
import { estDateIso, lireDroits, USAGES, type DroitsVersion, type Usage } from "@parcours/geodata-model";
import type { Executeur } from "../archive-fichiers.js";

export interface PreuvePrix {
  cle: string;
  statut: string;
  produit: string;
  fiche_geodata: string | null;
  empreinte_registre: string | null;
  registre: Buffer | null;
  fiche: Buffer | null;
  jour: string;
}

const empreinte = (b: Buffer) => createHash("sha256").update(b).digest("hex");
const texte = (x: unknown): x is string => typeof x === "string" && x.trim().length > 0;
const autorise = (s: unknown) => s === "active" || s === "autorisee";

function objet(x: unknown): Record<string, unknown> | null {
  return x && typeof x === "object" && !Array.isArray(x) ? x as Record<string, unknown> : null;
}

function document(b: Buffer) {
  try { return objet(JSON.parse(b.toString("utf8"))); } catch { return null; }
}

export type QualificationPrix =
  | { ok: false; motif: "statut" | "registre" | "revue" | "produit" | "fiche" | "licence" }
  | { ok: true; droits: DroitsVersion; edition: string; attribution: string; licence: string; dossier: string; revueAvant: string };

/** Le jour de revue est une limite exclusive. Aucun repli sur une autre édition. */
export function qualifierPrix(p: PreuvePrix, produit: string, edition?: string): QualificationPrix {
  if (!autorise(p.statut)) return { ok: false, motif: "statut" };
  if (!p.registre || empreinte(p.registre) !== p.empreinte_registre) return { ok: false, motif: "registre" };
  const r = document(p.registre);
  if (!r || !Array.isArray(r.sources) || !texte(r.dossier)) return { ok: false, motif: "registre" };
  if (!estDateIso(p.jour) || !estDateIso(r.revueLe) || !estDateIso(r.revueAvant)
    || p.jour < r.revueLe || p.jour >= r.revueAvant) return { ok: false, motif: "revue" };
  const lignes = r.sources.filter((s: unknown) => objet(s)?.cle === p.cle);
  const s = objet(lignes[0]);
  if (!s || lignes.length !== 1 || s.produit !== produit || p.produit !== produit) return { ok: false, motif: "produit" };
  if (!autorise(s.statut)) return { ok: false, motif: "statut" };
  if (!texte(p.fiche_geodata) || s.ficheGeodata !== p.fiche_geodata || !p.fiche) return { ok: false, motif: "fiche" };
  const sha = empreinte(p.fiche);
  const f = document(p.fiche);
  if (s.empreinteFiche !== sha || (edition !== undefined && edition !== sha) || f?.cle !== p.fiche_geodata)
    return { ok: false, motif: "fiche" };
  const v = objet(f.version);
  if (!texte(s.licence) || !v || !texte(v.licence) || !texte(v.attribution)) return { ok: false, motif: "licence" };
  const droits = { ...lireDroits(v.droits) };
  if (s.restrictions !== undefined) {
    if (!Array.isArray(s.restrictions) || !s.restrictions.every(u => USAGES.includes(u))) return { ok: false, motif: "registre" };
    for (const u of USAGES) if (s.restrictions.includes(u)) droits[u] = "refuse";
  }
  return { ok: true, droits, edition: sha, attribution: v.attribution,
    licence: v.licence, dossier: r.dossier, revueAvant: r.revueAvant };
}

export function refusPrix(q: QualificationPrix, usages: readonly Usage[]) {
  if (!q.ok) return q.motif;
  return usages.find(u => q.droits[u] !== "autorise") ?? null;
}

/** Relire dans la transaction courante, y compris à chaque reprise SU-5. */
export async function preuvesPrix(ex: Executeur, cible: { cle: string } | { fiche: string }) {
  const parCle = "cle" in cible;
  return (await ex.query<PreuvePrix>(
    `SELECT p.cle, p.statut, p.produit, p.fiche_geodata, p.empreinte_registre,
       r.contenu AS registre, f.contenu AS fiche,
       to_char(statement_timestamp() AT TIME ZONE 'Europe/Zurich', 'YYYY-MM-DD') AS jour
     FROM geodata_prix_sources p
     LEFT JOIN geodata_fichiers r ON r.chemin = p.fichier_chemin AND r.role = 'prix'
       AND r.retire_le IS NULL AND r.empreinte = p.empreinte_registre
     LEFT JOIN geodata_fichiers f ON f.chemin = p.fiche_geodata || '.json' AND f.role = 'fiche'
       AND f.retire_le IS NULL AND f.empreinte = encode(sha256(f.contenu), 'hex')
     WHERE ${parCle ? "p.cle" : "p.fiche_geodata"} = $1`,
    [parCle ? cible.cle : cible.fiche],
  )).rows;
}
