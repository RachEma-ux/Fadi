/** F10 · Documents issus des solides natifs, sans seconde construction de l'escalier. */
import { niveauFini } from "./escaliers.js";
import { donneesFicheObjet } from "./fiche-objet-geometrie.js";
import { boiteOccurrence, estSolide, type Id, type Modele } from "./geometrie-libre.js";
import { lireEscalierNatifParOccurrence } from "./objet-escalier-v2.js";
import { projeterPlan } from "./plan-vectoriel.js";
import { dot, len, scale, TOL, v3, type Vec3 } from "./vecteur.js";

const refus = (motif: string) => ({ ok: false, erreur: "non-evaluee", motif } as const);

/** Garder les transformations natives et exclure les axes libres du dessin physique. */
export function isolerEscalier(m: Modele, occurrence: Id) {
  const lu = lireEscalierNatifParOccurrence(m,occurrence);
  const o = m.racine.occurrences[occurrence];
  if (!lu || lu.geometrie !== "intacte" || !o || o.masquee || (o.balise && m.annotations?.balises?.[o.balise]?.visible !== true))
    return refus("escalier absent, ambigu, masqué ou périmé");
  const d = m.definitions[o.definition];
  if (!d) return refus("définition absente");
  let definitions = m.definitions;
  const solides: Id[] = [];
  if (lu.genre === "droit") {
    const e = lu.objet;
    const bas = niveauFini(m.annotations?.niveaux?.[e.depart]), haut = niveauFini(m.annotations?.niveaux?.[e.arrivee]);
    const boite = boiteOccurrence(m,occurrence);
    if (!boite || !estSolide(m,occurrence) || o.niveau !== e.depart || bas === null || haut === null || !(haut > bas) ||
        Math.abs(e.a.z-bas) > TOL || Math.abs(boite.max.z-(bas+(haut-bas)*(e.contremarches-1)/e.contremarches)) > TOL)
      return refus("volée droite ou niveaux finis incohérents");
    solides.push(occurrence);
  } else {
    const enfants = Object.values(d.contenu.occurrences);
    for (const enfant of enfants) {
      const c = m.definitions[enfant.definition]?.contenu;
      if (!c) return refus("définition de pièce absente");
      if (!Object.keys(c.faces).length && !Object.keys(c.occurrences).length) continue;
      if (enfant.masquee || (enfant.balise && m.annotations?.balises?.[enfant.balise]?.visible !== true))
        return refus("pièce absente ou masquée");
      if (!estSolide(m,enfant.id)) return refus("pièce non solide");
      solides.push(enfant.id);
    }
    if (!solides.length) return refus("aucune pièce solide");
    const occurrences = Object.fromEntries(solides.map(id => [id,d.contenu.occurrences[id]!]));
    definitions = { ...definitions, [d.id]: { ...d, contenu: { ...d.contenu, occurrences } } };
  }
  const isole: Modele = { ...m, definitions, racine: {
    sommets: {}, aretes: {}, courbes: {}, faces: {}, occurrences: { [occurrence]: o },
  } };
  return { ok: true, isole, lu, solides } as const;
}

/** Le plan de coupe est désigné explicitement, même si une autre coupe est active. */
export function projeterEscalierF10(m: Modele, occurrence: Id, planId: Id) {
  const p = m.annotations?.plansDeCoupe?.[planId];
  const fini = (a: Vec3) => a && [a.x,a.y,a.z].every(Number.isFinite);
  if (!p || p.id !== planId) return refus("plan de coupe absent ou identité invalide");
  if (typeof p.inverse !== "boolean") return refus("sens de coupe absent ou invalide");
  if (p.profondeur !== undefined && (!Number.isFinite(p.profondeur) || p.profondeur <= 0))
    return refus("profondeur de coupe invalide");
  if (p.balise && m.annotations?.balises?.[p.balise]?.visible !== true) return refus("balise du plan absente ou masquée");
  if (![p.origine,p.normale,p.u,p.w].every(fini) ||
      ![p.normale,p.u,p.w].every(a => Math.abs(len(a)-1) <= TOL) ||
      [dot(p.normale,p.u),dot(p.normale,p.w),dot(p.u,p.w)].some(x => Math.abs(x) > TOL))
    return refus("plan de coupe absent ou repère invalide");
  const source = isolerEscalier(m,occurrence);
  if (!source.ok) return source;
  const { isole, lu, solides } = source;
  const fiche = donneesFicheObjet(isole,occurrence);
  if (!fiche.ok) return refus(fiche.erreur);
  const plan = projeterPlan(isole,{ direction: v3(0,0,-1), haut: v3(0,1,0) },{ plan: null, terrains: [] });
  const coupe = projeterPlan(isole,{ direction: scale(p.normale,p.inverse ? 1 : -1), haut: p.w },{ plan: p, terrains: [] });
  if (!plan.cadre || !plan.traits.length) return refus("plan vide");
  if (coupe.ouvertes?.length) return refus("coupe ouverte");
  if (!coupe.cadre || !coupe.poches.length) return refus("coupe vide");
  return { ok: true, escalier: lu.objet.id, occurrence, signature: lu.objet.signature, planId, solides,
    fiche: fiche.donnees, plan, coupe } as const;
}
