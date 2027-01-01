import type { FenetreVue, Materiau } from "./annotations.js";
import type { Modele } from "./geometrie-libre.js";
import { mesurerLocal } from "./locaux.js";
import { solPlinthesDuLocal, solPlinthesIntacte } from "./sols-plinthes.js";
import type { P2 } from "./plan-vectoriel.js";

export interface RevetementDocumentaire {
  readonly repere: string;
  readonly point: P2;
  readonly sol: { readonly genre: "non-renseigne" | "sans-sol" } |
    { readonly genre: "pose"; readonly epaisseur: number; readonly matiere: Materiau | null };
}
/** Pose uniquement des étiquettes sur le plan d’étage natif ; aucun mur, sol ou fini n’est recréé. */
export function revetementsDocumentaires(m: Modele, w: FenetreVue, cadre: { min: P2; max: P2 }): readonly RevetementDocumentaire[] {
  const niveau = w.etage?.niveau;
  if (w.nature !== "plan-etage" || !niveau) return [];
  const r: RevetementDocumentaire[] = [];
  const locaux = Object.values(m.annotations?.locaux ?? {});
  if (locaux.length > 500) return [];
  for (const l of locaux) {
    // Un local importé a son sol dans un objet : c'est cet objet qui porte la balise et peut être masqué.
    const porteur = l.ifc?.support ? m.racine.occurrences[l.ifc.support.occurrence] : m.racine.faces[l.face];
    if (!porteur || porteur.masquee || (porteur.balise && (w.remplacements?.cachees?.includes(porteur.balise) || m.annotations?.balises[porteur.balise]?.visible === false))) continue;
    const mesure = mesurerLocal(m, l);
    const point = mesure.centre;
    if (!point || mesure.niveau?.id !== niveau ||
        point.x < cadre.min.x || point.x > cadre.max.x || point.y < cadre.min.y || point.y > cadre.max.y) continue;
    const s = solPlinthesDuLocal(m, l.id);
    let sol: RevetementDocumentaire["sol"] = {genre: "non-renseigne"};
    if (s && solPlinthesIntacte(m, s)) {
      if (s.sol === null) sol = {genre: "sans-sol"};
      else {
        const o = s.occurrenceSol && m.racine.occurrences[s.occurrenceSol];
        if (o && !o.masquee) {
          const contenu = m.definitions[o.definition]?.contenu;
          const mats = new Set(Object.values(contenu?.faces ?? {}).map(a => a.materiauRecto ?? o.materiau ?? ""));
          const mat = mats.size === 1 ? m.annotations?.materiaux[[...mats][0]!] : undefined;
          sol = {genre: "pose", epaisseur: s.sol, matiere: mat ?? null};
        }
      }
    }
    r.push({repere: [l.numero, l.nom].filter(Boolean).join(" "), point, sol});
  }
  return r;
}
