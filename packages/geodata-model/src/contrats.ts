/** G25. La référence v1 reste lisible séparément. L'enveloppe ne contient
 * ni mesures ni session Colorgram. Les empreintes contrôlent l'intégrité,
 * les droits courants restent à vérifier par le serveur avant utilisation. */
import { isHex, originalColorgramPalette, record, validatePalette } from "./colorgram/palette.js";
import { avecRoleEau, COLORGRAM_DEFAULT_PROFILE, resolvePalette } from "./colorgram/resolveur.js";
import { COLORGRAM_ROLES, type PaletteV1, type StyleApplique } from "./colorgram/types.js";
import { pointGeographique } from "./coordonnees.js";
import { QUALIFIEE } from "./qualification.js";
import { USAGES } from "./droits.js";
import { empreinteCanonique } from "./prix/hachage.js";
import { verifierEmpreinteReference, type ReferenceSiteGeoData, type RubriqueSite } from "./reference-site.js";

/** Format propre à l’enveloppe G25 : `geodata.reference-site/2` est la référence de site d’une étude Studio 05
 * (`reference-etude.ts`), une autre forme. Un même format ne désigne jamais deux contrats. */
export const FORMAT_ENVELOPPE_SITE = "geodata.enveloppe-site/1" as const;
/** Format du document K1 (GeoData vers Atelier et Planche) ; sa forme est relue par `contrat-geodata-k1.ts` (web). */
export const FORMAT_K1 = "geodata-vers-atelier-planche/1" as const;

export interface SourceReferencee {
  readonly rubrique: RubriqueSite;
  readonly versionId: string;
  readonly empreinteVersion: string;
  readonly sourceId: string | null;
  readonly qualification: "qualifiee" | "non-evaluee";
}

export interface EnveloppeSiteGeoData {
  readonly format: typeof FORMAT_ENVELOPPE_SITE;
  readonly reference: ReferenceSiteGeoData;
  readonly sources: readonly SourceReferencee[];
  readonly colorgram: { readonly etat: "non-evaluee" } | { readonly etat: "appliquee"; readonly style: StyleApplique };
  readonly empreinte: string;
}

type ResultatSite = { ok: true; enveloppe: EnveloppeSiteGeoData } | { ok: false; erreur: string };
const refus = (erreur: string): ResultatSite => ({ ok: false, erreur });
const texte = (v: unknown) => typeof v === "string" && v.trim().length > 0;
const rubriques: readonly RubriqueSite[] = ["unites", "indicateurs", "services", "prix", "grilles", "terrain"];

// La v1 est fermée. Ne pas relayer de champs métier ajoutés à une référence reçue.
const champs = (v: unknown, noms: readonly string[]) =>
  record(v) && Object.keys(v).every(cle => noms.includes(cle));

function entreeValide(e: ReferenceSiteGeoData["entree"]): boolean {
  if (!champs(e, ["nature", "repere", "crs", "point", "unite", "zoneId", "rayonM", "geometrie"])) return false;
  if (e.unite !== undefined && (!champs(e.unite, ["coucheId", "code"]) || !texte(e.unite.coucheId) || !texte(e.unite.code))) return false;
  if (e.zoneId !== undefined && !texte(e.zoneId)) return false;
  if (e.repere !== "geographic" || e.crs !== "EPSG:4326") return false;
  if (e.rayonM !== undefined && (!Number.isFinite(e.rayonM) || e.rayonM < 0)) return false;
  if (e.point !== undefined) {
    const { lon, lat } = e.point;
    const g = e.geometrie;
    if (!champs(e.point, ["lon", "lat"]) || !champs(g, ["type", "coordinates"])) return false;
    if (!pointGeographique(lon, lat) || g?.type !== "Point" || !Array.isArray(g.coordinates)
      || g.coordinates.length !== 2 || g.coordinates[0] !== lon || g.coordinates[1] !== lat) return false;
  } else if (e.geometrie !== null) return false;
  switch (e.nature) {
    case "point": return e.point !== undefined;
    case "zone": return texte(e.zoneId);
    case "unite": return texte(e.unite?.coucheId) && texte(e.unite?.code);
    default: return false;
  }
}

/** Une entrée par lecture, dans le même ordre. Ne jamais réintroduire les exclusions v1. */
function indexer(r: ReferenceSiteGeoData): SourceReferencee[] | null {
  if (!champs(r, ["format", "constitueeLe", "entree", "lectures", "exclusions", "empreinte"])) return null;
  if (!entreeValide(r.entree) || !Number.isFinite(Date.parse(r.constitueeLe))) return null;
  if (!r.exclusions.every(x => champs(x, ["rubrique", "versionId", "motif"]) && rubriques.includes(x.rubrique) && texte(x.motif)
    && (x.versionId === null || texte(x.versionId)))) return null;
  const sources: SourceReferencee[] = [];
  for (const ligne of r.lectures) {
    if (!champs(ligne, ["rubrique", "versionId", "empreinteVersion", "provenance", "methode", "parametres"])) return null;
    const { rubrique, versionId, empreinteVersion, provenance: p, methode, parametres } = ligne;
    const facultatifs = ["producteur", "periode", "publieeLe", "urlSource", "couvertureDeclaree", "precisionDeclaree"] as const;
    if (!champs(p, ["versionId", "libelle", "empreinte", "sourceId", "titre", "licence", "attribution",
      "qualification", "droits", "privee", ...facultatifs])
      || ![p.libelle, p.titre, p.licence, p.attribution].every(v => typeof v === "string")
      || !facultatifs.every(c => p[c] === null || typeof p[c] === "string")) return null;
    const attendus = rubrique === "terrain" ? { produit: "MNT" }
      : rubrique === "services" && r.entree.rayonM ? { rayonM: r.entree.rayonM } : {};
    if (empreinteCanonique(parametres) !== empreinteCanonique(attendus)) return null;
    if (!rubriques.includes(rubrique) || !texte(methode) || !record(parametres)
      || !texte(versionId) || !texte(empreinteVersion) || p.versionId !== versionId
      || p.empreinte !== empreinteVersion || p.privee !== false
      || (p.sourceId !== null && !texte(p.sourceId))
      || (p.qualification !== null && empreinteCanonique(p.qualification) !== empreinteCanonique(QUALIFIEE))
      || p.droits?.partage !== "autorise" || p.droits.export !== "autorise"
      || !champs(p.droits, USAGES) || !USAGES.every(u => ["autorise", "refuse", "inconnu"].includes(p.droits![u]))) return null;
    sources.push({ rubrique, versionId, empreinteVersion, sourceId: p.sourceId,
      qualification: p.qualification === null ? "non-evaluee" : "qualifiee" });
  }
  return sources;
}

function styleValide(style: StyleApplique): boolean {
  const origine = originalColorgramPalette();
  // Enveloppe d'avant le rôle Eau : contrôlée avec la couleur native de l'eau, et rendue telle quelle (même empreinte).
  const roles = avecRoleEau({ ...style.roles }, COLORGRAM_DEFAULT_PROFILE.roles.water) as StyleApplique["roles"];
  if (!COLORGRAM_ROLES.every(role => isHex(roles[role]))) return false;
  const colors = COLORGRAM_ROLES.map(role => ({
    id: origine.bindings[role]!, hex: roles[role], locked: false,
  }));
  return empreinteCanonique({ ...style, roles }) === empreinteCanonique(resolvePalette({ ...origine, colors }));
}

function assembler(reference: unknown, colorgram: EnveloppeSiteGeoData["colorgram"]): ResultatSite {
  const v1 = verifierEmpreinteReference(reference);
  if (!v1.ok) return v1;
  const sources = indexer(v1.reference);
  if (!sources) return refus("Référence de site incohérente ou source non transmissible.");
  const contenu = { format: FORMAT_ENVELOPPE_SITE, reference: v1.reference, sources, colorgram };
  return { ok: true, enveloppe: { ...contenu, empreinte: empreinteCanonique(contenu) } };
}

/** Le producteur fournit uniquement la palette appliquée et son autorisation explicite. */
export function constituerEnveloppeSite(reference: ReferenceSiteGeoData,
  rendu?: { readonly appliquee: PaletteV1; readonly transmissible: boolean }): ResultatSite {
  try {
    const copie = structuredClone(reference);
    if (rendu?.transmissible !== true) return assembler(copie, { etat: "non-evaluee" });
    const palette = validatePalette(rendu.appliquee);
    if (!palette.ok) return refus("Palette appliquée invalide.");
    return assembler(copie, { etat: "appliquee", style: resolvePalette(palette.value) });
  } catch {
    return refus("Référence de site illisible.");
  }
}

/** Reconstruire l'index SU depuis la v1 vérifiée, même si l'enveloppe a été recalculée. */
export function lireEnveloppeSite(valeur: unknown): ResultatSite {
  try {
    if (!record(valeur) || valeur["format"] !== FORMAT_ENVELOPPE_SITE) return refus("Format de site non pris en charge.");
    const { empreinte, ...contenu } = structuredClone(valeur);
    if (empreinteCanonique(contenu) !== empreinte) return refus("Empreinte de l’enveloppe invalide.");
    const cg = contenu["colorgram"] as EnveloppeSiteGeoData["colorgram"];
    let rendu: EnveloppeSiteGeoData["colorgram"];
    if (cg.etat === "non-evaluee") rendu = { etat: cg.etat };
    else if (cg.etat === "appliquee" && styleValide(cg.style)) rendu = { etat: cg.etat, style: cg.style };
    else return refus("Style Colorgram invalide.");
    const resultat = assembler(contenu["reference"], rendu);
    if (resultat.ok && resultat.enveloppe.empreinte !== empreinte) return refus("Index de sources ou présentation incohérents.");
    return resultat;
  } catch {
    return refus("Enveloppe de site illisible.");
  }
}
