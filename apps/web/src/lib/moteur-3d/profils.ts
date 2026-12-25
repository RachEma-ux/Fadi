/** Profils de présentation du moteur 3D (A13). Les données, la caméra et les sélections appartiennent à l'hôte. */
export const PROFILS_RENDU = ["technique", "analytique", "architectural", "cinematique"] as const;
export type ProfilRendu = (typeof PROFILS_RENDU)[number];

export interface CapacitesProfilsRendu {
  readonly analyseQualifiee: boolean;
  readonly planDeVol: boolean;
}

/** Une analyse non évaluée se présente comme la vue technique. Une lecture cinématique requiert un plan de vol. */
export function profilRenduEffectif(profil: ProfilRendu, capacites: CapacitesProfilsRendu): ProfilRendu {
  if (profil === "analytique" && !capacites.analyseQualifiee) return "technique";
  if (profil === "cinematique" && !capacites.planDeVol) return "technique";
  return profil;
}

const ANALYTIQUE = { modeFace: "monochrome" } as const;
const ARCHITECTURAL = { modeFace: "ombre", couleurParBalise: false } as const;

/** Réglages de faces déjà proposés par Planche, appliqués à l'affichage sans modifier les options CAO. */
export function apparenceProfilPlanche(profil: ProfilRendu, analyseQualifiee: boolean) {
  const effectif = profilRenduEffectif(profil, { analyseQualifiee, planDeVol: false });
  if (effectif === "analytique") return ANALYTIQUE;
  if (effectif === "architectural") return ARCHITECTURAL;
  return null;
}

/** C2 conserve son ambiance en Technique. Architectural garde l'environnement et les matières, sans post-traitement. */
export function effetsAmbianceC2(profil: ProfilRendu): boolean {
  return profil !== "architectural";
}
