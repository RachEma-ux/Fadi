/**
 * Outil « Pinceau de propriétés » (famille F16 BIM, lot 3, point 78 validé le 30.11.2026 ; maquette
 * `f16-lot-3-pinceau.png`) — machine pure.
 *
 * Premier clic : prélève l'objet modèle (il est sélectionné) ; chaque clic suivant recopie les cases cochées dans la
 * barre de l'outil (`configurer` : classe, jeux, classification, balise → « oui » / « non ») sur l'objet visé, en un pas ; Maj+clic : nouveau modèle ; Échap : termine
 * (relâche le modèle, puis rend la main). Un refus est motivé et ne change rien.
 */
import { type Id } from "../geometrie-libre.js";
import { OPTIONS_PINCEAU_DEFAUT, peindreProprietesIfc, resumeModelePinceau, type OptionsPinceau, type RefusPinceau } from "../pinceau-proprietes.js";
import { viseeElement, vueModif } from "./commun-modif.js";
import type { ContexteOutil, MachineOutil, Transition, VueOutil } from "./machine.js";

export const ID_PINCEAU_PROPRIETES = "pinceau-proprietes";

export interface EtatPinceauProprietes {
  readonly modele: Id | null;
  /** Cases cochées dans la barre de l'outil (gardées d'un modèle à l'autre). */
  readonly options: OptionsPinceau;
  readonly maj: boolean;
  readonly survol: Id | null;
  readonly erreur: string | null;
  /** Compte rendu du dernier objet peint. */
  readonly fait: string | null;
}

const initial = (options: OptionsPinceau = OPTIONS_PINCEAU_DEFAUT): EtatPinceauProprietes => ({ modele: null, options, maj: false, survol: null, erreur: null, fait: null });

export const CONSIGNE_PRELEVER = "Pinceau de propriétés : cliquez l'objet modèle.";
export const CONSIGNE_PEINDRE = "Cliquez un objet pour lui recopier les cases cochées ; Maj+clic : nouveau modèle ; Échap : terminer.";

/** Message d'un refus (texte source français, traduit par l'interface). */
export function messageRefusPinceau(e: RefusPinceau, classe?: string): string {
  switch (e) {
    case "objet":
      return "Cliquez un objet (groupe ou composant) hors de tout groupe ouvert.";
    case "meme":
      return "Même composant que le modèle : rien à recopier.";
    case "rien":
      return "Cochez au moins une case à recopier.";
    case "fixe":
      return `Refusé : la classe de cet objet est fixe (${classe ?? ""}). Décochez « Classe IFC et type » pour ne recopier que les jeux de propriétés.`;
    case "classe-outil":
      return `Refusé : la classe du modèle (${classe ?? ""}) est posée par son outil. Décochez « Classe IFC et type » pour ne recopier que les jeux de propriétés.`;
  }
}

/** Objet de la racine visé par le clic, sinon `null`. */
function objetVise(ctx: ContexteOutil, ev: Parameters<typeof viseeElement>[1]): Id | null {
  if (ctx.dans !== undefined) return null;
  const { cible } = viseeElement(ctx, ev);
  return cible && cible.genre === "occurrence" && ctx.modele.racine.occurrences[cible.id] ? cible.id : null;
}

export const machinePinceauProprietes: MachineOutil<EtatPinceauProprietes> = {
  id: ID_PINCEAU_PROPRIETES,
  initial: () => initial(),

  configurer(etat, option, valeur): Transition<EtatPinceauProprietes> {
    if (option !== "classe" && option !== "jeux" && option !== "classification" && option !== "balise") return { etat };
    return { etat: { ...etat, options: { ...etat.options, [option]: valeur === "oui" }, erreur: null } };
  },

  traiter(etat, ev, ctx): Transition<EtatPinceauProprietes> {
    switch (ev.genre) {
      case "survol":
        return { etat: { ...etat, survol: objetVise(ctx, ev) } };
      case "clic": {
        const id = objetVise(ctx, ev);
        if (!id) return { etat: { ...etat, erreur: messageRefusPinceau("objet"), fait: null } };
        if (etat.modele === null || etat.maj || !ctx.modele.racine.occurrences[etat.modele]) return { etat: { ...etat, modele: id, erreur: null, fait: null }, selection: [id] };
        if (ctx.lecture) return { etat: { ...etat, erreur: "Lecture seule : rien n'est modifié.", fait: null } };
        const r = peindreProprietesIfc(ctx.modele, etat.modele, id, etat.options);
        if (!r.ok) return { etat: { ...etat, erreur: messageRefusPinceau(r.erreur, r.classe), fait: null } };
        const nom = resumeModelePinceau(r.modele, id)?.nom ?? id;
        // Compte rendu fait de noms (classe, type, jeux) : seul « peint » se traduit.
        const parties = [...(r.classe ? [r.type ? `${r.classe} « ${r.type} »` : r.classe] : []), ...r.jeux, ...r.codes];
        return { etat: { ...etat, erreur: null, fait: parties.length > 0 ? `${nom} peint : ${parties.join(", ")}.` : `${nom} peint.` }, modele: r.modele, selection: [etat.modele], operation: "Pinceau de propriétés" };
      }
      case "touche":
        return ev.touche === "Maj" ? { etat: { ...etat, maj: ev.etat === "enfoncee" } } : { etat };
      case "echap":
        return etat.modele !== null ? { etat: initial(etat.options), selection: [] } : { etat: initial(etat.options), outilPrecedent: true };
      case "saisie":
        return { etat: { ...etat, erreur: "Le champ Mesures n'est pas utilisé par le pinceau de propriétés." } };
      default:
        return { etat };
    }
  },

  vue(etat, ctx): VueOutil {
    const resume = etat.modele ? resumeModelePinceau(ctx.modele, etat.modele) : null;
    const consigne = resume ? (etat.fait ? `${etat.fait} ${CONSIGNE_PEINDRE}` : CONSIGNE_PEINDRE) : CONSIGNE_PRELEVER;
    return {
      ...vueModif({ consigne, mesures: null, survol: etat.survol ? [etat.survol] : [], ctx, erreur: etat.erreur, ...(etat.modele ? { selection: [etat.modele] } : {}) }),
      pinceau: { modele: resume, options: etat.options },
    };
  },
};
