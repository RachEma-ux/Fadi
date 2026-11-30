/**
 * (Famille F16, lot 3, point 78 validé le 30.11.2026 ; maquette `f16-lot-3-pinceau.png`) Pinceau de propriétés : recopie
 * d'un objet modèle vers un objet visé de la classe IFC et du type, des jeux de propriétés et, en option, de la balise.
 * Pur : ni DOM, ni React.
 *
 * - Classe et type : posés sur la définition visée comme au choix à la main (liste fermée) ; refus motivé si la classe de
 *   l'objet visé est fixe (mur, dalle, toiture, escalier, objet importé) et diffère, ou si celle du modèle vient de son
 *   outil (elle n'est pas dans la liste fermée).
 * - Jeux : sur la définition visée ; un jeu du même nom est remplacé, les autres jeux de l'objet visé restent.
 * - Un seul pas par objet peint ; un refus ne change rien.
 */
import { baliserOccurrences, modifierDefinition, type Id, type JeuProprietesIfc, type Modele } from "./geometrie-libre.js";
import { CLASSES_IFC_CHOISIES, classerObjetIfc, classeurIfc } from "./ifc-structure.js";
import { jeuxProprietesDe } from "./proprietes-ifc.js";

/** Ce que recopie le pinceau (cases cochées dans la barre de l'outil). */
export interface OptionsPinceau {
  readonly classe: boolean;
  readonly jeux: boolean;
  readonly balise: boolean;
}
export const OPTIONS_PINCEAU_DEFAUT: OptionsPinceau = { classe: true, jeux: true, balise: false };

export type RefusPinceau = "objet" | "meme" | "rien" | "fixe" | "classe-outil";

/** Ce que porte l'objet modèle (barre de l'outil). */
export interface ResumeModelePinceau {
  readonly nom: string;
  readonly classe: string;
  readonly type: string | null;
  readonly jeux: number;
  readonly proprietes: number;
}

const nomDe = (m: Modele, occ: Id): string => {
  const o = m.racine.occurrences[occ];
  return o?.nom ?? (o ? (m.definitions[o.definition]?.nom ?? occ) : occ);
};

export function resumeModelePinceau(m: Modele, occ: Id): ResumeModelePinceau | null {
  const o = m.racine.occurrences[occ];
  if (!o) return null;
  const c = classeurIfc(m)(occ);
  const jeux = jeuxProprietesDe(m, o.definition);
  return { nom: nomDe(m, occ), classe: c.classe, type: c.type ?? null, jeux: jeux.length, proprietes: jeux.reduce((s, j) => s + j.proprietes.length, 0) };
}

/** Fusion des jeux : un jeu du même nom (sans casse) est remplacé, les autres restent, les nouveaux s'ajoutent. */
function fusionnerJeux(cible: readonly JeuProprietesIfc[], source: readonly JeuProprietesIfc[]): JeuProprietesIfc[] {
  const r = [...cible];
  for (const j of source) {
    const i = r.findIndex((x) => x.nom.toLowerCase() === j.nom.toLowerCase());
    if (i >= 0) r[i] = j;
    else r.push(j);
  }
  return r;
}

/**
 * Peint l'objet visé avec ce que porte le modèle, en un pas. `classe` : la classe écrite après peinture (pour le
 * compte rendu), `jeux` : noms des jeux recopiés.
 */
export function peindreProprietesIfc(
  m: Modele,
  modele: Id,
  vise: Id,
  o: OptionsPinceau,
): { readonly ok: true; readonly modele: Modele; readonly classe: string | null; readonly type: string | null; readonly jeux: readonly string[]; readonly balise: boolean } | { readonly ok: false; readonly erreur: RefusPinceau; readonly classe?: string } {
  const src = m.racine.occurrences[modele];
  const dst = m.racine.occurrences[vise];
  if (!src || !dst) return { ok: false, erreur: "objet" };
  if (src.definition === dst.definition) return { ok: false, erreur: "meme" };
  if (!o.classe && !o.jeux && !o.balise) return { ok: false, erreur: "rien" };
  let x = m;
  let classe: string | null = null;
  let type: string | null = null;
  if (o.classe) {
    const cl = classeurIfc(m);
    const cs = cl(modele);
    const cv = cl(vise);
    const visFixe = cv.origine !== "generique" && cv.origine !== "choisie";
    if (visFixe) {
      // Même classe fixe des deux côtés (deux murs) : rien à recopier pour la classe.
      if (cs.classe !== cv.classe) return { ok: false, erreur: "fixe", classe: cv.classe };
    } else {
      if (!(CLASSES_IFC_CHOISIES as readonly string[]).includes(cs.classe)) return { ok: false, erreur: "classe-outil", classe: cs.classe };
      const r = classerObjetIfc(x, vise, cs.classe, cs.type ?? "");
      if (!r.ok) return { ok: false, erreur: "classe-outil", classe: cs.classe };
      x = r.modele;
      classe = cs.classe;
      type = cs.type ?? null;
    }
  }
  const recopies: string[] = [];
  if (o.jeux) {
    const source = jeuxProprietesDe(m, src.definition);
    if (source.length > 0) {
      x = modifierDefinition(x, dst.definition, { proprietesIfc: fusionnerJeux(jeuxProprietesDe(x, dst.definition), source) }).modele;
      recopies.push(...source.map((j) => j.nom));
    }
  }
  if (o.balise) x = baliserOccurrences(x, [vise], src.balise ?? null).modele;
  return { ok: true, modele: x, classe, type, jeux: recopies, balise: o.balise };
}
