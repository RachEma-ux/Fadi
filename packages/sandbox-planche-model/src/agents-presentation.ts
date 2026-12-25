/**
 * Présentation donnée à l'assistant de la personne (cas 4, lot C2, volet P, étape 6, lots AP-1 et AP-2 ; plan et maquette
 * visés le 22.12.2026). Pur : ni réseau, ni base, ni horloge.
 *
 * L'assistant lit le plan de vol accepté, l'ambiance et les chiffres du dessin (`presentationPourAgent`), puis propose des
 * changements (`lireDemandePresentation`, `simulerPresentationAgent`). Rien n'est écrit avant l'accord de la personne, qui
 * peut écarter des changements (`restreindrePresentation`).
 *
 * Aucune position du terrain ne sort d'ici, même vers l'assistant du propriétaire : la réponse est composée champ par
 * champ, les stations sont données par rapport à la visée du premier plan (un dessin calé sur des coordonnées du pays
 * livrerait sinon son terrain) et l'altitude des niveaux n'est pas donnée.
 */
import { empreintePlanche } from "./delta.js";
import type { Modele } from "./geometrie-libre.js";
import { planDeVolDe, TEXTE_PLAN_MAX } from "./plan-de-vol.js";
import { INTERRUPTEURS_AMBIANCE, type InterrupteurAmbiance } from "./presentation.js";
import {
  ambianceProposee, appliquerProposition, bilanProposition, chiffresDuModele, controlerProposition, DEMANDE_MAX, ESSAIS_MAX, HYPOTHESE_MAX, HYPOTHESES_MAX, planDeVolPropose,
  type ChangementPlan, type ProblemePropositionPresentation, type PropositionPresentation,
} from "./proposition-presentation.js";
import { add, dist, sub, type Vec3 } from "./vecteur.js";

/** Bornes techniques de lecture (jamais des valeurs de projet) : elles écartent un nombre démesuré, rien d'autre. */
export const PLANS_PROPOSES_MAX = 200;
const COORDONNEE_MAX = 1e6;
const DUREE_MAX = 1e4;
/** Lignes données par genre de chiffres ; le reste est compté. */
export const CHIFFRES_AGENT_MAX = 200;

export interface DemandePresentationAgent {
  readonly versionBase: number;
  readonly presentation: PropositionPresentation;
}

const objet = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const seulement = (o: Record<string, unknown>, cles: readonly string[]) => Object.keys(o).every((k) => cles.includes(k));
/**
 * Texte montré à la personne : ni caractère de contrôle, ni caractère invisible ou de sens d'écriture (il ferait lire
 * autre chose que ce qui serait écrit), ni signe qui ne se voit pas, ni accents empilés. Le retour à la ligne est admis.
 */
const ILLISIBLE = /[^\P{C}\n]|[\u2028\u2029\u2800]|\p{Default_Ignorable_Code_Point}|\p{M}{4,}/u;
const texteLisible = (v: unknown, max: number): v is string =>
  typeof v === "string" && v.length <= max && !ILLISIBLE.test(v) && (v.trim() === "" || /[\p{L}\p{N}\p{P}\p{S}]/u.test(v));
const coordonnee = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && Math.abs(v) <= COORDONNEE_MAX;
const lireVec = (v: unknown): Vec3 | null => (objet(v) && Object.keys(v).length === 3 && coordonnee(v["x"]) && coordonnee(v["y"]) && coordonnee(v["z"]) ? { x: v["x"], y: v["y"], z: v["z"] } : null);

function lireChangement(v: unknown): ChangementPlan | null {
  if (!objet(v) || !seulement(v, ["plan", "duree", "position", "cible", "texte"])) return null;
  const { plan, duree, texte } = v;
  if (typeof plan !== "number" || !Number.isInteger(plan) || plan < 0) return null;
  if (duree !== undefined && !(typeof duree === "number" && duree > 0 && duree <= DUREE_MAX)) return null;
  const position = v["position"] === undefined ? undefined : lireVec(v["position"]);
  const cible = v["cible"] === undefined ? undefined : lireVec(v["cible"]);
  if (position === null || cible === null) return null;
  if (texte !== undefined && texte !== null && !texteLisible(texte, TEXTE_PLAN_MAX)) return null;
  return {
    plan, ...(duree === undefined ? {} : { duree }), ...(position ? { position } : {}), ...(cible ? { cible } : {}),
    ...(texte === undefined ? {} : { texte: texte === null ? null : texte.trim() }),
  };
}

/** Proposition reçue de l'assistant, relue champ par champ (toute clé inconnue la refuse) ; l'essai est compté par le serveur. */
export function lireDemandePresentation(v: unknown): DemandePresentationAgent | null {
  if (!objet(v) || !seulement(v, ["versionBase", "demande", "plans", "ambiance", "hypotheses"])) return null;
  const { versionBase, demande, plans, ambiance, hypotheses } = v;
  if (typeof versionBase !== "number" || !Number.isSafeInteger(versionBase) || versionBase < 1) return null;
  if (!texteLisible(demande, DEMANDE_MAX) || demande.trim() === "") return null;
  if (!Array.isArray(plans) || plans.length > PLANS_PROPOSES_MAX) return null;
  const lus = plans.map(lireChangement);
  if (lus.some((x) => x === null)) return null;
  let allumes: Partial<Record<InterrupteurAmbiance, boolean>> | undefined;
  if (ambiance !== undefined) {
    if (!objet(ambiance) || !seulement(ambiance, INTERRUPTEURS_AMBIANCE) || !Object.values(ambiance).every((x) => typeof x === "boolean")) return null;
    allumes = { ...ambiance } as Partial<Record<InterrupteurAmbiance, boolean>>;
  }
  if (hypotheses !== undefined && !(Array.isArray(hypotheses) && hypotheses.length <= HYPOTHESES_MAX && hypotheses.every((h) => texteLisible(h, HYPOTHESE_MAX) && h.trim() !== ""))) return null;
  return {
    versionBase,
    presentation: {
      demande: demande.trim(), essai: 1, plans: lus as ChangementPlan[], ...(allumes ? { ambiance: allumes } : {}),
      ...(hypotheses === undefined ? {} : { hypotheses: (hypotheses as string[]).map((h) => h.trim()) }),
    },
  };
}

/** Origine des coordonnées données à l'assistant : la visée du premier plan accepté. */
const origine = (m: Modele): Vec3 => planDeVolDe(m)?.plans[0]?.cible ?? { x: 0, y: 0, z: 0 };
const millimetre = (v: Vec3): Vec3 => ({ x: Math.round(v.x * 1e3) / 1e3, y: Math.round(v.y * 1e3) / 1e3, z: Math.round(v.z * 1e3) / 1e3 });
const borner = <T>(xs: readonly T[]) => ({ lignes: xs.slice(0, CHIFFRES_AGENT_MAX), omis: Math.max(0, xs.length - CHIFFRES_AGENT_MAX) });

/** Ce que l'assistant lit de la présentation : plan accepté, ambiance, chiffres citables. Composé champ par champ. */
export function presentationPourAgent(m: Modele) {
  const pv = planDeVolDe(m);
  const o = origine(m);
  const total = pv?.plans.reduce((s, p) => s + p.duree, 0) ?? 0;
  const c = chiffresDuModele(m);
  const a = m.annotations;
  return {
    unite: "m",
    coordonnees: "relatives_visee_premier_plan",
    essaisMax: ESSAIS_MAX,
    planAccepte: pv !== null,
    plans: (pv?.plans ?? []).map((p, i) => ({
      plan: i, nature: p.nature,
      nom: (p.nature === "local" ? a?.locaux?.[p.ref ?? ""]?.nom : p.nature === "niveau" ? a?.niveaux?.[p.ref ?? ""]?.nom : p.nature === "scene" ? a?.scenes?.[p.ref ?? ""]?.nom : undefined) ?? null,
      local: p.nature === "local" ? p.ref ?? null : null,
      duree: p.duree, part: total > 0 ? p.duree / total : 0,
      position: millimetre(sub(p.position, o)), cible: millimetre(sub(p.cible, o)), texte: p.texte ?? null,
    })),
    ambiance: ambianceProposee(m, { demande: "", essai: 1, plans: [] }),
    chiffres: {
      locaux: borner(c.locaux.map((l) => ({ id: l.id, numero: l.numero, nom: l.nom, surface: l.surface, perimetre: l.perimetre, hauteur: l.hauteur, volume: l.volume, dimensions: l.dimensions }))),
      niveaux: borner(c.niveaux.map((n) => ({ id: n.id, nom: n.nom, hauteur: n.hauteur }))),
      baies: borner(c.baies.map((b) => ({ id: b.id, genre: b.genre, largeur: b.largeur, hauteur: b.hauteur, allege: b.allege }))),
      murs: borner(c.murs.map((w) => ({ id: w.id, epaisseur: w.epaisseur, hauteur: w.hauteur }))),
    },
  };
}

export type ChangementPresentation =
  | { readonly cle: string; readonly genre: "duree"; readonly plan: number }
  | { readonly cle: string; readonly genre: "station" | "visee"; readonly plan: number; /** Déplacement (m). */ readonly distance: number }
  | { readonly cle: string; readonly genre: "texte"; readonly plan: number; readonly texte: string | null }
  | { readonly cle: string; readonly genre: "ambiance"; readonly interrupteur: InterrupteurAmbiance; readonly allume: boolean };

/** Changements réels de la proposition, un par ligne à cocher ; ce qui ne change rien n'est pas montré. */
export function changementsPresentation(m: Modele, p: PropositionPresentation): ChangementPresentation[] {
  const b = bilanProposition(m, p);
  const r: ChangementPresentation[] = [];
  const avant = planDeVolDe(m)?.plans, apres = planDeVolPropose(m, p)?.plans;
  const deplacement = (plan: number, champ: "position" | "cible") => { const a = avant?.[plan], z = apres?.[plan]; return a && z ? dist(a[champ], z[champ]) : 0; };
  for (const x of b.plans) {
    const c = p.plans.find((y) => y.plan === x.plan);
    if (!c) continue;
    if (x.champs.includes("duree")) r.push({ cle: `plan:${x.plan}:duree`, genre: "duree", plan: x.plan });
    if (c.position && x.champs.includes("station")) r.push({ cle: `plan:${x.plan}:station`, genre: "station", plan: x.plan, distance: deplacement(x.plan, "position") });
    // La visée qui suit seulement la station n'est pas un second changement.
    if (c.cible && x.champs.includes("visee")) r.push({ cle: `plan:${x.plan}:visee`, genre: "visee", plan: x.plan, distance: deplacement(x.plan, "cible") });
    if (x.champs.includes("texte")) r.push({ cle: `plan:${x.plan}:texte`, genre: "texte", plan: x.plan, texte: x.texte });
  }
  for (const x of b.ambiance) r.push({ cle: `ambiance:${x.interrupteur}`, genre: "ambiance", ...x });
  return r;
}

/** Clé de changement écrite par `changementsPresentation` (contrôle d'entrée du serveur). */
export const CLE_CHANGEMENT_PRESENTATION = /^(?:plan:\d{1,4}:(?:duree|station|visee|texte)|ambiance:[a-z]{1,20})$/;

/** Proposition sans les changements que la personne a décochés. */
export function restreindrePresentation(p: PropositionPresentation, ecartes: readonly string[]): PropositionPresentation {
  if (ecartes.length === 0) return p;
  const non = new Set(ecartes);
  const plans = p.plans.flatMap((c): ChangementPlan[] => {
    const garde = (champ: string) => !non.has(`plan:${c.plan}:${champ}`);
    const r: ChangementPlan = {
      plan: c.plan,
      ...(c.duree !== undefined && garde("duree") ? { duree: c.duree } : {}),
      ...(c.position && garde("station") ? { position: c.position } : {}),
      ...(c.cible && garde("visee") ? { cible: c.cible } : {}),
      ...(c.texte !== undefined && garde("texte") ? { texte: c.texte } : {}),
    };
    return Object.keys(r).length > 1 ? [r] : [];
  });
  const { ambiance, ...reste } = p;
  const allumes = Object.fromEntries(Object.entries(ambiance ?? {}).filter(([k]) => !non.has(`ambiance:${k}`)));
  return { ...reste, plans, ...(Object.keys(allumes).length > 0 ? { ambiance: allumes } : {}) };
}

export type ApercuPresentationAgent =
  | { readonly ok: true; readonly base: string; readonly demande: DemandePresentationAgent }
  | { readonly ok: false; readonly raison: "invalide" | "perimee" | "refusee"; readonly problemes?: readonly ProblemePropositionPresentation[] };

/** Contrôle d'une proposition reçue, sur la version enregistrée ; les stations reviennent dans les coordonnées du dessin. */
export function simulerPresentationAgent(m: Modele, version: number, brut: unknown): ApercuPresentationAgent {
  const lue = lireDemandePresentation(brut);
  if (!lue) return { ok: false, raison: "invalide" };
  if (lue.versionBase !== version) return { ok: false, raison: "perimee" };
  const o = origine(m);
  const plans = lue.presentation.plans.map((c) => ({ ...c, ...(c.position ? { position: add(c.position, o) } : {}), ...(c.cible ? { cible: add(c.cible, o) } : {}) }));
  const presentation = { ...lue.presentation, plans };
  const problemes = controlerProposition(m, presentation);
  if (problemes.length > 0) return { ok: false, raison: "refusee", problemes };
  return { ok: true, base: empreintePlanche(m), demande: { versionBase: version, presentation } };
}

/** Accord de la personne, changements décochés compris ; `null` = la proposition ne tient pas (ou plus) sur ce dessin. */
export function accepterPresentation(m: Modele, p: PropositionPresentation, ecartes: readonly string[]): { readonly modele: Modele; readonly presentation: PropositionPresentation } | null {
  const connus = new Set(changementsPresentation(m, p).map((c) => c.cle));
  if (!ecartes.every((k) => connus.has(k))) return null;
  const presentation = restreindrePresentation(p, ecartes);
  const r = appliquerProposition(m, presentation);
  return r.ok ? { modele: r.modele, presentation } : null;
}
