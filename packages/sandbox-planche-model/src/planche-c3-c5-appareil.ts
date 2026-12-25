import type { Local } from "./annotations.js";
import { copieSansPosition, texteSitue } from "./copie-sans-position.js";
import type { Id, Modele } from "./geometrie-libre.js";
import { figerDossierConsultation, lireDossierConsultation } from "./planche-c3-consultation.js";
import { type EntreeSurface, lireSurfaces, saisirSurface } from "./planche-c3-surfaces.js";

/** Le texte cité sert à l'attestation, pas au dossier : la copie ne l'emporte pas. */
const sansTexteCite = (v: EntreeSurface): EntreeSurface => {
  if (v.genre !== "part") return v;
  const { texte: _texte, ...reste } = v;
  return reste;
};

/** Durée la plus longue d'une copie gardée hors réseau : 30 jours. Hors réseau, une révocation ne peut pas l'atteindre. */
export const COPIE_HEURES_MAX = 30 * 24;

/**
 * Copie d'une consultation gardée sur l'appareil d'un lecteur : la copie sans position (`copieSansPosition`, champs nommés
 * un à un), plus les locaux et les parts de surfaces que le dossier montre. Rien d'autre n'est repris, donc ni enveloppe,
 * ni urbanisme, ni ombres : ces rubriques sont retirées de la copie, jamais montrées « non évaluées ». `null` : une
 * position que Fadi ne sait pas retirer, aucune copie n'est proposée.
 */
export function copieAppareilC5(m: Modele): Modele | null {
  const nu = copieSansPosition(m);
  if (!nu.ok) return null;
  const dossier = lireDossierConsultation(m);
  if (!dossier?.rubriques.includes("surfaces")) return nu.modele;
  const locaux: Record<Id, Local> = {};
  for (const { id, numero, nom, usage, face } of Object.values(m.annotations?.locaux ?? {}))
    if (Object.hasOwn(nu.modele.racine.faces, face)) locaux[id] = { id, numero, nom, face, ...(usage === undefined ? {} : { usage }) };
  const surfaces = lireSurfaces(m);
  if (!surfaces) return null;
  const textes = [...Object.values(locaux).flatMap((l) => [l.numero, l.nom, l.usage ?? ""]), ...surfaces.flatMap(({ valeur: v }) => [v.categorie, v.source])];
  if (textes.some(texteSitue)) return null;
  let copie: Modele = { ...nu.modele, annotations: { ...nu.modele.annotations!, locaux } };
  for (const { cle, valeur } of surfaces) {
    const suite = saisirSurface(copie, cle, sansTexteCite(valeur));
    // Local parti avec le terrain : le total ne serait plus celui du dossier en ligne.
    if (!suite) return null;
    copie = suite;
  }
  return figerDossierConsultation(copie, { revision: dossier.revision, rubriques: ["surfaces"] });
}
