/**
 * Adaptation 5 de l'outil Parcelle, appliquée par `extract-parcelle.mjs` : deux corrections d'affichage.
 *
 * - quand le cadre de la carte change de taille (téléphone tourné, fenêtre réduite, colonne dépliée), la vue garde son
 *   centre au lieu de son coin haut gauche : la parcelle ne sort plus de l'écran ;
 * - « Informations du site » : chaque champ est sous son libellé, « Pays » compris.
 */
export const REMPLACEMENTS_AFFICHAGE = [
  [
    "new ResizeObserver(()=>map.invalidateSize({pan:false})).observe($('map-frame'));",
    "new ResizeObserver(()=>map.invalidateSize({pan:true,animate:false})).observe($('map-frame'));",
  ],
  [
    '<style id="dossier-panels-style">',
    '<style id="site-info-style">\n#site-info-panel .design-grid label{display:grid;gap:6px;min-width:0}\n#site-info-panel .design-grid input{width:100%;min-width:0;box-sizing:border-box}\n</style>\n\n<style id="dossier-panels-style">',
  ],
];

export function adapterAffichage(doc) {
  let out = doc;
  for (const [ancre, remplacement] of REMPLACEMENTS_AFFICHAGE) {
    if (out.split(ancre).length !== 2) throw new Error(`affichage : point d'ancrage absent ou multiple (${ancre.slice(0, 50)}…)`);
    out = out.replace(ancre, () => remplacement);
  }
  return out;
}
