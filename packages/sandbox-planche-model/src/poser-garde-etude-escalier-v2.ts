/** Pose atomique d'un nouvel escalier et de son unique tronçon facultatif, tous deux d'étude. */
import { previsualiserGardeEscalierV2, type ParametresGardeEtudeV2, type RiveGardeEscalierV2 } from "./escaliers-garde-corps-v2.js";
import type { ImplantationEscalierV2 } from "./escaliers-geometrie-v2.js";
import type { ParametresTypologieEscalierV2 } from "./escaliers-typologies-v2.js";
import { contexte, creerGroupeDepuisFaces, deplacerVersContexte, modifierAnnotations, type Modele } from "./geometrie-libre.js";
import { estObjetEscalierV2, poserObjetEscalierV2, signatureTopologiqueGardeEtude } from "./objet-escalier-v2.js";
import { signatureGroupe } from "./murs.js";

export interface ChoixGardeEtudeEscalierV2 {
  readonly rive: RiveGardeEscalierV2;
  readonly parametres: ParametresGardeEtudeV2;
}

type ErreurGarde = Extract<ReturnType<typeof previsualiserGardeEscalierV2>, {ok:false}>["erreur"];
type ResultatPose = ReturnType<typeof poserObjetEscalierV2> |
  { readonly ok:false; readonly erreur:"garde-etude"; readonly motif: ErreurGarde | "construction" };

/** Appelé seulement après consentement natif. Aucun état partiel ne sort de cette fonction sur refus. */
export function poserEscalierV2AvecGardeEtude(
  m: Modele, p: ParametresTypologieEscalierV2, implantation: ImplantationEscalierV2, garde: ChoixGardeEtudeEscalierV2,
): ResultatPose {
  const refus = (motif: ErreurGarde | "construction"): ResultatPose => ({ ok:false, erreur:"garde-etude", motif });
  // Ne pas poser des axes hérités en plus du tronçon choisi.
  if (p.gardeCorps !== undefined) return refus("dimensions");
  const escalier = poserObjetEscalierV2(m,p,implantation);
  if (!escalier.ok) return escalier;
  const geometrique = previsualiserGardeEscalierV2(escalier.modele,{ escalier:escalier.id, occurrence:escalier.occurrence, rive:garde.rive },garde.parametres);
  if (!geometrique.ok) return refus(geometrique.erreur);
  try {
    const groupe = creerGroupeDepuisFaces(escalier.modele,geometrique.faces, { nom:"Main courante et poteaux · étude sans remplissage" });
    const faces = Object.keys(contexte(groupe.modele,groupe.occurrence).faces).length;
    if (faces !== geometrique.faces.length) return refus("construction");
    // Le changement de contexte garde la position monde et l'ID de la nouvelle occurrence.
    const lie = deplacerVersContexte(groupe.modele,[groupe.occurrence],escalier.occurrence).modele;
    if (lie.racine.occurrences[groupe.occurrence] || !contexte(lie,escalier.occurrence).occurrences[groupe.occurrence]) return refus("construction");
    const signature = signatureGroupe(lie,escalier.occurrence);
    const signatureTopologique = signatureTopologiqueGardeEtude(lie,escalier.occurrence,groupe.occurrence);
    const e = lie.annotations?.escaliersV2?.[escalier.id];
    if (!e || !signature || !signatureTopologique) return refus("construction");
    const actualise = { ...e, signature, gardeEtude:{
      version:1 as const, occurrence:groupe.occurrence, signatureTopologique, rive:structuredClone(garde.rive), parametres:{...garde.parametres},
    } };
    if (!estObjetEscalierV2(escalier.id,actualise)) return refus("construction");
    const modele = modifierAnnotations(lie,a => { a.escaliersV2[escalier.id] = actualise; }).modele;
    return { ...escalier, modele };
  } catch {
    return refus("construction");
  }
}
