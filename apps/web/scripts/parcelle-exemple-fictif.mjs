/**
 * Adaptation 7 de l'outil Parcelle, appliquée par `extract-parcelle.mjs` : l'exemple est fictif et le document ne porte
 * plus la position de la parcelle 118, qu'il servait à quiconque ouvrait l'outil.
 *
 * - l'exemple est « Parcelle d'exemple (fictive) » : quatre bornes rondes, en mer, sans document source ni voie ;
 * - sa provenance est `fictif` ; la source `s01` reste réservée aux parcelles déjà enregistrées, qui s'ouvrent comme avant ;
 * - les deux anciens contours de la parcelle 118 se reconnaissent à leur forme (écarts entre bornes), plus à leur position.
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

// Écarts en mètres depuis la première borne. Comparer à une borne au lieu d'une position double l'écart admis (2 × 2 cm).
const FORME_S01 = "[['B.266',0,0],['B.267',7.29,31.5],['B.268',49.02,2.37],['B.265',31.86,-22.21]]";
const FORME_IMPORTEE = "[[0,0],[16.847693,23.181306],[-24.838223,53.623282],[-32.127246,22.092358]]";

const NOMBRE = String.raw`-?\d+(?:\.\d+)?`;
const BORNE = String.raw`\['B\.\d+',${NOMBRE},${NOMBRE}\]`;
const POINT = String.raw`\[${NOMBRE},${NOMBRE}\]`;

export const REMPLACEMENTS_EXEMPLE_FICTIF = [
  [/const EXAMPLE = \{name: 'Lot 118[\s\S]*?\n {2}\]\};/, `const EXAMPLE = ${JSON.stringify(EXEMPLE_FICTIF)};`],
  [/placeholder="Borne;X;Y[^"]*"/, `placeholder="${AIDE}"`],
  [/<h3>Exemple Lot 118<\/h3>[\s\S]*?La transformation/, EXPLICATION],
  [/ Pour P\.118 : 10 m selon votre indication\./, ""],

  // Anciens contours : même voie rendue, sans position.
  [new RegExp(String.raw`const s01=\[${BORNE}(?:,${BORNE}){3}\];`), `const s01=${FORME_S01},repereS01=points.find(p=>p.id==='B.266');`],
  [/s01\.every\(\(\[id,x,y\]\)=>points\.some\([^;]*<\.02\)\);/,
    "repereS01!==undefined&&s01.every(([id,x,y])=>points.some(p=>p.id===id&&Math.hypot(Number(p.x)-Number(repereS01.x)-x,Number(p.y)-Number(repereS01.y)-y)<.04));"],
  [new RegExp(String.raw`const imported118=\[${POINT}(?:,${POINT}){3}\];`), `const imported118=${FORME_IMPORTEE};`],
  [/const originalIndices=imported118\.map\([^;]*<\.02\)\);/,
    "const indicesDepuis=o=>imported118.map(([x,y])=>points.findIndex(p=>Math.hypot(Number(p.x)-Number(o.x)-x,Number(p.y)-Number(o.y)-y)<.04));\n" +
      "    const originalIndices=points.map(indicesDepuis).find(indices=>indices.every(i=>i>=0))||[-1];"],

  // Bornes de l'exemple P.118 renommées B1 à B4 : sa voie suit leur nom.
  [/  function frontage\(input,source\)\{\n/,
    "  function frontage(input,source,bornes=[]){\n    // Voie de l'exemple : entre ses troisième et quatrième bornes, sous leur nom actuel (B4, B1) ou d'origine.\n    const coteS01=bornes.some(p=>p.id==='B4')&&bornes.some(p=>p.id==='B1')?['B4','B1']:['B.268','B.265'];\n"],
  [/edge:\['B\.268','B\.265'\],anchor:null/,
    "edge:coteS01,anchor:null"],
  [/frontage:frontage\(linkedFrontage,source\),/,
    "frontage:frontage(linkedFrontage,source,points),"],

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
