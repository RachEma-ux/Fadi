import { ErreurGeoData, type FicheRecue } from "../client";

export type RefusRapport = "perime" | "droits" | "qualification" | "source" | "vide";

/** L’impression du rapport est distincte de celle de la fiche. Une autorisation
 * explicite et une qualification explicite sont nécessaires à chaque lecture. */
export function refusRapport(f: FicheRecue, courante: boolean): RefusRapport | null {
  if (!courante) return "perime";
  const v = f.couche.version;
  if (v.droits?.consultation !== "autorise" || v.droits?.export !== "autorise") return "droits";
  if (v.qualification?.etat !== "qualifiee") return "qualification";
  if (![f.code, f.couche.id, v.id, v.empreinte, v.libelle, v.source?.id, v.source?.titre, v.licence, v.attribution]
    .every(s => s?.trim())) return "source";
  if (!f.indicateurs.length) return "vide";
  return null;
}

/** Comparaison des données qui entrent dans le rapport, y compris les droits
 * et les métadonnées. Un changement nécessite une nouvelle lecture visible. */
export function controlerRelecture(initiale: FicheRecue, relue: FicheRecue): RefusRapport | null {
  const refus = refusRapport(initiale, true) ?? refusRapport(relue, true);
  if (refus) return refus;
  const contenu = (f: FicheRecue) => {
    const v = f.couche.version;
    return JSON.stringify([f.couche.id, f.code, f.nom, f.niveau, f.geometrieReparee,
      v.id, v.empreinte, v.libelle, v.source.id, v.source.titre, v.licence, v.attribution, v.periode, v.precision,
      v.synthetique, v.transformations, f.indicateurs.map(i => [i.id, i.titre, i.valeur, i.motifAbsence, i.unite,
        i.periode, i.nature, i.methode, i.modalite, i.sexe, i.milieu])]);
  };
  return contenu(initiale) === contenu(relue) ? null : "perime";
}

export function valeurRapport(i: Pick<FicheRecue["indicateurs"][number], "valeur" | "motifAbsence">): number | null {
  return Number.isFinite(i.valeur) && i.motifAbsence == null ? i.valeur : null;
}

/** Une période d’édition ne date pas une observation. */
export function periodeIndicateur(i: Pick<FicheRecue["indicateurs"][number], "periode">): string | null {
  return i.periode?.trim() || null;
}

/** Ne pas confondre un refus d’accès confirmé avec une panne temporaire. */
export function refusRelecture(e: unknown): RefusRapport | null {
  return e instanceof ErreurGeoData && e.statut === 403 ? "droits" : null;
}
