/**
 * GeoData Source, SRC-5b : données retenues du bloc 3 (concept Source V4.2, § 8.2). La sélection est une liste de
 * références versionnées conservée par espace personnel (`source-retenues-stockage.ts`) : une source documentaire du
 * registre, ou une couche publiée avec sa version. Aucune ressource, géométrie, série ni fichier n'est copié.
 *
 * Chaque lecture réévalue disponibilité, révision et droit : une version retirée, rendue inaccessible ou remplacée par une
 * version plus récente reste affichée avec son motif, jamais remplacée par une autre (INV-07). Retenir ou retirer ne
 * publie rien et ne lance aucune acquisition (SU-5 reste un geste distinct).
 */
import { lireDroits, type DroitsVersion, type LienRelief } from "@parcours/geodata-model";
import { espacePersonnel, requete, VERSION_CONSULTABLE, type Executeur } from "./acces.js";
import { liensReliefs } from "./versions-reliefs.js";
import { ecrireRetenuesSource, lireRetenuesSource } from "./source-retenues-stockage.js";

export type ReferenceRetenue =
  | { readonly type: "source"; readonly sourceId: string }
  | { readonly type: "couche"; readonly coucheId: string; readonly versionId: string };

export type EtatRetenue = "consultable" | "instruction" | "indisponible" | "obsolete" | "revoquee";

/** Motif de l'état, en code : l'interface en donne le libellé (français source, traduction dans en.json). */
export type MotifRetenue =
  | "source_documentaire"
  | "source_retiree"
  | "reference_introuvable"
  | "version_retiree"
  | "consultation_refusee"
  | "version_plus_recente";

export interface RetenueLue {
  readonly cle: string;
  readonly reference: ReferenceRetenue;
  readonly etat: EtatRetenue;
  readonly motif: MotifRetenue | null;
  /** Motif de retrait saisi à la publication de la version (donnée de la base, non traduite). */
  readonly motifRetrait: string | null;
  readonly titre: string | null;
  readonly fournisseur: string | null;
  readonly version: string | null;
  readonly territoire: string | null;
  readonly periode: string | null;
  readonly droits: DroitsVersion | null;
  readonly limites: string | null;
  /** Relief relié par un geste de publication (SRC-173), évalué à cette lecture ; `null` : aucun lien, rien n'est déduit. */
  readonly relief: LienRelief | null;
}

export const MAX_RETENUES = 50;
const IDENTIFIANT = /^[\p{L}\p{N}_.:-]{1,128}$/u;

export const cleReference = (r: ReferenceRetenue) =>
  r.type === "source" ? JSON.stringify(["source", r.sourceId]) : JSON.stringify(["couche", r.coucheId, r.versionId]);

const objet = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);
const identifiant = (x: unknown): x is string => typeof x === "string" && IDENTIFIANT.test(x);
const clesExactes = (o: Record<string, unknown>, cles: readonly string[]) =>
  Object.keys(o).length === cles.length && cles.every((k) => k in o);

/** Contrôle d'une sélection reçue : références complètes, champs connus seulement, sans doublon, bornée. */
export function lireSelection(x: unknown): { ok: true; valeur: ReferenceRetenue[] } | { ok: false; motif: string } {
  if (!Array.isArray(x)) return { ok: false, motif: "La sélection doit être une liste." };
  if (x.length > MAX_RETENUES) return { ok: false, motif: `Au plus ${MAX_RETENUES} données retenues.` };
  const vues = new Set<string>();
  const valeur: ReferenceRetenue[] = [];
  for (const r of x) {
    let ref: ReferenceRetenue;
    if (objet(r) && r["type"] === "source" && clesExactes(r, ["type", "sourceId"]) && identifiant(r["sourceId"])) {
      ref = { type: "source", sourceId: r["sourceId"] };
    } else if (objet(r) && r["type"] === "couche" && clesExactes(r, ["type", "coucheId", "versionId"]) &&
      identifiant(r["coucheId"]) && identifiant(r["versionId"])) {
      ref = { type: "couche", coucheId: r["coucheId"], versionId: r["versionId"] };
    } else return { ok: false, motif: "Référence retenue invalide." };
    const cle = cleReference(ref);
    if (vues.has(cle)) return { ok: false, motif: "Une donnée est retenue deux fois." };
    vues.add(cle);
    valeur.push(ref);
  }
  return { ok: true, valeur };
}

/** Lecture tolérante d'une sélection stockée : une entrée devenue illisible est ignorée plutôt que de bloquer le bloc. */
function selectionStockee(x: readonly unknown[]): ReferenceRetenue[] {
  return x.flatMap((r) => {
    const lu = lireSelection([r]);
    return lu.ok ? lu.valeur : [];
  });
}

/**
 * Fragments fixes (aucune valeur interpolée) : versions consultables de l'espace `$1`, couches `$2`. Recomposé à chaque
 * appel, comme `VERSION_CONSULTABLE`, qui lit la configuration des sources provisoires.
 */
const sqlCouchesRetenues = () => `SELECT c.id AS couche_id, c.version_id, c.titre, v.libelle, v.periode, v.droits, v.etat, v.motif_retrait,
       s.producteur, s.couverture,
       (v.espace_id IS NULL OR v.espace_id = $1) AS dans_portee,
       ${VERSION_CONSULTABLE("v", "$1")} AS consultable,
       EXISTS (SELECT 1 FROM geodata_versions vr WHERE vr.source_id = v.source_id AND vr.id <> v.id
                 AND ${VERSION_CONSULTABLE("vr", "$1")} AND vr.publiee_le > v.publiee_le) AS plus_recente
  FROM geodata_couches c JOIN geodata_versions v ON v.id = c.version_id JOIN geodata_sources s ON s.id = v.source_id
 WHERE c.id = ANY($2)`;

const texte = (x: unknown) => (typeof x === "string" && x.trim() ? x : null);

/** Réévalue chaque référence dans la portée de l'espace : état, motif et informations reçues de la base (le relief relié se lit à part). */
export async function resoudreRetenues(espaceId: string, refs: readonly ReferenceRetenue[], ex?: Executeur): Promise<Omit<RetenueLue, "relief">[]> {
  const idsSources = refs.flatMap((r) => (r.type === "source" ? [r.sourceId] : []));
  const idsCouches = refs.flatMap((r) => (r.type === "couche" ? [r.coucheId] : []));
  const sources = new Map((idsSources.length ? await requete(
    `SELECT id, producteur, jeu_ou_service, territoire_declare, droits, limites
       FROM geodata_registre_sources WHERE id = ANY($1) AND retire_le IS NULL`,
    [idsSources], ex) : []).map((s) => [String(s["id"]), s]));
  const couches = new Map((idsCouches.length ? await requete(sqlCouchesRetenues(), [espaceId, idsCouches], ex) : [])
    .map((c) => [String(c["couche_id"]), c]));

  const vide = { motifRetrait: null, titre: null, fournisseur: null, version: null, territoire: null, periode: null, droits: null, limites: null };
  return refs.map((reference): Omit<RetenueLue, "relief"> => {
    const cle = cleReference(reference);
    if (reference.type === "source") {
      const s = sources.get(reference.sourceId);
      if (!s) return { cle, reference, etat: "indisponible", motif: "source_retiree", ...vide };
      return {
        cle, reference, etat: "instruction", motif: "source_documentaire", ...vide,
        titre: texte(s["jeu_ou_service"]), fournisseur: texte(s["producteur"]), territoire: texte(s["territoire_declare"]),
        droits: lireDroits(s["droits"]), limites: texte(s["limites"]),
      };
    }
    const c = couches.get(reference.coucheId);
    // Hors portée ou rattachée à une autre version : rien n'est dit de la couche (aucune fuite d'un autre espace).
    if (!c || String(c["version_id"]) !== reference.versionId || !c["dans_portee"]) {
      return { cle, reference, etat: "indisponible", motif: "reference_introuvable", ...vide };
    }
    const lue = {
      motifRetrait: null, titre: texte(c["titre"]), fournisseur: texte(c["producteur"]), version: texte(c["libelle"]),
      territoire: texte(c["couverture"]), periode: texte(c["periode"]), droits: lireDroits(c["droits"]), limites: null,
    };
    if (c["etat"] !== "publiee") return { cle, reference, etat: "indisponible", motif: "version_retiree", ...lue, motifRetrait: texte(c["motif_retrait"]) };
    if (!c["consultable"]) return { cle, reference, etat: "revoquee", motif: "consultation_refusee", ...lue };
    if (c["plus_recente"]) return { cle, reference, etat: "obsolete", motif: "version_plus_recente", ...lue };
    return { cle, reference, etat: "consultable", motif: null, ...lue };
  });
}

/** Retenues de Source avec le relief relié à chaque version de couche ; rien n'est dit d'une référence introuvable. */
async function resoudreAvecReliefs(espaceId: string, refs: readonly ReferenceRetenue[], ex?: Executeur): Promise<RetenueLue[]> {
  const lues = await resoudreRetenues(espaceId, refs, ex);
  const versionLue = (r: (typeof lues)[number]) => (r.reference.type === "couche" && r.motif !== "reference_introuvable" ? r.reference.versionId : null);
  const reliefs = await liensReliefs(lues.flatMap((r) => versionLue(r) ?? []), espaceId, ex);
  return lues.map((r) => ({ ...r, relief: reliefs.get(versionLue(r) ?? "") ?? null }));
}

export async function lireRetenues(utilisateurId: string, ex?: Executeur): Promise<{ revision: number; retenues: RetenueLue[] }> {
  const espace = await espacePersonnel(utilisateurId, ex);
  const stockee = await lireRetenuesSource(utilisateurId, ex);
  return { revision: stockee.revision, retenues: await resoudreAvecReliefs(espace.id, selectionStockee(stockee.selection), ex) };
}

export type ResultatEcriture =
  | { etat: "ecrite"; revision: number; retenues: RetenueLue[] }
  | { etat: "conflit"; revision: number }
  | { etat: "refusee"; cles: string[] };

/**
 * Remplace la sélection à la révision attendue. Une référence nouvelle doit être retenable maintenant (source documentaire
 * du registre courant ou version consultable) ; une référence déjà retenue est conservée même devenue indisponible, pour
 * que son motif reste affiché jusqu'au retrait explicite.
 */
export async function ecrireRetenues(utilisateurId: string, revision: number, selection: readonly ReferenceRetenue[], ex?: Executeur): Promise<ResultatEcriture> {
  const espace = await espacePersonnel(utilisateurId, ex);
  const actuelle = await lireRetenuesSource(utilisateurId, ex);
  if (actuelle.revision !== revision) return { etat: "conflit", revision: actuelle.revision };
  const dejaRetenues = new Set(selectionStockee(actuelle.selection).map(cleReference));
  const nouvelles = selection.filter((r) => !dejaRetenues.has(cleReference(r)));
  const refusees = (await resoudreRetenues(espace.id, nouvelles, ex))
    .filter((l) => l.etat !== "consultable" && l.etat !== "instruction" && l.etat !== "obsolete").map((l) => l.cle);
  if (refusees.length) return { etat: "refusee", cles: refusees };
  const ecrite = await ecrireRetenuesSource(utilisateurId, revision, selection, ex);
  if (!ecrite) return { etat: "conflit", revision: (await lireRetenuesSource(utilisateurId, ex)).revision };
  return { etat: "ecrite", revision: ecrite.revision, retenues: await resoudreAvecReliefs(espace.id, selectionStockee(ecrite.selection), ex) };
}
