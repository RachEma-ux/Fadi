import { centreVue, echelleVue, echellesProches, empriseFeuille, type CadrageFeuille, type EmpriseFeuille, type PapierFeuille } from "@parcours/geodata-model";

/** Les choix du volet sont bornés par le même calcul d'emprise que l'export. */
export function choixCadrageFeuille(papier: PapierFeuille, vue: EmpriseFeuille | null, choixEchelle: string): {
  entiere: number | null;
  vueEntiereAdmise: boolean;
  proches: readonly number[];
  cadrage: CadrageFeuille | null;
} {
  const entiere = vue && echelleVue(papier, vue);
  if (!vue || entiere === null) return { entiere: null, vueEntiereAdmise: false, proches: [], cadrage: null };
  const centre = centreVue(vue);
  const aLEchelle = (echelle: number): CadrageFeuille => ({ ...papier, centre, echelle });
  const admissible = (echelle: number) => empriseFeuille(aLEchelle(echelle)) !== null;
  const vueEntiereAdmise = admissible(entiere);
  const proches = echellesProches(entiere).filter(admissible);
  const choix = proches.find((n) => String(n) === choixEchelle);
  // Après un changement de vue ou de papier, seule une échelle qui est encore proposée reste sélectionnée.
  const echelle = choix ?? (vueEntiereAdmise ? entiere : null);
  return { entiere, vueEntiereAdmise, proches, cadrage: echelle === null ? null : aLEchelle(echelle) };
}
