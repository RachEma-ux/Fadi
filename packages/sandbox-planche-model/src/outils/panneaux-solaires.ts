/**
 * Outil « Panneaux solaires » (famille F21, lot 4 ; maquettes `analyses/familles/F21-Reseaux/maquettes/
 * f21-lot4a-pan-calepine.png` et `f21-lot4b-rangees-toiture-plate.png`, validation n° 112 du 05.12.2026) — machine pure.
 *
 * Un clic sur le dessus d'une toiture choisit le pan visé. Le panneau Réseaux électriques (mode solaire) saisit le format
 * du panneau, l'orientation, la marge de rive, les joints, le recul des obstacles, les fixations par panneau et, sur une
 * toiture plate, l'inclinaison des rangées ; le champ Mesures lit « largeur ; longueur », Tab passe portrait / paysage.
 * L'aperçu bleu montre les panneaux gardés, les panneaux retirés par un obstacle en pointillé. « Poser » (bouton, Entrée, ou
 * Entrée sur un champ Mesures vide) pose tout le calepinage en un pas. Aucune valeur n'est proposée : un champ vide grise
 * la pose.
 */
import type { Id } from "../geometrie-libre.js";
import { inferer, etatOutil, geometrieVisible } from "../inference.js";
import { type ApercuPanneaux, type ErreurPanneaux, type OrientationPanneau, type SaisiePanneaux, apercuPanneaux, panAuPoint, poserPanneaux } from "../panneaux-solaires.js";
import { analyserSaisie } from "../saisie-vcb.js";
import type { Vec3 } from "../vecteur.js";
import { saisieDe, vueModif } from "./commun-modif.js";
import type { ContexteOutil, MachineOutil, Transition, VueOutil } from "./machine.js";

export const ID_PANNEAUX_SOLAIRES = "panneaux-solaires";
export const CONSIGNE_SOLAIRE = "Panneaux solaires : cliquez sur un pan de toiture. Mesures : « largeur ; longueur ». Tab passe portrait / paysage.";
export const ERREUR_SOLAIRE_SANS_PAN = "Cliquez sur le dessus d'une toiture.";
export const ERREUR_SOLAIRE_DANS_OBJET = "Les panneaux se posent sur une toiture du modèle : sortez d'abord du groupe ou du composant ouvert.";
export const MOTIFS_ERREUR_SOLAIRE: Readonly<Record<ErreurPanneaux, string>> = {
  toiture: "Toiture introuvable ou modifiée à la main.",
  pan: "Ce pan n'est pas plan : il est refusé.",
  format: "Panneau : tapez la largeur et la longueur.",
  marge: "Marge de rive : tapez une valeur positive ou nulle.",
  joint: "Joints : tapez une valeur positive ou nulle.",
  recul: "Recul des obstacles : tapez une valeur positive ou nulle.",
  fixations: "Fixations par panneau : tapez un nombre entier.",
  inclinaison: "Inclinaison des rangées : tapez un angle de 0 à 89°.",
  emplacement: "Emplacement non saisi : latitude et nord inconnus, l'espacement des rangées n'est pas évalué.",
  soleil: "Le soleil ne se lève pas à midi au solstice d'hiver à cette latitude : espacement non évalué.",
  vide: "Aucun panneau ne tient dans le pan avec ces marges.",
  trop: "Calepinage trop grand : 2000 panneaux au plus.",
};

/** Ce que le panneau fournit à l'outil : la couleur de la balise « Solaire » si elle est créée. */
export interface ParametresOutilSolaire {
  readonly couleurBalise: string;
}

export type ChampSolaire = "largeur" | "longueur" | "marge" | "joint" | "recul" | "fixations" | "inclinaison";

export interface EtatSolaire {
  readonly toiture: Id | null;
  readonly pan: number;
  readonly largeur: number | null;
  readonly longueur: number | null;
  readonly orientation: OrientationPanneau;
  readonly marge: number | null;
  readonly joint: number | null;
  readonly recul: number | null;
  readonly fixations: number | null;
  readonly inclinaison: number | null;
  readonly erreur: string | null;
}

const texte = (v: number, sep: string) => v.toFixed(2).replace(".", sep);

/** Saisie du modèle tirée de l'état ; `null` tant qu'aucun pan n'est choisi. */
export function saisieSolaire(e: EtatSolaire): SaisiePanneaux | null {
  if (!e.toiture) return null;
  return { toiture: e.toiture, pan: e.pan, largeur: e.largeur, longueur: e.longueur, orientation: e.orientation, marge: e.marge, joint: e.joint, recul: e.recul, fixations: e.fixations, inclinaison: e.inclinaison };
}

/** Aperçu courant ou motif du refus ; `null` sans pan choisi. */
export function apercuOutilSolaire(e: EtatSolaire, ctx: ContexteOutil): ApercuPanneaux | ErreurPanneaux | null {
  const s = saisieSolaire(e);
  return s ? apercuPanneaux(ctx.modele, s) : null;
}

function poser(e: EtatSolaire, ctx: ContexteOutil): Transition<EtatSolaire> {
  if (ctx.lecture) return { etat: e };
  if (ctx.dans !== undefined) return { etat: { ...e, erreur: ERREUR_SOLAIRE_DANS_OBJET } };
  const s = saisieSolaire(e);
  if (!s) return { etat: { ...e, erreur: ERREUR_SOLAIRE_SANS_PAN } };
  const r = poserPanneaux(ctx.modele, s, ctx.parametresSolaire?.couleurBalise ?? "#f59e0b");
  if (!r.ok) return { etat: { ...e, erreur: MOTIFS_ERREUR_SOLAIRE[r.erreur] } };
  return { etat: { ...e, toiture: null, erreur: null }, modele: r.modele, operation: "Panneaux solaires" };
}

/** Valeur d'un champ du panneau : longueur (m), nombre entier (fixations), angle (degrés) ; vide = non saisi. */
function lireChamp(champ: ChampSolaire, v: string, ctx: ContexteOutil): number | null | { readonly erreur: string } {
  if (v.trim() === "") return null;
  if (champ === "fixations") {
    const n = Number(v.trim());
    return Number.isInteger(n) && n >= 0 ? n : { erreur: MOTIFS_ERREUR_SOLAIRE.fixations };
  }
  if (champ === "inclinaison") {
    const r = analyserSaisie(v.replace(/°/g, ""), saisieDe("angle", ctx));
    if (r.genre === "angle" && r.degres >= 0 && r.degres < 90) return r.degres;
    const n = Number(v.replace(/°/g, "").trim().replace(",", "."));
    return Number.isFinite(n) && n >= 0 && n < 90 ? n : { erreur: MOTIFS_ERREUR_SOLAIRE.inclinaison };
  }
  // Champs du panneau libellés et affichés en mètres : une valeur nue s'y lit en mètres, quelle que soit l'unité du projet
  // (la boîte Mesures, elle, garde l'unité du projet).
  const r = analyserSaisie(v, { ...saisieDe("longueur", ctx), uniteModele: "m" });
  if (r.genre === "longueur" && r.valeur >= 0) return r.valeur;
  return { erreur: r.genre === "erreur" ? r.message : MOTIFS_ERREUR_SOLAIRE[champ === "largeur" || champ === "longueur" ? "format" : champ] };
}

export const machinePanneauxSolaires: MachineOutil<EtatSolaire> = {
  id: ID_PANNEAUX_SOLAIRES,
  initial: () => ({ toiture: null, pan: 0, largeur: null, longueur: null, orientation: "portrait", marge: null, joint: null, recul: null, fixations: null, inclinaison: null, erreur: null }),

  traiter(etat, ev, ctx): Transition<EtatSolaire> {
    switch (ev.genre) {
      case "clic": {
        const i = inferer({ rayon: ev.rayon, tolerance: ev.tolerance, geometrie: geometrieVisible(ctx.modele, etatOutil(ctx)) });
        const p = panAuPoint(ctx.modele, i.point, Math.max(ev.tolerance * 2, 1e-3));
        if (!p) return { etat: { ...etat, erreur: ERREUR_SOLAIRE_SANS_PAN } };
        return { etat: { ...etat, toiture: p.toiture, pan: p.pan, erreur: null } };
      }
      case "saisie": {
        if (ev.texte.trim() === "") return poser(etat, ctx);
        const r = analyserSaisie(ev.texte, saisieDe("dimensions2", ctx));
        if (r.genre === "erreur") return { etat: { ...etat, erreur: r.message } };
        if (r.genre !== "dimensions") return { etat: { ...etat, erreur: "Tapez « largeur ; longueur » (ex. 1,13 ; 1,72)." } };
        const [l, L] = r.valeurs;
        if ((l !== null && l !== undefined && l <= 0) || (L !== null && L !== undefined && L <= 0)) return { etat: { ...etat, erreur: MOTIFS_ERREUR_SOLAIRE.format } };
        return { etat: { ...etat, largeur: l ?? etat.largeur, longueur: L ?? etat.longueur, erreur: null } };
      }
      case "touche":
        if (ev.touche === "Tab" && ev.etat === "enfoncee") return { etat: { ...etat, orientation: etat.orientation === "portrait" ? "paysage" : "portrait" } };
        if (ev.touche === "Entree" && ev.etat === "enfoncee" && etat.toiture) return poser(etat, ctx);
        return { etat };
      case "echap":
        return { etat: { ...etat, toiture: null, erreur: null } };
      default:
        return { etat };
    }
  },

  /**
   * Panneau : « orientation » (portrait, paysage), les champs `ChampSolaire` (texte ; vide = non saisi), « poser »,
   * « annuler » (oublie le pan choisi).
   */
  configurer(etat, option, valeur, ctx): Transition<EtatSolaire> {
    if (option === "orientation" && (valeur === "portrait" || valeur === "paysage")) return { etat: { ...etat, orientation: valeur } };
    if (option === "annuler") return { etat: { ...etat, toiture: null, erreur: null } };
    if (!ctx) return { etat };
    if (option === "poser") return poser(etat, ctx);
    if (["largeur", "longueur", "marge", "joint", "recul", "fixations", "inclinaison"].includes(option)) {
      const champ = option as ChampSolaire;
      const v = lireChamp(champ, valeur, ctx);
      if (v !== null && typeof v === "object") return { etat: { ...etat, erreur: v.erreur } };
      return { etat: { ...etat, [champ]: v, erreur: null } };
    }
    return { etat };
  },

  vue(etat, ctx): VueOutil {
    const ap = apercuOutilSolaire(etat, ctx);
    const sep = ctx.separateurDecimal;
    const v = vueModif({
      consigne: CONSIGNE_SOLAIRE,
      mesures: { libelle: "Largeur ; longueur", valeur: `${etat.largeur === null ? "" : texte(etat.largeur, sep)} ; ${etat.longueur === null ? "" : texte(etat.longueur, sep)}`, saisie: saisieDe("dimensions2", ctx), aide: "Tab : portrait / paysage" },
      ctx,
      erreur: etat.erreur ?? (typeof ap === "string" ? MOTIFS_ERREUR_SOLAIRE[ap] : null),
      inference: null,
    });
    const options = [{ id: "orientation", valeur: etat.orientation, valeurs: [{ id: "portrait", disponible: true, raccourci: "Tab" }, { id: "paysage", disponible: true, raccourci: "Tab" }] }];
    if (!ap || typeof ap === "string") return { ...v, options };
    const ferme = (c: readonly Vec3[]) => [...c, c[0]!];
    // Léger décollement au-dessus du pan pour que l'aperçu ne se confonde pas avec la couverture.
    const leve = (c: readonly Vec3[]) => c.map((p) => ({ ...p, z: p.z + 2e-3 }));
    return {
      ...v,
      options,
      apercu: {
        ...v.apercu,
        lignes: ap.panneaux.map((c) => ferme(leve(c))),
        faces: ap.panneaux.map((c) => leve(c)),
        pointilles: ap.retires.map((c) => ferme(leve(c))),
      },
    };
  },
};
