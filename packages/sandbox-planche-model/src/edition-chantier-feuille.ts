import type { Id, Modele } from "./geometrie-libre.js";
import { CHANTIER_VIDE, type ChantierFeuille } from "./chantier-feuille.js";
import { modifierFeuille, type ResultatFeuille } from "./feuilles.js";

export type ActionChantier =
  | { readonly type: "lier"; readonly reserve: Id; readonly fenetre: string }
  | { readonly type: "delier"; readonly reserve: Id }
  | { readonly type: "remarque"; readonly fenetre: string; readonly sommet: Id; readonly texte: string }
  | { readonly type: "retirer-remarque"; readonly id: string }
  | { readonly type: "pv"; readonly reserves: readonly Id[] };

export function modifierChantierFeuille(m: Modele, feuille: Id, action: ActionChantier): ResultatFeuille {
  const f = m.annotations?.feuilles?.[feuille];
  if (!f) return { ok: false, erreur: "absent" };
  const c = f.chantier ?? CHANTIER_VIDE;
  let chantier: ChantierFeuille;
  if (action.type === "lier") {
    if (!m.annotations?.reserves?.[action.reserve] || !f.fenetres.some(w=>w.id===action.fenetre)) return { ok:false, erreur:"absent" };
    chantier={...c,epingles:[...c.epingles.filter(x=>x.reserve!==action.reserve), {reserve:action.reserve,fenetre:action.fenetre}]};
  } else if (action.type === "delier") {
    chantier={...c,epingles:c.epingles.filter(x=>x.reserve!==action.reserve),pv:c.pv.filter(x=>x!==action.reserve)};
  } else if (action.type === "remarque") {
    if (!m.racine.sommets[action.sommet] || !f.fenetres.some(w=>w.id===action.fenetre)) return {ok:false,erreur:"absent"};
    const n=Math.max(0,...c.remarques.map(r=>Number(r.id.slice(1))))+1;
    chantier={...c,remarques:[...c.remarques,{id:`r${n}`,fenetre:action.fenetre,sommet:action.sommet,texte:action.texte.trim(),indice:f.indice}]};
  } else if (action.type === "retirer-remarque") {
    chantier={...c,remarques:c.remarques.filter(r=>r.id!==action.id)};
  } else chantier={...c,pv:[...new Set(action.reserves)]};
  return modifierFeuille(m,feuille,{chantier});
}
