/**
 * Adaptation 8 de l'outil Parcelle, appliquée par `extract-parcelle.mjs` : l'outil se lit et s'exporte en anglais.
 *
 * Le français reste la langue source. Quand Fadi est en anglais, la page hôte traduit l'affichage de l'outil avec le
 * dictionnaire `src/lib/i18n/parcelle-en.json` (`traduireParcelle`) et pose `window.parcelleTraduire` dans l'outil, pour
 * ce qui ne passe pas par l'écran : les fichiers exportés. Sans traducteur, rien ne change.
 *
 * - Un nom saisi (parcelle, voie, repère, fichier) porte `translate="no"` : une voie nommée « Source » garde son nom.
 * - Dans un fichier exporté, seuls les libellés écrits par l'outil sont traduits ; les identifiants, les clés, les valeurs
 *   du contrat Design Parcel et les noms saisis ne changent pas, et le fichier se relit dans les deux langues.
 */

/** Traductions d'un fichier exporté, `window.ParcelExport` dans l'outil. `t()` rend le traducteur, ou rien en français. */
export function outilsExport(t) {
  const dire = (s) => t()?.(s) ?? s;
  /** Textes écrits par l'outil dans un objet JSON : méthodes de calcul, contrôles, note de position. */
  const CLES = new Set(["method", "blocking", "notes", "position_note"]);
  /** Phrase de l'outil dans un champ qui peut aussi porter un texte saisi : reconnue entière. */
  const PROPRES = /^CRS métrique sélectionné$/;
  const objet = (v, cle = "") =>
    typeof v === "string" ? (CLES.has(cle) || PROPRES.test(v) ? dire(v) : v)
    : Array.isArray(v) ? v.map((x) => objet(x, cle))
    : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, objet(x, k)]))
    : v;
  const ENTITES = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&apos;": "'" };
  const lire = (s) => s.replace(/&(?:amp|lt|gt|quot|apos);/g, (e) => ENTITES[e]);
  const ecrire = (s) => s.replace(/[&<>"']/g, (c) => Object.keys(ENTITES).find((e) => ENTITES[e] === c));
  const balise = (_x, avant, texte, apres) => avant + ecrire(dire(lire(texte))) + apres;
  /** Descriptions d'un KML et noms composés par l'outil ; un nom saisi n'est jamais touché. */
  const kml = (s) =>
    !t() ? s : s
      .replace(/(<description>)([^<]*)(<\/description>)/g, balise)
      .replace(/(<name>)((?:Axe calculé|Rappel|Repère) · [^<]*)(<\/name>)/g, balise)
      .replace(/(<Placemark id="parcel-boundary"><name>)([^<]*)(<\/name>)/g, balise)
      .replace(/(<Placemark id="building-footprint"><name>)(Bâtiment)(<\/name>)/g, balise);
  return { dire, objet, kml, coordonnee: (n) => (t() ? String(n) : String(n).replace(".", ",")) };
}

const ANCRE_MODULE = '<script data-source="geometry.js">';
const MODULE = `<script data-source="parcelle-anglais.js">/* Fichiers exportés dans la langue de Fadi (parcelle-anglais.mjs) ; en français, rien ne change. */
window.ParcelExport=(${outilsExport.toString()})(()=>window.parcelleTraduire);
</script>`;

/** [ancre, remplacement] : chaque ancre est unique dans le document. */
export const REMPLACEMENTS_ANGLAIS = [
  [ANCRE_MODULE, MODULE + ANCRE_MODULE],
  // Noms saisis, affichés tels quels.
  ["span.textContent=item.text;span.style", "span.textContent=item.text;span.translate=item.kind==='dimension';span.style"],
  ["label.textContent=name;label.style.color", "label.textContent=name;label.translate=false;label.style.color"],
  ["popup.textContent=name||'Objet Google Earth';", "popup.textContent=name||'Objet Google Earth';popup.translate=!name;"],
  ["heading.append(el('strong',null,segment.labels[i]),", "const axe=el('strong',null,segment.labels[i]);axe.title=name;axe.translate=false;heading.append(axe,"],
  ["+fmt(segment.distance)+' m'));heading.title=name;", "+fmt(segment.distance)+' m'));"],
  ["sub.dataset.roadName=road.id;", "sub.dataset.roadName=road.id;sub.translate=false;"],
  ["const source=node('td',file.sourceFilename||'—','parcel-list-source');", "const source=node('td',file.sourceFilename||'—','parcel-list-source');source.translate=!file.sourceFilename;"],
  ["open.append(number,node('span',file.name||'Sans nom','parcel-list-name'));", "const nom=node('span',file.name||'Sans nom','parcel-list-name');nom.translate=!file.name;open.append(number,nom);"],
  ["summary=el('summary',r.name||r.id);fold.append(summary);", "summary=el('summary',r.name||r.id);summary.translate=false;fold.append(summary);"],
  ["$('import-filename').textContent=file.name;", "$('import-filename').textContent=file.name;$('import-filename').translate=false;"],
  ["option.textContent=road.name.value||road.road_id.value;", "option.textContent=road.name.value||road.road_id.value;option.translate=false;"],
  // Fichiers exportés.
  ["const format=n=>new Intl.NumberFormat('fr-FR',{minimumFractionDigits:2,maximumFractionDigits:2}).format(n)+' m';\n  const cleanText", "const format=n=>new Intl.NumberFormat(window.parcelleTraduire?'en-GB':'fr-FR',{minimumFractionDigits:2,maximumFractionDigits:2}).format(n)+' m';\n  const cleanText"],
  ["    if(!assets.size)return {data:kml,ext:'kml',", "    if(!assets.size)return {data:ParcelExport.kml(kml),ext:'kml',"],
  ["const zip=new Zip();zip.file('doc.kml',kml);", "const zip=new Zip();zip.file('doc.kml',ParcelExport.kml(kml));"],
  ["{...snapshot,designParcel:report,position_note:projectionWarning}", "{...snapshot,...ParcelExport.objet({designParcel:report,position_note:projectionWarning})}"],
  ["data=atelier.kml;", "data=ParcelExport.kml(atelier.kml);"],
  ["{data=JSON.stringify(report,null,2);mime='application/json';ext='json';suffix=report.export_state==='draft'?'_DesignParcel_BROUILLON':'_DesignParcel';}", "{data=JSON.stringify(ParcelExport.objet(report),null,2);mime='application/json';ext='json';suffix='_DesignParcel'+(report.export_state==='draft'?ParcelExport.dire('_BROUILLON'):'');}"],
  ["{data=JSON.stringify(report.qa,null,2);", "{data=JSON.stringify(ParcelExport.objet(report.qa),null,2);"],
  ["data=window.DesignParcel.kml(report);mime='application/vnd.google-earth.kml+xml';ext='kml';suffix=report.export_state==='draft'?'_DesignParcel_BROUILLON':'_DesignParcel';", "data=ParcelExport.kml(window.DesignParcel.kml(report));mime='application/vnd.google-earth.kml+xml';ext='kml';suffix='_DesignParcel'+(report.export_state==='draft'?ParcelExport.dire('_BROUILLON'):'');"],
  ["zip.file('design-parcel.json',JSON.stringify(report,null,2));zip.file('qa.json',JSON.stringify(report.qa,null,2));", "zip.file('design-parcel.json',JSON.stringify(ParcelExport.objet(report),null,2));zip.file('qa.json',JSON.stringify(ParcelExport.objet(report.qa),null,2));"],
  ["zip.file('README.txt','Design Parcel 2.0\\nContrat canonique : design-parcel.json et ExtendedData/Data[@name=design_parcel] de doc.kml.\\nLe lecteur doit recalculer les valeurs dérivables et conserver provided_value. Lire origin, confidence, status et validation séparément.\\nLes géométries de présentation ne sont pas des données cadastrales.\\nLe lecteur V13 doit implémenter ce contrat versionné.\\n')", "zip.file('README.txt',['Design Parcel 2.0','Contrat canonique : design-parcel.json et ExtendedData/Data[@name=design_parcel] de doc.kml.','Le lecteur doit recalculer les valeurs dérivables et conserver provided_value. Lire origin, confidence, status et validation séparément.','Les géométries de présentation ne sont pas des données cadastrales.','Le lecteur V13 doit implémenter ce contrat versionné.',''].map(ParcelExport.dire).join('\\n'))"],
  ["geo.design_parcel=report;", "geo.design_parcel=ParcelExport.objet(report);geo.features[0].properties.position_note=ParcelExport.dire(geo.features[0].properties.position_note);"],
  ["data='\\uFEFFBorne;X;Y\\r\\n'", "data='\\uFEFF'+ParcelExport.dire('Borne')+';X;Y\\r\\n'"],
  ["cell(p.x.toString().replace('.',',')),cell(p.y.toString().replace('.',','))", "cell(ParcelExport.coordonnee(p.x)),cell(ParcelExport.coordonnee(p.y))"],
  ["suffix='_Bornes';", "suffix=ParcelExport.dire('_Bornes');"],
];

const BULLES = /setCustomValidity\((e\.message|text|valid\?'':'[^']*')\)/g;

export function adapterAnglais(doc) {
  let out = doc;
  for (const [ancre, remplacement] of REMPLACEMENTS_ANGLAIS) {
    if (out.split(ancre).length !== 2) throw new Error(`anglais : point d'ancrage absent ou multiple (${ancre.slice(0, 60)}…)`);
    out = out.replace(ancre, () => remplacement);
  }
  // Bulle de refus du navigateur : écrite par l'outil, hors de portée de la traduction de la page.
  return out.replace(BULLES, (_x, message) => `setCustomValidity(ParcelExport.dire(${message}))`);
}
