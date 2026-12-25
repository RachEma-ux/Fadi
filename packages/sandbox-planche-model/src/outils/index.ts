/** Registre des machines d'états des outils de la Planche. L'id d'une machine = id du catalogue (`catalogue-outils.ts`). */
import type { MachineOutil } from "./machine.js";
import { MACHINES_TRACE } from "./registre-trace.js";
import { MACHINES_FORMES } from "./registre-formes.js";
import { MACHINES_MODIFICATION } from "./registre-modification.js";
import { MACHINES_MESURE } from "./registre-mesure.js";
import { MACHINES_MATERIAU } from "./registre-materiau.js";
import { MACHINES_PROFILES } from "./registre-profiles.js";
import { MACHINES_INTERACTION } from "./interagir.js";
import { MACHINE_OUTIL_EXTENSION, PREFIXE_OUTIL_EXTENSION } from "./outil-extension.js";
import { MACHINES_POINTAGE_L8 } from "./pointage-l8.js";
import { MACHINE_COTE_FOND_DAO, MACHINE_COURSE_SOLAIRE, MACHINE_DIAGRAMME_SOLAIRE, MACHINE_PAS_GRILLE } from "./pointage-l5.js";
import { MACHINE_ALTITUDE_TERRAIN } from "./pointage-terrain.js";
import { MACHINES_F02 } from "./registre-f02.js";
import { machinePinceauProprietes } from "./pinceau-proprietes.js";

export * from "./machine.js";
export { poignees, type Poignee } from "./echelle.js";
export { distanceAuContour } from "./decalage.js";
export { separerDiagnostic, OUTILS_PLAN_VERROUILLABLE } from "./commun-formes.js";
export { modifierPlanDeCoupe, couleurPlan } from "./plan-de-coupe.js";
export { repereDepuis, REPERE_MODELE } from "./axes.js";
export { formaterAire, mesureSurvolee, texteMesureSurvolee, TEINTE_HORS_TOUT, TEINTE_ARETE_MESUREE, type MesureSurvolee, type EtatMetre } from "./metre.js";
export { TEXTE_PAR_DEFAUT_ECRAN } from "./texte.js";
export { configurerTexte3D, facesDuTexte3D, planDePose, lireAlignementTexte3D, PLAN_SOL, HAUTEUR_TEXTE_3D, EXTRUSION_TEXTE_3D, type AlignementTexte3D, type PlanTexte3D, type ParametresTexte3D, type EtatTexte3D } from "./texte-3d.js";
export { opererSolides, OUTILS_VOLUME_MODIFIABLE, estOperationVolume, type OperationSolide, type EtatSolide } from "./solides.js";
export { materiauVise } from "./peinture.js";
export { viser, viserAnnotation, cibleDans, cheminOccurrence, cheminContexte, etendreSelection, type Cible, type ModeSelectionEtendue } from "./selection.js";
export { formaterAire as _formaterAire } from "./metre.js";

export const MACHINES: ReadonlyMap<string, MachineOutil<any>> = new Map(
  [...MACHINES_TRACE, ...MACHINES_FORMES, ...MACHINES_MODIFICATION, ...MACHINES_MESURE, ...MACHINES_MATERIAU, ...MACHINES_PROFILES, ...MACHINES_INTERACTION, ...MACHINES_POINTAGE_L8, MACHINE_COURSE_SOLAIRE, MACHINE_DIAGRAMME_SOLAIRE, MACHINE_PAS_GRILLE, MACHINE_ALTITUDE_TERRAIN, MACHINE_COTE_FOND_DAO, ...MACHINES_F02, machinePinceauProprietes].map((m) => [m.id, m] as const),
);

export function machineParId(id: string): MachineOutil<any> | undefined {
  // Outil d'une extension installée (lot 6 du protocole) : une seule machine, qui fait le lien avec l'extension.
  return id.startsWith(PREFIXE_OUTIL_EXTENSION) ? MACHINE_OUTIL_EXTENSION : MACHINES.get(id);
}
export * from "./outil-extension.js";
export * from "./mesure-survol.js";
export { ID_CALER, ID_BOITE, ID_MIROIR, ID_POSER_BAIE, ID_POSER_GARDE_CORPS, IDS_POINTAGE_L8, CONSIGNES_CALER, CONSIGNES_BOITE, CONSIGNES_BOITE_HAUTEUR, CONSIGNES_MIROIR, CONSIGNES_BAIE, CONSIGNES_GARDE_CORPS, ERREUR_CALER_SELECTION, ERREUR_MIROIR_SELECTION, ERREUR_POSE_SANS_COMPOSANT, type EtatPointage } from "./pointage-l8.js";
export { ID_COURSE_SOLAIRE, CONSIGNES_COURSE_SOLAIRE, ID_COTE_FOND_DAO, CONSIGNES_COTE_FOND_DAO, ID_DIAGRAMME_SOLAIRE, CONSIGNES_DIAGRAMME_SOLAIRE, ID_PAS_GRILLE, CONSIGNES_PAS_GRILLE } from "./pointage-l5.js";
export { ID_ALTITUDE_TERRAIN, CONSIGNES_ALTITUDE_TERRAIN } from "./pointage-terrain.js";
export { ERREUR_ALTITUDE_SELECTION } from "./deplacer.js";
export { ERREUR_ALTITUDE_SANS_FACE } from "./pousser-tirer.js";
export { ID_INTERAGIR, ERREUR_INTERAGIR_AUCUN, type EtatInteragir } from "./interagir.js";
export { FRAPPE_SEULE_VIDE, appuiFrappe, relacheFrappe, consommerFrappe, oublierFrappe, type EtatFrappeSeule } from "./modificateurs.js";
export { actionExtrusion, type ActionExtrusion, type OperationExtrusion, type OptionExtrusion } from "./pousser-tirer.js";
export { ID_PANNEAUX_SOLAIRES, CONSIGNE_SOLAIRE, MOTIFS_ERREUR_SOLAIRE, apercuOutilSolaire, saisieSolaire, type EtatSolaire, type ChampSolaire, type ParametresOutilSolaire } from "./panneaux-solaires.js";
export { ID_TRACER_CABLES, CONSIGNE_CABLES, MOTIFS_ERREUR_CABLE, apercuOutilCable, type EtatCable, type ParametresOutilCable } from "./tracer-cables.js";
export { ID_APPAREIL_ELECTRIQUE, CONSIGNE_APPAREIL, MOTIFS_ERREUR_APPAREIL, placeAppareil, type EtatAppareil, type ParametresOutilAppareil } from "./appareil-electrique.js";
export { ID_BAIE, CONSIGNE_BAIE, ERREUR_BAIE_PARAMETRES, ERREUR_BAIE_SANS_MUR, ERREUR_BAIE_DANS_OBJET, MOTIFS_ERREUR_BAIE, cibleBaie, type EtatBaie, type CibleBaie, type MainBaie } from "./baie.js";
export { ID_DALLE, SOURCES_CONTOUR_DALLE, CONSIGNE_DALLE, CONSIGNE_DALLE_TREMIE, ERREUR_DALLE_PARAMETRES, MOTIFS_ERREUR_DALLE, contourDepuisMurs, contourDepuisFace, type EtatDalle, type SourceContourDalle } from "./dalle.js";
export { ID_TOITURE, SOURCES_CONTOUR_TOITURE, CONSIGNE_TOITURE, CONSIGNE_TOITURE_EGOUT, ERREUR_TOITURE_PARAMETRES, MOTIFS_ERREUR_TOITURE, coteLePlusProche, machineToiture, type EtatToiture, type SourceContourToiture } from "./toiture.js";
export { ID_COURBE_BEZIER, ID_COURBE_POINTS, ACTIONS_TRACE, machineCourbeBezier, machineCourbePoints, type ActionTrace, type EtatCourbeLibre, type GenreOutilCourbe } from "./courbe-libre.js";
export { ID_MODIFIER_COURBE, ACTIONS_EDITION, MSG_CHOISIR_COURBE, MSG_DISTANCE_SANS_GESTE, OPERATION_MODIFIER_COURBE, machineModifierCourbe, type ActionEdition, type EtatModifierCourbe } from "./modifier-courbe.js";
export { ID_ESCALIER, CONSIGNE_ESCALIER, CONSIGNE_ESCALIER_ARRIVEE, ERREUR_ESCALIER_PARAMETRES, MOTIFS_ERREUR_ESCALIER, machineEscalier, type EtatEscalier } from "./escalier.js";
export { ID_GARDE_CORPS, CONSIGNES_OUTIL_GARDE_CORPS, ERREUR_GARDE_CORPS_PARAMETRES, MOTIFS_ERREUR_GARDE_CORPS, machineGardeCorps, type EtatGardeCorps, type ParametresOutilGardeCorps } from "./garde-corps.js";
export { ID_MENUISERIE, CONSIGNE_MENUISERIE, MOTIFS_ERREUR_MENUISERIE, cibleMenuiserie, machineMenuiserie, type EtatMenuiserie } from "./menuiserie.js";
export { ID_PROFIL_CHEMIN, CONSIGNES_OUTIL_PROFIL_CHEMIN, ERREUR_PROFIL_CHEMIN_PARAMETRES, MOTIFS_ERREUR_PROFIL_CHEMIN, machineProfilChemin, type EtatProfilChemin, type ParametresOutilProfilChemin } from "./profil-chemin.js";
export { ID_SOL_PLINTHES, CONSIGNE_SOL_PLINTHES, MOTIFS_ERREUR_SOL_PLINTHES, machineSolPlinthes, type EtatSolPlinthes } from "./sol-plinthes.js";
export { ID_RAMPE, CONSIGNE_RAMPE, ERREUR_RAMPE_PARAMETRES, MOTIFS_ERREUR_RAMPE, machineRampe, traceRampe, type EtatRampe, type ParametresOutilRampe } from "./rampe.js";
export { ID_MUR, CONSIGNE_MUR_1, CONSIGNE_MUR_2, ERREUR_SANS_PARAMETRES, ERREUR_DANS_OBJET, MOTIFS_ERREUR_MUR, type EtatMur } from "./mur.js";
export { ID_RESERVE, CONSIGNE_RESERVE, type EtatReserve } from "./reserve.js";
export { ID_CALAGE, CONSIGNE_CALAGE, type EtatCalage, fondVise } from "./calage.js";
export { ERREUR_SANS_SECTION, CONSIGNE_PROFILE_1, CONSIGNE_PROFILE_2, type EtatProfile } from "./profile.js";
export { ERREUR_SANS_ARETES, CONSIGNE_PROFILES_ARETES, type EtatProfilesAretes } from "./profiles-aretes.js";
export { MACHINES_F02 } from "./registre-f02.js";
export { ID_PINCEAU_PROPRIETES, CONSIGNE_PRELEVER, CONSIGNE_PEINDRE, messageRefusPinceau, machinePinceauProprietes, type EtatPinceauProprietes } from "./pinceau-proprietes.js";
export { ID_LIRE_PENTE, CONSIGNE_LIRE_PENTE, LIBELLES_GENRE, texteBulle, consigneLecture, type EtatLirePente } from "./lire-pente.js";
export { ID_ETIRER, CONSIGNES_ETIRER, MODES_ETIRER, type EtatEtirer, type ModeEtirer } from "./etirer.js";
export { ID_COPIER_CHEMIN, CONSIGNES_COPIER_CHEMIN, type EtatCopierChemin } from "./copier-chemin.js";
export { ID_PROJETER_FACE, CONSIGNES_PROJETER_FACE, type EtatProjeterFace } from "./projeter-face.js";
export { ID_DEFORMER, CONSIGNES_DEFORMER, lireValeurDeformer, type EtatDeformer } from "./deformer.js";
export { ID_PLIER, CONSIGNES_PLIER, lireValeurPlier, type EtatPlier } from "./plier.js";
export { ID_RENDRE_COPLANAIRE, MESSAGES_COPLANAIRE, lireAltitude as lireAltitudeCoplanaire, type EtatRendreCoplanaire } from "./rendre-coplanaire.js";
export { ID_PANNEAU, CONSIGNE_PANNEAU_1, CONSIGNE_PANNEAU_2, CONSIGNE_PANNEAU_3, ERREUR_PANNEAU_EPAISSEUR, ERREUR_PANNEAU_ORIGINE, ERREUR_PANNEAU_COTES, ERREUR_PANNEAU_SAISIE, epaisseurPanneau, type EtatPanneau } from "./panneau.js";
