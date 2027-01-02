/**
 * Adaptation 7 de l'outil Parcelle, appliquée par `extract-parcelle.mjs` : l'exemple est fictif et le document ne porte
 * plus la position de la parcelle 118, qu'il servait à quiconque ouvrait l'outil.
 *
 * - l'exemple est « Parcelle d'exemple (fictive) » : quatre bornes rondes, en mer, sans document source ni voie ;
 * - sa provenance est `fictif` ; la source `s01` reste réservée aux parcelles déjà enregistrées, qui s'ouvrent comme avant ;
 * - aucune voie ni distance réglementaire ne se déduit plus de la forme d'une parcelle importée : elle reste « Non évalué » ;
 * - une voie que l'outil avait ajoutée seul et qui est déjà enregistrée est gardée, « à confirmer ».
 *
 * Les ancres sont des motifs : ce script ne recopie aucune des valeurs qu'il retire.
 */
export const EXEMPLE_FICTIF = {
  name: "Parcelle d’exemple (fictive)",
  crs: "EPSG:26191",
  points: [
    { id: "E.1", x: 300000, y: 400000 },
    { id: "E.2", x: 300005, y: 400032 },
    { id: "E.3", x: 300045, y: 400026 },
    { id: "E.4", x: 300038, y: 399996 },
  ],
};

const [E1, E2] = EXEMPLE_FICTIF.points;
const AIDE = `Borne;X;Y&#10;${E1.id};${E1.x};${E1.y}&#10;${E2.id};${E2.x};${E2.y}&#10;…`;

const EXPLICATION =
  "<h3>Exemple fictif</h3><p>« Parcelle d’exemple (fictive) » montre l’outil. Ses quatre bornes sont inventées et placées en mer : " +
  "elles ne désignent aucun terrain et ne viennent d’aucun document.</p>" +
  "<p>Ordre des bornes : E.1 → E.2 → E.3 → E.4. Aire des coordonnées : <b>1 239 m²</b>. Aucune contenance cadastrale : non évaluée.</p>" +
  "<h3>Référentiel et position</h3><p>Une parcelle importée garde le référentiel que vous choisissez ; vérifiez-le sur le document source. " +
  "Pour <b>Merchich / Nord Maroc (EPSG:26191)</b>, la transformation";

export const REMPLACEMENTS_EXEMPLE_FICTIF = [
  [/const EXAMPLE = \{name: 'Lot 118[\s\S]*?\n {2}\]\};/, `const EXAMPLE = ${JSON.stringify(EXEMPLE_FICTIF)};`],
  [/placeholder="Borne;X;Y[^"]*"/, `placeholder="${AIDE}"`],
  [/<h3>Exemple Lot 118<\/h3>[\s\S]*?La transformation/, EXPLICATION],
  [/ Pour P\.118 : 10 m selon votre indication\./, ""],

  // Les phrases de l'outil ne nomment aucun lot.
  [/Voie riveraine du Lot \d+/g, "Voie riveraine de la parcelle"],
  [/Pour le Lot \d+ : zone Nord/g, "Pour cette parcelle : zone Nord"],
  [/à confirmer pour le Lot \d+\./g, "à confirmer pour cette parcelle."],

  // Aucune voie ni distance réglementaire déduite de la forme d'une parcelle : sans saisie, elle reste non évaluée.
  [/ {4}\/\/ Recognize this exact source geometry[\s\S]*? {4}let linkedFrontage=/, "    const linkedFrontage="],
  [/ {4}if\(source==='google-earth'&&matchesS01[\s\S]*?(?= {4}const p=input\.provenance)/, ""],
  [/let state=F\.frontage\(null,'s01'\)/, "let state=F.frontage(null,'manual')"],

  // Voies ajoutées seules autrefois et déjà enregistrées : gardées, marquées « à confirmer » jusqu'au geste de la personne.
  [/  function frontage\(input,source\)\{\n/,
    "  // Voies que l'outil ajoutait seul autrefois : gardées, à confirmer par la personne.\n  const VOIES_DEDUITES=['frontage-s01','frontage-imported-118'];\n  const voieAConfirmer=r=>VOIES_DEDUITES.includes(r.id)&&r.confirmed!==true;\n  function frontage(input,source){\n"],
  [/alignment:value\(r\.regulatory\?\.alignment,true\)\}\};/,
    "alignment:value(r.regulatory?.alignment,true)},...(r.confirmed===true?{confirmed:true}:{})};"],
  [/boundaryNames,boundaryMarkers,remapFrontage\};/,
    "boundaryNames,boundaryMarkers,remapFrontage,voieAConfirmer};"],
  [/        identity\.append\(side,axisField,removeButton\('Supprimer '\+road\.name,/,
    "        if(F.voieAConfirmer(road)){const avis=el('div','frontage-a-confirmer'),garder=el('button','text-button','Confirmer');garder.type='button';garder.setAttribute('aria-label','Confirmer '+road.name);garder.addEventListener('click',()=>{road.confirmed=true;onChange();render();});avis.append(el('span',null,'À confirmer : origine de cette voie inconnue.'),garder);identity.append(avis);}\n        identity.append(side,axisField,removeButton('Supprimer '+road.name,"],
  [/\.frontage-axis-field\{display:grid/,
    ".frontage-a-confirmer{display:flex;flex-wrap:wrap;align-items:center;gap:2px 10px;margin-top:8px;font-size:12px;line-height:1.4;font-weight:500;color:#72451b}.frontage-a-confirmer .text-button{min-height:44px}\n.frontage-axis-field{display:grid"],

  // Provenance de l'exemple : reconnue à la relecture, affichée, jamais « déclarée ».
  [/\['file','paste','manual','example'\]\.includes\(p\.kind\)/, "['file','paste','manual','example','fictif'].includes(p.kind)"],
  [/provenance\.kind==='example'\?'exemple du dossier S01'/, "provenance.kind==='fictif'?'exemple fictif':provenance.kind==='example'?'exemple du dossier S01'"],
  [/\?'declared':snapshot\.source==='s01'\?'estimated'/, "?'declared':snapshot.source==='s01'||snapshot.provenance?.kind==='fictif'?'estimated'"],
];

export function adapterExempleFictif(doc) {
  let out = doc;
  for (const [ancre, remplacement] of REMPLACEMENTS_EXEMPLE_FICTIF) {
    const trouves = out.match(new RegExp(ancre.source, "g"));
    if (trouves?.length !== 1) throw new Error(`exemple fictif : point d'ancrage absent ou multiple (${ancre.source.slice(0, 60)}…)`);
    out = out.replace(ancre, () => remplacement);
  }
  return out;
}
