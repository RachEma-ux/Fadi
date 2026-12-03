/**
 * Outil Panneau (famille F08, lot 0 ; maquette `f08-lot0a-panneau.png` ; statut `fadi` au catalogue) — machine pure.
 *
 * Trois clics : l'origine (plan inféré : face survolée, sinon plan de travail), la direction de la longueur, la largeur.
 * Le panneau est posé au 3ᵉ clic, dans son propre groupe, de l'épaisseur saisie, du côté de la normale du plan (Tab
 * inverse le côté). Champ Mesures : « longueur ; largeur ; épaisseur » (ou une seule valeur à l'étape en cours ; à la
 * 1ʳᵉ étape, une valeur seule est l'épaisseur), puis « retrait x » recule les quatre chants. Après la pose, l'outil reste
 * actif et reprend l'épaisseur, le retrait et le côté (« panneau suivant ») ; la matière est celle de la palette active,
 * dont l'épaisseur déclarée sert d'épaisseur tant qu'aucune n'est tapée. Fadi ne fournit aucune épaisseur.
 */
import type { Inference } from "../inference.js";
import { inverserMatrice, matriceChemin } from "../geometrie-libre.js";
import { poserPanneau } from "../panneaux-bois.js";
import { analyserSaisie } from "../saisie-vcb.js";
import { type Vec3, AXE_Z, TOL, add, cross, dot, len, normalize, scale, sub } from "../vecteur.js";
import { APERCU_VIDE, axesDuPlan, contexteSaisie, mesures, sepListe, viserLibre, viserSurPlan, vue } from "./commun-formes.js";
import { enLocal, ERREUR_CONTEXTE_DEFORME } from "./commun-modif.js";
import type { ContexteOutil, EvenementOutil, MachineOutil, Transition, VueOutil } from "./machine.js";
import { cheminContexte, optionsDans } from "./selection.js";

export const ID_PANNEAU = "panneau";

export const CONSIGNE_PANNEAU_1 = "Cliquez l'origine du panneau, ou tapez son épaisseur.";
export const CONSIGNE_PANNEAU_2 = "Cliquez la direction de la longueur, ou tapez « longueur ; largeur ; épaisseur ».";
export const CONSIGNE_PANNEAU_3 = "Cliquez la largeur (3ᵉ point) ou tapez les cotes · Tab inverse l'épaisseur · Échap annule.";
export const ERREUR_PANNEAU_EPAISSEUR = "Tapez d'abord l'épaisseur du panneau (une valeur seule, ou « longueur ; largeur ; épaisseur »).";
export const ERREUR_PANNEAU_ORIGINE = "Cliquez d'abord l'origine du panneau.";
export const ERREUR_PANNEAU_COTES = "Les cotes d'un panneau doivent être des longueurs positives.";
export const ERREUR_PANNEAU_SAISIE = "Tapez « longueur ; largeur ; épaisseur », une seule valeur, ou « retrait x ».";

export interface EtatPanneau {
  readonly etape: 1 | 2 | 3;
  readonly p1: Vec3 | null;
  /** Normale du plan du panneau (face cliquée, sinon plan de travail). */
  readonly normale: Vec3;
  /** Direction de la longueur par défaut (axe rouge du plan) pour une saisie sans clic. */
  readonly base: Vec3;
  /** Vecteur de la longueur, figé à l'étape 3. */
  readonly cote1: Vec3 | null;
  /** Largeur signée, le long de `normale × longueur` (négative : de l'autre côté). */
  readonly largeur: number | null;
  /** Épaisseur tapée (m) ; `null` = celle de la matière active si déclarée. */
  readonly epaisseur: number | null;
  readonly retrait: number;
  /** Tab : l'épaisseur va du côté opposé à la normale. */
  readonly inverse: boolean;
  readonly inference: Inference | null;
  readonly erreur: string | null;
  readonly note: string | null;
}

const initial = (): EtatPanneau => ({ etape: 1, p1: null, normale: AXE_Z, base: axesDuPlan(AXE_Z).u, cote1: null, largeur: null, epaisseur: null, retrait: 0, inverse: false, inference: null, erreur: null, note: null });
const retour = (e: EtatPanneau): EtatPanneau => ({ ...e, etape: 1, p1: null, cote1: null, largeur: null });

/** Épaisseur en vigueur : tapée, sinon celle déclarée sur la matière active. */
export function epaisseurPanneau(e: EtatPanneau, ctx: ContexteOutil): number | null {
  if (e.epaisseur !== null) return e.epaisseur;
  const m = ctx.materiauCourant ? ctx.modele.annotations?.materiaux[ctx.materiauCourant] : undefined;
  return m?.epaisseur ?? null;
}

const perp = (e: EtatPanneau, d1: Vec3): Vec3 => normalize(cross(normalize(e.normale), normalize(d1)));

/** Pose : longueur `cote1`, largeur signée `w` ; un pas « Panneau », le panneau sélectionné, l'outil reste actif. */
function creer(e: EtatPanneau, ctx: ContexteOutil, cote1: Vec3, w: number): Transition<EtatPanneau> {
  const epaisseur = epaisseurPanneau(e, ctx);
  if (epaisseur === null) return { etat: { ...e, cote1, largeur: w, etape: 3, erreur: ERREUR_PANNEAU_EPAISSEUR } };
  const p1 = e.p1 as Vec3;
  const x = normalize(cote1);
  const y = scale(perp(e, cote1), w < 0 ? -1 : 1);
  const z = scale(normalize(e.normale), e.inverse ? -1 : 1);
  // Transforme le repère et toutes les dimensions monde, retrait compris. Une similitude (miroir compris)
  // préserve la boîte ; une déformation anisotrope ne doit pas produire des dimensions mensongères.
  if (ctx.dans !== undefined) {
    const M = matriceChemin(ctx.modele, cheminContexte(ctx));
    if (!M || !inverserMatrice(M)) return { etat: { ...e, erreur: ERREUR_CONTEXTE_DEFORME } };
  }
  const L = enLocal(ctx);
  const lx = L.vecteur(p1, x);
  const ly = L.vecteur(p1, y);
  const lz = L.vecteur(p1, z);
  const k = len(lx);
  const [u, v, n] = [normalize(lx), normalize(ly), normalize(lz)] as [Vec3, Vec3, Vec3];
  if (!Number.isFinite(k) || k <= Number.EPSILON ||
      Math.abs(len(ly) / k - 1) > 1e-8 || Math.abs(len(lz) / k - 1) > 1e-8 ||
      Math.max(Math.abs(dot(u, v)), Math.abs(dot(u, n)), Math.abs(dot(v, n))) > 1e-8) {
    return { etat: { ...e, erreur: ERREUR_CONTEXTE_DEFORME } };
  }
  const r = poserPanneau(
    ctx.modele,
    { origine: L.point(p1), x: u, y: v, z: n },
    { longueur: len(cote1) * k, largeur: Math.abs(w) * k, epaisseur: epaisseur * k, retrait: e.retrait * k },
    { ...optionsDans(ctx), ...(ctx.materiauCourant ? { materiau: ctx.materiauCourant } : {}) },
  );
  if (!r.ok) return { etat: { ...e, erreur: ERREUR_PANNEAU_COTES } };
  return { etat: { ...retour(e), erreur: null, note: null }, modele: r.modele, selection: [r.occurrence], operation: "Panneau" };
}

/** Lit une longueur positive (unités et virgule du projet). */
function longueur(texte: string, ctx: ContexteOutil): number | null {
  const r = analyserSaisie(texte, contexteSaisie("longueur", ctx));
  return r.genre === "longueur" && Number.isFinite(r.valeur) ? r.valeur : null;
}

function saisir(e: EtatPanneau, texte: string, ctx: ContexteOutil): Transition<EtatPanneau> {
  const t = texte.trim();
  const ret = /^retrait\s+(.+)$/i.exec(t);
  if (ret) {
    const v = longueur(ret[1]!, ctx);
    if (v === null || v < 0) return { etat: { ...e, erreur: ERREUR_PANNEAU_COTES } };
    return { etat: { ...e, retrait: v, erreur: null } };
  }
  const sep = sepListe(ctx.separateurDecimal).trim();
  const parts = t.split(sep).map((x) => x.trim()).filter((x) => x !== "");
  if (parts.length < 1 || parts.length > 3) return { etat: { ...e, erreur: ERREUR_PANNEAU_SAISIE } };
  const v = parts.map((x) => longueur(x, ctx));
  if (v.some((x) => x === null || x <= TOL)) return { etat: { ...e, erreur: ERREUR_PANNEAU_COTES } };
  const [a, b, c] = v as number[];
  if (e.etape === 1) {
    if (parts.length !== 1) return { etat: { ...e, erreur: ERREUR_PANNEAU_ORIGINE } };
    return { etat: { ...e, epaisseur: a!, erreur: null } };
  }
  const e2: EtatPanneau = parts.length === 3 ? { ...e, epaisseur: c!, erreur: null } : { ...e, erreur: null };
  const p1 = e.p1 as Vec3;
  if (e.etape === 2) {
    // Direction : celle du curseur dans le plan, sinon l'axe rouge du plan.
    const vers = e.inference ? sub(e.inference.point, p1) : null;
    const dir = vers && len(vers) > TOL ? normalize(vers) : e.base;
    const cote1 = scale(dir, a!);
    if (parts.length === 1) return { etat: { ...e2, etape: 3, cote1, largeur: null } };
    return creer(e2, ctx, cote1, b!);
  }
  const cote1 = e.cote1 as Vec3;
  const signe = e.largeur !== null && e.largeur < 0 ? -1 : 1;
  if (parts.length === 1) return creer(e2, ctx, cote1, signe * a!);
  // Étape 3 : « longueur ; largeur [; épaisseur] » redonne aussi la longueur, dans la direction figée.
  return creer(e2, ctx, scale(normalize(cote1), a!), signe * b!);
}

function traiter(etat0: EtatPanneau, ev: EvenementOutil, ctx: ContexteOutil): Transition<EtatPanneau> {
  const etat: EtatPanneau = { ...etat0, erreur: null };
  switch (ev.genre) {
    case "survol":
    case "clic": {
      if (etat.etape === 1) {
        const { inference, normale } = viserLibre(ctx, ev);
        if (ev.genre === "survol") return { etat: { ...etat, inference } };
        const n = normalize(normale);
        return { etat: { ...retour(etat), etape: 2, p1: inference.point, normale: n, base: axesDuPlan(n, ctx.repere).u, inference } };
      }
      const p1 = etat.p1 as Vec3;
      if (etat.etape === 2) {
        const inf = viserSurPlan(ctx, ev, { origine: p1, normale: etat.normale }, p1, false);
        const v = sub(inf.point, p1);
        if (ev.genre === "survol" || len(v) <= TOL) return { etat: { ...etat, inference: inf } };
        return { etat: { ...etat, inference: inf, etape: 3, cote1: v, largeur: null } };
      }
      const cote1 = etat.cote1 as Vec3;
      const coin2 = add(p1, cote1);
      const inf = viserSurPlan(ctx, ev, { origine: p1, normale: etat.normale }, coin2, false);
      const w = dot(sub(inf.point, coin2), perp(etat, cote1));
      const suivant: EtatPanneau = { ...etat, inference: inf, largeur: Math.abs(w) > TOL ? w : etat.largeur };
      if (ev.genre === "survol" || Math.abs(w) <= TOL) return { etat: suivant };
      return creer(suivant, ctx, cote1, w);
    }
    case "touche":
      if (ev.touche === "Tab" && ev.etat === "enfoncee") return { etat: { ...etat, inverse: !etat.inverse } };
      return { etat };
    case "saisie":
      return saisir(etat, ev.texte, ctx);
    case "echap":
      return { etat: retour(etat) };
    default:
      return { etat };
  }
}

/** Les six faces de la boîte en aperçu (monde) : rectangle `a, a + u, a + u + v, a + v` épaissi de `t`. */
function boite(a: Vec3, u: Vec3, v: Vec3, t: Vec3): Vec3[][] {
  const b = [a, add(a, u), add(add(a, u), v), add(a, v)];
  const h = b.map((p) => add(p, t));
  return [b, h, ...[0, 1, 2, 3].map((i) => [b[i]!, b[(i + 1) % 4]!, h[(i + 1) % 4]!, h[i]!])];
}

function vuePanneau(etat: EtatPanneau, ctx: ContexteOutil): VueOutil {
  const sep = ctx.separateurDecimal;
  const ep = epaisseurPanneau(etat, ctx);
  const mm = (x: number) => String(Math.round(x * 10000) / 10).replace(".", sep);
  const m = (x: number) => (Math.round(x * 1000) / 1000).toString().replace(".", sep);
  const L = etat.cote1 ? len(etat.cote1) : etat.etape === 2 && etat.p1 && etat.inference ? len(sub(etat.inference.point, etat.p1)) : null;
  const l = etat.largeur !== null ? Math.abs(etat.largeur) : null;
  const liste = sepListe(sep);
  const valeur = [L, l, ep].every((x) => x !== null) ? [L, l, ep].map((x) => m(x as number)).join(liste) : ep !== null && etat.etape === 1 ? m(ep) : "";
  const consigne = etat.etape === 1 ? CONSIGNE_PANNEAU_1 : etat.etape === 2 ? CONSIGNE_PANNEAU_2 : CONSIGNE_PANNEAU_3;
  const mes = mesures("Longueur ; largeur ; épaisseur", valeur, contexteSaisie("longueur", ctx));
  let apercu: VueOutil["apercu"] = APERCU_VIDE;
  let etiquettes: { point: Vec3; texte: string }[] = [];
  if (etat.p1 && etat.etape === 2 && etat.inference) apercu = { lignes: [[etat.p1, etat.inference.point]], faces: [] };
  if (etat.p1 && etat.etape === 3 && etat.cote1) {
    const v = etat.largeur !== null ? scale(perp(etat, etat.cote1), etat.largeur) : null;
    if (v) {
      const t = scale(normalize(etat.normale), (etat.inverse ? -1 : 1) * (ep ?? 0));
      const faces = ep !== null ? boite(etat.p1, etat.cote1, v, t) : [[etat.p1, add(etat.p1, etat.cote1), add(add(etat.p1, etat.cote1), v), add(etat.p1, v)]];
      apercu = { lignes: faces.map((f) => [...f, f[0]!]), faces };
      if (L !== null && l !== null) etiquettes = [{ point: add(etat.p1, scale(add(etat.cote1, v), 0.5)), texte: `${mm(L)} × ${mm(l)} × ${ep !== null ? mm(ep) : "?"} mm` }];
    } else apercu = { lignes: [[etat.p1, add(etat.p1, etat.cote1)]], faces: [] };
  }
  const base = vue(consigne, mes, etat.inference, { ...apercu, ...(etiquettes.length ? { etiquettes } : {}) }, ctx, etat.erreur);
  const note = `Épaisseur : ${ep !== null ? `${mm(ep)} mm` : "à taper"}${etat.inverse ? " (côté inversé)" : ""}${etat.retrait > 0 ? ` · retrait ${mm(etat.retrait)} mm` : ""}.`;
  return { ...base, note };
}

export const MACHINE_PANNEAU: MachineOutil<EtatPanneau> = { id: ID_PANNEAU, initial, traiter, vue: vuePanneau };
