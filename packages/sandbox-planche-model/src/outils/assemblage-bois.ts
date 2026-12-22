/** F08.10 : outil Assemblage bois — deux pièces, un aperçu, une confirmation en un seul pas. */
import type { ParametresAssemblageBois, TypeAssemblageBois, UsinageBois } from "../assemblages-bois-calcul.js";
import { type ApercuAssemblageBois, MOTIFS_ASSEMBLAGE_BOIS, apercuAssemblageBois, assemblagesBois, assemblerBois, modifierAssemblageBois, texteRefusAssemblage } from "../assemblages-bois.js";
import { type Id, IDENTITE, type Matrice4, type Modele, appliquer, contexte, matriceChemin } from "../geometrie-libre.js";
import { type Vec3, add } from "../vecteur.js";
import { APERCU_VIDE, vue } from "./commun-formes.js";
import { viseeElement } from "./commun-modif.js";
import type { ContexteOutil, MachineOutil, Transition } from "./machine.js";

export interface ParametresOutilAssemblageBois {
  readonly type: TypeAssemblageBois;
  readonly cotes: ParametresAssemblageBois;
  /** Assemblage enregistré que la confirmation modifie. */
  readonly edition?: Id;
}
export interface EtatAssemblageBois {
  readonly a?: Id;
  readonly b?: Id;
  /** Chemin du contexte des deux pièces (racine → parent compris). */
  readonly chemin: readonly Id[];
  readonly erreur: string | null;
}
const initial = (): EtatAssemblageBois => ({ chemin: [], erreur: null });
const ERREUR_CONTEXTE = "Les deux pièces doivent être dans le même groupe.";
export const CONSIGNES_ASSEMBLAGE_BOIS = ["Cliquez la première pièce, celle dont le bout s'assemble.", "Cliquez la seconde pièce, celle qui reçoit.", "Saisissez les cotes, vérifiez l'aperçu, puis confirmez."] as const;

const estPiece = (m: Modele, id: Id | undefined, dans?: Id): boolean => {
  const o = id === undefined ? undefined : contexte(m, dans).occurrences[id];
  const d = o && m.definitions[o.definition];
  return !!d && (!!d.piece || !!d.panneau);
};

/** Chemin d'une occurrence depuis la racine, son parent compris ; `null` : introuvable. */
function cheminParent(m: Modele, id: Id, dans?: Id, chemin: readonly Id[] = []): readonly Id[] | null {
  const c = contexte(m, dans);
  if (c.occurrences[id]) return chemin;
  if (chemin.length > 32) return null;
  for (const o of Object.keys(c.occurrences)) {
    const r = cheminParent(m, id, o, [...chemin, o]);
    if (r) return r;
  }
  return null;
}

/** Pièces visées et calcul courant : une seule lecture pour la vue, l'aperçu et le panneau. */
export function lectureAssemblageBois(e: EtatAssemblageBois | null | undefined, m: Modele, p: ParametresOutilAssemblageBois | null | undefined): { readonly a?: Id; readonly b?: Id; readonly chemin: readonly Id[]; readonly calcul: ApercuAssemblageBois | null } {
  let a = e?.a, b = e?.b, chemin = e?.chemin ?? [];
  if (p?.edition) {
    const paire = assemblagesBois(m).find((x) => x.id === p.edition)?.paires[0];
    [a, b] = paire ?? [undefined, undefined];
    chemin = (a && cheminParent(m, a)) || [];
  }
  const dans = chemin.at(-1);
  if (!estPiece(m, a, dans)) a = undefined;
  if (!estPiece(m, b, dans)) b = undefined;
  return { ...(a ? { a } : {}), ...(b ? { b } : {}), chemin, calcul: a && b && p ? apercuAssemblageBois(m, a, b, p.type, p.cotes, dans) : null };
}

function confirmer(e: EtatAssemblageBois, ctx: ContexteOutil): Transition<EtatAssemblageBois> {
  const p = ctx.parametresAssemblageBois;
  const l = lectureAssemblageBois(e, ctx.modele, p);
  if (ctx.lecture || !p || !l.a || !l.b) return { etat: e };
  const r = p.edition ? modifierAssemblageBois(ctx.modele, p.edition, p.cotes, ctx.booleens) : assemblerBois(ctx.modele, l.a, l.b, p.type, p.cotes, ctx.booleens, l.chemin.at(-1));
  return r.ok
    ? { etat: initial(), modele: r.modele, operation: p.edition ? "Modifier l'assemblage" : "Assembler deux pièces", ...(l.chemin.at(-1) === ctx.dans ? { selection: [l.a, l.b] } : {}) }
    : { etat: { ...e, erreur: texteRefusAssemblage(r) } };
}

/** Arêtes d'un usinage, dans le monde. */
function aretes(u: UsinageBois, M: Matrice4): Vec3[][] {
  const bas = u.contour.map((p) => appliquer(M, p));
  const haut = u.contour.map((p) => appliquer(M, add(p, u.vecteur)));
  // Un perçage a 48 côtés : quatre génératrices suffisent à le lire.
  const pas = u.contour.length > 8 ? u.contour.length / 4 : 1;
  return [[...bas, bas[0]!], [...haut, haut[0]!], ...bas.flatMap((p, i) => (i % pas === 0 ? [[p, haut[i]!]] : []))];
}

export const MACHINE_ASSEMBLAGE_BOIS: MachineOutil<EtatAssemblageBois> = {
  id: "assemblage-bois",
  initial,
  configurer(e, option, _valeur, ctx) {
    if (option === "confirmer") return confirmer(e, ctx);
    if (option === "inverser" && e.a && e.b) return { etat: { a: e.b, b: e.a, chemin: e.chemin, erreur: null } };
    return { etat: e };
  },
  traiter(e, ev, ctx) {
    if (ev.genre === "echap") return { etat: initial() };
    if (ev.genre === "clic") {
      if (ctx.parametresAssemblageBois?.edition) return { etat: e };
      const { el } = viseeElement(ctx, ev);
      const id = el?.chemin.at(-1);
      const chemin = el?.chemin.slice(0, -1) ?? [];
      if (!id || !estPiece(ctx.modele, id, chemin.at(-1))) return { etat: { ...e, erreur: MOTIFS_ASSEMBLAGE_BOIS.selection } };
      if (!e.a || e.b) return { etat: { a: id, chemin, erreur: null } };
      if (chemin.join("/") !== e.chemin.join("/")) return { etat: { ...e, erreur: ERREUR_CONTEXTE } };
      return id === e.a ? { etat: { ...e, erreur: MOTIFS_ASSEMBLAGE_BOIS["meme-piece"] } } : { etat: { ...e, b: id, erreur: null } };
    }
    if (ev.genre === "touche" && ev.touche === "Entree" && ev.etat === "enfoncee") return confirmer(e, ctx);
    return { etat: e };
  },
  vue(e, ctx) {
    const l = lectureAssemblageBois(e, ctx.modele, ctx.parametresAssemblageBois);
    const M = l.chemin.length ? matriceChemin(ctx.modele, l.chemin) ?? IDENTITE : IDENTITE;
    const k = l.calcul;
    // Une cote pas encore saisie n'est pas une erreur ; un refus du calcul se lit tout de suite.
    const erreur = e.erreur ?? (k && !k.ok && k.motif !== "valeurs" ? texteRefusAssemblage(k) : null);
    return vue(CONSIGNES_ASSEMBLAGE_BOIS[!l.a ? 0 : !l.b ? 1 : 2], null, null, k?.ok ? { faces: [], lignes: [...k.a, ...k.b].flatMap((u) => aretes(u, M)) } : APERCU_VIDE, ctx, erreur);
  },
};
