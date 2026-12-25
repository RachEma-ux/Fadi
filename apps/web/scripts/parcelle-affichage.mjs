/**
 * Adaptation 5 de l'outil Parcelle, appliquée par `extract-parcelle.mjs` : quatre corrections d'affichage.
 *
 * - quand le cadre de la carte change de taille (téléphone tourné, fenêtre réduite, colonne dépliée), la vue garde son
 *   centre au lieu de son coin haut gauche : la parcelle ne sort plus de l'écran ;
 * - « Informations du site » : chaque champ est sous son libellé, « Pays » compris ;
 * - le logo MapTiler, l'avis « Images MapTiler · position indicative » et l'attribution ne se recouvrent plus ;
 * - avant toute parcelle, la carte s'ouvre sur le pays entier.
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
  [
    ".maptiler-logo{padding:2px 5px;background:#ffffffed}",
    `/* Logo MapTiler affiché : l’attribution est à sa droite, l’avis et l’invitation au-dessus ; carte étroite : place pour quatre lignes d’attribution. */
.map-frame:has(.maptiler-logo:not([hidden])) .map-notice{left:10px;bottom:40px;max-width:calc(100% - 20px)}
.map-frame:has(.maptiler-logo:not([hidden])) .connect-prompt{left:10px;bottom:70px}
.map-frame:has(.maptiler-logo:not([hidden])) .leaflet-bottom.leaflet-right{left:118px}
@media(max-width:1100px){
.map-frame:has(.maptiler-logo:not([hidden])) .map-notice{bottom:70px;max-width:calc(100% - 92px)}
.map-frame:has(.maptiler-logo:not([hidden])) .connect-prompt{bottom:112px}
}
.maptiler-logo{padding:2px 5px;background:#ffffffed}`,
  ],
];

/** Vue d'ouverture de la carte, avant toute parcelle. */
export const VUE_OUVERTURE = "worldCopyJump:false}).setView([31.8,-7.1],5)";
const VUE_D_ORIGINE = /worldCopyJump:false\}\)\.setView\(\[[^\]]*\],\d+\)/;

export function adapterAffichage(doc) {
  if (!VUE_D_ORIGINE.test(doc)) throw new Error("affichage : point d'ancrage absent (vue d'ouverture)");
  let out = doc.replace(VUE_D_ORIGINE, () => VUE_OUVERTURE);
  for (const [ancre, remplacement] of REMPLACEMENTS_AFFICHAGE) {
    if (out.split(ancre).length !== 2) throw new Error(`affichage : point d'ancrage absent ou multiple (${ancre.slice(0, 50)}…)`);
    out = out.replace(ancre, () => remplacement);
  }
  return out;
}
