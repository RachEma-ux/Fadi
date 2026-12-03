/**
 * Outils de solides (cahier-planche §4.22, §4.23 ; lot 6, MO-4 « booléens de maillage ») — une fabrique, six machines
 * pures : Coque extérieure, Union, Soustraction, Découpe (Trim), Intersection, Scission (Split).
 *
 * « Choisissez le premier solide. » → « Choisissez le second solide. » : chaque clic doit viser un groupe ou composant
 * SOLIDE (fermé, chaque arête bordant deux faces), sinon le motif est annoncé et rien ne change. Au second clic, le
 * moteur booléen injecté par l'interface (`ctx.booleens`, manifold-3d chargé à la demande) combine les maillages
 * monde des deux solides ; le résultat est reconverti en faces planes polygonales et devient un nouveau groupe à la
 * racine ; les solides d'origine disparaissent selon l'outil (Découpe garde le premier). Un seul pas d'annulation.
 * Matières : celles des faces d'origine coplanaires et superposées sont reportées sur les faces du résultat ; la
 * matière du groupe revient par défaut (obs). Sans moteur chargé, les outils le disent.
 *
 * Cas 2 du catalogue, lot 8 : chaque booléen est calculé dans une origine recentrée (n° 68 : le moteur travaille en
 * simple précision, loin de l'origine les sommets dérivaient) et les faces du résultat sont recalées sur les plans des
 * faces d'origine (n° 72 : les cotes d'origine sont gardées).
 */
import { type Id, type Modele, creerGroupeDepuisFaces, effacerEntites } from "../geometrie-libre.js";
import { type Maillage, PasUnSolide, facesDuMaillage, maillageDuSolide, motifNonSolide, volumeDuMaillage } from "../maillage.js";
import { booleenRecentre, plansOrigine, recalerFaces, type PlanOrigine } from "../modelisation-l8.js";
import { contexteSaisie, mesures, messageErreur } from "./commun-formes.js";
import { consigneDe, viseeElement, vueModif } from "./commun-modif.js";
import type { ContexteOutil, MachineOutil, Transition, VueOutil } from "./machine.js";
import { facesOrigine, materiauxDuResultat } from "./report-matieres.js";
import { composerVolume, ErreurVolume } from "../volume-compose.js";
import type { OperationVolume } from "../volume-compose-refs.js";

export { facesOrigine, materiauxDuResultat } from "./report-matieres.js";

export type OperationSolide = "enveloppe-exterieure" | "union" | "soustraction" | "ajuster" | "intersection" | "scinder";

export interface EtatSolide {
  readonly premier: Id | null;
  readonly survol: Id | null;
  readonly erreur: string | null;
}

const initial = (): EtatSolide => ({ premier: null, survol: null, erreur: null });

const NOMS: Readonly<Record<OperationSolide, string>> = {
  "enveloppe-exterieure": "Coque extérieure",
  union: "Union",
  soustraction: "Soustraction",
  ajuster: "Découpe",
  intersection: "Intersection",
  scinder: "Scission",
};

function groupeDepuisMaillage(m: Modele, mesh: Maillage, nom: string, origines: ReturnType<typeof facesOrigine>, plans: readonly PlanOrigine[]): { modele: Modele; occurrence: Id } | null {
  if (mesh.triangles.length === 0 || Math.abs(volumeDuMaillage(mesh)) < 1e-12) return null;
  const faces = recalerFaces(facesDuMaillage(mesh).faces, plans);
  if (faces.length === 0) return null;
  const r = creerGroupeDepuisFaces(m, faces, { nom, materiauxFaces: materiauxDuResultat(faces, origines) });
  return { modele: r.modele, occurrence: r.occurrence };
}

/** Applique l'opération ; retourne le modèle final et les ids des groupes créés. */
export function opererSolides(ctx: ContexteOutil, op: OperationSolide, a: Id, b: Id): { modele: Modele; crees: Id[] } {
  const moteur = ctx.booleens;
  if (!moteur) throw new Error("Le moteur booléen (manifold-3d) n'est pas chargé : les outils de solides sont indisponibles.");
  const m0 = ctx.modele;
  const A = maillageDuSolide(m0, a);
  const B = maillageDuSolide(m0, b);
  const origines = facesOrigine(m0, [a, b]);
  const plans = plansOrigine(m0, [a, b]);
  const union = (x: Maillage, y: Maillage) => booleenRecentre((p, q) => moteur.union(p, q), x, y);
  const difference = (x: Maillage, y: Maillage) => booleenRecentre((p, q) => moteur.difference(p, q), x, y);
  const intersection = (x: Maillage, y: Maillage) => booleenRecentre((p, q) => moteur.intersection(p, q), x, y);
  const o = ctx.dans !== undefined ? { dans: ctx.dans } : {};
  let m = m0;
  const crees: Id[] = [];
  const poser = (mesh: Maillage, nom: string): void => {
    const g = groupeDepuisMaillage(m, mesh, nom, origines, plans);
    if (g) {
      m = g.modele;
      crees.push(g.occurrence);
    }
  };
  switch (op) {
    case "enveloppe-exterieure":
    case "union":
      poser(union(A, B), NOMS[op]);
      m = effacerEntites(m, [a, b], o).modele;
      break;
    case "soustraction":
      poser(difference(B, A), NOMS[op]);
      m = effacerEntites(m, [a, b], o).modele;
      break;
    case "ajuster":
      poser(difference(B, A), NOMS[op]);
      m = effacerEntites(m, [b], o).modele;
      break;
    case "intersection":
      poser(intersection(A, B), NOMS[op]);
      m = effacerEntites(m, [a, b], o).modele;
      break;
    case "scinder":
      poser(difference(A, B), `${NOMS[op]} A − B`);
      poser(intersection(A, B), `${NOMS[op]} A ∩ B`);
      poser(difference(B, A), `${NOMS[op]} B − A`);
      m = effacerEntites(m, [a, b], o).modele;
      break;
  }
  if (crees.length === 0) throw new Error(`${NOMS[op]} : le résultat est vide (les solides ne se recouvrent pas comme il faut).`);
  return { modele: m, crees };
}

/** (F04, lot 1) Outils qui offrent la case « Garder les volumes modifiables ». */
export const OUTILS_VOLUME_MODIFIABLE: readonly OperationSolide[] = ["union", "soustraction", "intersection"];
export const estOperationVolume = (op: string): op is OperationVolume => (OUTILS_VOLUME_MODIFIABLE as readonly string[]).includes(op);

export function creerMachineSolide(op: OperationSolide): MachineOutil<EtatSolide> {
  const id = op;
  const consigne = (i: 0 | 1, ctx: ContexteOutil): string => {
    const c = consigneDe("enveloppe-exterieure", i);
    return ctx.volumesModifiables && estOperationVolume(op) ? `${c} Les volumes resteront modifiables.` : c;
  };
  return {
    id,
    initial,
    traiter(etat, ev, ctx): Transition<EtatSolide> {
      switch (ev.genre) {
        case "survol": {
          const { el, cible } = viseeElement(ctx, ev);
          return { etat: { ...etat, survol: el && cible && cible.genre === "occurrence" ? cible.id : null } };
        }
        case "clic": {
          const { el, cible } = viseeElement(ctx, ev);
          if (!el || !cible || cible.genre !== "occurrence") return { etat: { ...etat, erreur: "Cliquez sur un groupe ou un composant solide." } };
          const motif = motifNonSolide(ctx.modele, cible.id);
          if (motif) return { etat: { ...etat, erreur: `Cet objet n'est pas un solide : ${motif}.` } };
          if (!etat.premier) return { etat: { ...etat, premier: cible.id, erreur: null } };
          if (etat.premier === cible.id) return { etat: { ...etat, erreur: "Choisissez un second solide différent du premier." } };
          try {
            if (ctx.volumesModifiables && estOperationVolume(op)) {
              if (!ctx.booleens) throw new Error("Le moteur booléen (manifold-3d) n'est pas chargé : les outils de solides sont indisponibles.");
              const o = ctx.dans !== undefined ? { dans: ctx.dans } : {};
              const r = composerVolume(ctx.modele, ctx.booleens, op, etat.premier, cible.id, o);
              return { etat: initial(), modele: r.modele, selection: [r.occurrence], operation: NOMS[op] };
            }
            const r = opererSolides(ctx, op, etat.premier, cible.id);
            return { etat: initial(), modele: r.modele, selection: r.crees, operation: NOMS[op] };
          } catch (err) {
            return { etat: { ...etat, premier: null, erreur: err instanceof PasUnSolide || err instanceof ErreurVolume ? err.message : messageErreur(err) } };
          }
        }
        case "echap":
          return { etat: initial() };
        case "saisie":
          return { etat: { ...etat, erreur: "Le champ Mesures n'est pas utilisé par les outils de solides." } };
        case "touche":
        case "appui":
        case "glisser":
        case "relache":
          return { etat };
      }
    },
    vue(etat, ctx): VueOutil {
      const sansMoteur = ctx.booleens ? null : "Moteur booléen non chargé : les outils de solides sont indisponibles.";
      return vueModif({ consigne: consigne(etat.premier ? 1 : 0, ctx), mesures: mesures("Mesures", "", contexteSaisie("aucune", ctx)), survol: etat.survol ? [etat.survol] : [], selection: etat.premier ? [etat.premier, ...ctx.selection.filter((x) => x !== etat.premier)] : ctx.selection, ctx, erreur: etat.erreur ?? sansMoteur });
    },
  };
}

export const MACHINES_SOLIDES: readonly MachineOutil<EtatSolide>[] = (["enveloppe-exterieure", "union", "soustraction", "ajuster", "intersection", "scinder"] as const).map(creerMachineSolide);
