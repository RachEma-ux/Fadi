import { STUDIO_DEFAULT_LAYER_ID, type StudioDocument } from "./document-2d.js";
import { STUDIO_CLASSE_NON_CLASSEE } from "./objets-3d/ouvrages.js";
import { studioVolumeSubdivision } from "./objets-3d/subdivisions.js";
import { studioSuperpositions, type StudioCorpsFerme, type StudioRechercheSuperpositions } from "./objets-3d/superpositions.js";

/**
 * Métré des ouvrages (IP-4a) : volumes fermés nommés et classés à la source, comptés **à part** — jamais dans les totaux
 * des murs, dalles et poteaux, pour ne rien compter deux fois. Pur.
 *
 * - Un groupe par classe déclarée ; « classe non déclarée » a le sien, avec son total : ce sont des volumes sans classe.
 * - « Objet générique » ne classe rien : jamais de total, un détail par type écrit à la main, non interprété.
 * - Un volume tiré d'un objet que la source dit « estimé » (son nom ou son type l'écrit) garde la mention, jusque dans le
 *   total de sa classe.
 * - Les superpositions **entre ouvrages** sont signalées, rien n'est corrigé ni déduit.
 */
export interface QuantiteOuvrage { objetId: string; nom: string; classe: string | null; origineClasse?: "ifc"; type: string | null; calqueId: string; niveauId: string | null; volume: number; estime: boolean }
export interface GroupeOuvrages {
  classe: string | null;
  nombre: number;
  /** Nombre d'ouvrages dits estimés à la source. */
  estimes: number;
  /** Total (m³) ; `null` : objets génériques, sans total commun. */
  volume: number | null;
  types: { type: string | null; nombre: number; estimes: number; volume: number }[];
}
export interface QuantitesOuvrages extends StudioRechercheSuperpositions { ouvrages: QuantiteOuvrage[]; groupes: GroupeOuvrages[] }

/** La source écrit-elle que l'objet est estimé ? Lecture du mot, sans autre interprétation. */
export function studioOuvrageEstime(o: { nom: string; type: string | null }): boolean {
  const lire = (texte: string): boolean => [...texte.normalize("NFC").matchAll(/estimée?s?(?!\p{L})/giu)].some((mot) => {
    const avant = texte.normalize("NFC").slice(0, mot.index);
    // « sous-estimé », « surestimé », « non-estimé » sont d'autres mots ; « non estimé », « pas encore estimé » disent l'inverse.
    return !/[\p{L}\p{Pd}]$/u.test(avant) && !/(?:^|[^\p{L}])(?:non|pas|jamais|ni|n['’]est plus|sans être)(?:\s+(?:encore|été|être|toujours))*\s+$/iu.test(avant);
  });
  return lire(o.nom) || (o.type !== null && lire(o.type));
}

/** Métré des ouvrages du document ; `null` s'il n'en a aucun. */
export function studioQuantitesOuvrages(doc: Pick<StudioDocument, "subdivisions">): QuantitesOuvrages | null {
  const ouvrages: QuantiteOuvrage[] = [], corps: StudioCorpsFerme[] = [];
  for (const s of doc.subdivisions ?? []) {
    if (!s.ouvrage) continue;
    const volume = studioVolumeSubdivision(s) ?? 0;
    ouvrages.push({ objetId: s.id, ...s.ouvrage, calqueId: s.layerId ?? STUDIO_DEFAULT_LAYER_ID, niveauId: s.niveauId ?? null, volume, estime: studioOuvrageEstime(s.ouvrage) });
    corps.push({ id: s.id, sommets: s.sommets, faces: s.faces, volume });
  }
  if (!ouvrages.length) return null;
  const groupes: GroupeOuvrages[] = [];
  // Classes par ordre alphabétique, puis les objets génériques, puis les classes non déclarées.
  const rang = (c: string | null) => (c === null ? "2" : c === STUDIO_CLASSE_NON_CLASSEE ? "1" : `0${c}`);
  for (const classe of [...new Set(ouvrages.map((o) => o.classe))].sort((a, b) => (rang(a) < rang(b) ? -1 : 1))) {
    const membres = ouvrages.filter((o) => o.classe === classe), somme = (l: readonly QuantiteOuvrage[]) => l.reduce((t, o) => t + o.volume, 0);
    const types = [...new Set(membres.map((o) => o.type))].map((type) => {
      const l = membres.filter((o) => o.type === type);
      return { type, nombre: l.length, estimes: l.filter((o) => o.estime).length, volume: somme(l) };
    });
    groupes.push({ classe, nombre: membres.length, estimes: membres.filter((o) => o.estime).length, volume: classe === STUDIO_CLASSE_NON_CLASSEE ? null : somme(membres), types });
  }
  return { ouvrages, groupes, ...studioSuperpositions(corps) };
}
