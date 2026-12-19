/** F10.C2.2 : opérations de dessin sur le papier, jamais sur les sommets ou les vues du modèle. */
import { modifierFeuille, type ResultatFeuille } from "./feuilles.js";
import { HABILLAGES_FEUILLE_MAX, estHabillageFeuille, type DessinHabillageFeuille } from "./habillage-feuille.js";
import type { Id, Modele } from "./geometrie-libre.js";

export function poserHabillageFeuille(m: Modele, feuille: Id, dessin: DessinHabillageFeuille): ResultatFeuille {
  const f = m.annotations?.feuilles?.[feuille];
  if (!f) return { ok: false, erreur: "absent" };
  const existants = f.habillages ?? [];
  if (existants.length >= HABILLAGES_FEUILLE_MAX) return { ok: false, erreur: "limite" };
  const ids = new Set(existants.map(h => h.id));
  let n = 1;
  while (ids.has(`hb${n}`)) n++;
  const h = { ...dessin, id: `hb${n}` };
  if (!estHabillageFeuille(h)) return { ok: false, erreur: "position" };
  return modifierFeuille(m,feuille,{ habillages:[...existants,h] });
}

export function retirerHabillageFeuille(m: Modele, feuille: Id, id: string): ResultatFeuille {
  const f = m.annotations?.feuilles?.[feuille];
  const h = f?.habillages;
  if (!h?.some(x => x.id === id)) return { ok: false, erreur: "absent" };
  return modifierFeuille(m,feuille,{ habillages:h.filter(x => x.id !== id) });
}
