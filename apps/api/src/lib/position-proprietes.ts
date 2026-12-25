/**
 * Propriétés libres d'un objet (saisies, ou lues dans un fichier CSV ou IFC), pour un compte qui ne lit pas la position du
 * terrain. N'importe quel nom peut y porter un lieu : la valeur est donc refusée par défaut. Passent les propriétés que
 * l'application écrit ou lit elle-même, nommées ici, et un oui ou un non.
 */
export const PROPRIETE_MASQUEE = "masqué : droit d’export requis";

const mots = (t: string): ReadonlySet<string> => new Set(t.split("|").map((m) => m.trim()));

/** Codes et noms d'ouvrage : classement, matériau, trame, repères du dessin importé. */
const CODES = mots(`classeIfc|trame|code|classe|materiau|materiauNom|Fadi_Identite|ifc:type|ifc:materiaux|Nom|Type|Repère
  |natif:kind|natif:lineRef|natif:color|natif:name|natif:openingType|natif:fixtureType|natif:stairGroup|natif:serviceShaft|natif:sanitaryBlock`);
/** Mesures d'un ouvrage : un nombre, ou une liste de nombres. */
const MESURES = mots(`resistanceThermique|Hauteur sous plafond|ifc:epaisseurCouches
  |natif:rang|natif:height|natif:baseOffset|natif:thickness|natif:topOffsets|natif:vertexOffsets|natif:nominalWidth`);
/** Ensembles normalisés du format IFC, tels que l'import les range (`ifc:<ensemble>.<nom>`). */
const IFC_CODE = /^ifc:Pset_\w+Common\.(FireRating|AcousticRating|SurfaceSpreadOfFlame|Status)$/;
const IFC_MESURE = /^ifc:(?:Pset_\w+Common\.ThermalTransmittance|Qto_\w+\.(?:(?:Nominal|Overall)?(?:Length|Width|Height|Depth)|Thickness|Perimeter|(?:Gross|Net)?(?:Floor|Side|Footprint|Surface|Ceiling|Wall)?Area|(?:Gross|Net)?(?:Volume|Weight)))$/;
/** Classement d'un objet dans un système de la profession, et le libellé tiré de son référentiel. */
const CLASSEMENT = /^classification:(?:CFC|eCCC(?:-Bât|-GC)?|Uniclass(?: ?2015)?|OmniClass|UniFormat(?: II)?|MasterFormat|CoClass|SfB|DIN ?276|AUTRE)(?::libelle)?$/i;

const mesure = (v: unknown): boolean => (Array.isArray(v) ? v.every((x) => typeof x === "number") : typeof v === "number");

/** La valeur de cette propriété peut-elle être servie ? Son texte et ses nombres suivent encore les règles communes. */
export function proprieteServie(nom: unknown, valeur: unknown): boolean {
  if (valeur === undefined || valeur === null || typeof valeur === "boolean") return true;
  if (typeof nom !== "string") return false;
  if (MESURES.has(nom) || IFC_MESURE.test(nom)) return mesure(valeur);
  return (typeof valeur === "string" || typeof valeur === "number") && (CODES.has(nom) || IFC_CODE.test(nom) || CLASSEMENT.test(nom));
}

/** Un nom de propriété se montre, sauf s'il porte lui-même un numéro. */
export const nomDePropriete = (nom: string): boolean => !/\d{4,}/.test(nom.replace(/^(?:classification|natif|ifc):/, ""));

const AILLEURS = String.raw`lat|latitude|lon|lng|longitude|gps|wgs ?84|coord\p{L}*|adresses?|address|commune|cadast\p{L}*|epsg|crs|titre foncier|egrid|easting|northing|rechtswert|hochwert|mn ?95|lv ?95|ville|city|localit[eé]|locality|quartier|npa|code postal|postal code|postcode|zip(?: code)?|rue|street|lieu(?:[ -]dit)?|parcel|(?:num[eé]ro|n°|r[eé]f\p{L}*)\s*(?:de|du|la|cadastr\p{L}*|\s)*parcelle|parcelle\s*(?:n°|no|num[eé]ro|id)`;
const SITUE = new RegExp(String.raw`(?<!\p{L})(?:${AILLEURS})(?!\p{L})`, "iu");
/** Mots courants d'un bâtiment (« Façade nord ») : ils ne disent un lieu que seuls, ou suivis de leur repère. */
const SEUL = /^\s*(?:est|nord|ouest|sud|east|north|[xyen]|altitude|site|pays|country|r[eé]gion|parcelle)\s*(?:\(.*\)|\[.*\]|mn ?95|lv ?95|lambert.*|utm.*|\d+)?\s*$/iu;
/** Nom d'un couple « nom, valeur » qui annonce un lieu : « Parcel number », « parcelNumber », « Coordonnées GPS ». */
export function nomSitue(nom: string): boolean {
  const lisible = nom.replace(/(?<=\p{Ll})(?=\p{Lu})/gu, " ").replace(/_+/g, " ");
  return SITUE.test(lisible) || SEUL.test(lisible) || SITUE.test(nom);
}
