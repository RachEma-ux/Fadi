import { FONCTIONS_SCRIPT, type FonctionScript } from "./scripts.js";

/** Ports du graphe : une liste de faces n'est ni une liste de points ni une distance. */
export type ValeurPortSchema = "nombre" | "texte" | "point" | "points" | "entite" | "entites" | "rien";
type EntreeSchema = Exclude<ValeurPortSchema,"rien"> | "cible" | "valeur";
export interface PortSchema {
  readonly id:string;
  readonly type:EntreeSchema;
  readonly facultatif?:true;
}
export interface SignatureSchema {
  readonly famille:"lecture"|"geometrie"|"journal";
  readonly entrees:readonly PortSchema[];
  readonly sortie:ValeurPortSchema;
}
const port = (id:string,type:EntreeSchema,facultatif?:true):PortSchema =>
  facultatif ? {id,type,facultatif} : {id,type};
const signature = (famille:SignatureSchema["famille"],sortie:ValeurPortSchema,...entrees:PortSchema[]):SignatureSchema =>
  ({famille,entrees,sortie});
const pt=(id:string)=>port(id,"point");
const n=(id:string)=>port(id,"nombre");
const cible=()=>port("elements","cible");
/**
 * Fonctions natives qui agissent sur la sélection courante sans cible explicite (F20.4) : un schéma ne les offre pas,
 * son résultat doit dépendre de ses seules entrées.
 */
const FONCTIONS_HORS_SCHEMA = ["peindre","changerBalise","mettreAEchelle"] as const;
export type FonctionSchema = Exclude<FonctionScript,(typeof FONCTIONS_HORS_SCHEMA)[number]>;
export const FONCTIONS_SCHEMA:readonly FonctionSchema[] = FONCTIONS_SCRIPT.filter((f):f is FonctionSchema =>
  !(FONCTIONS_HORS_SCHEMA as readonly string[]).includes(f));
/** Description déclarative du contrat natif ; le compilateur émet les appels à cet objet, pas des réimplémentations. */
export const SIGNATURES_SCHEMA:Readonly<Record<FonctionSchema,SignatureSchema>> = {
  ligne:signature("geometrie","entites",pt("a"),pt("b")),
  rectangle:signature("geometrie","entite",pt("coin"),pt("cote1"),pt("cote2")),
  boite:signature("geometrie","entites",pt("coin"),n("largeur"),n("profondeur"),n("hauteur")),
  pousser:signature("geometrie","entites",port("face","entite"),n("distance")),
  deplacer:signature("geometrie","rien",cible(),pt("vecteur")),
  copier:signature("geometrie","entites",cible(),pt("vecteur"),port("nombre","nombre",true)),
  tourner:signature("geometrie","rien",cible(),pt("centre"),pt("axe"),n("degres")),
  grouper:signature("geometrie","entite",cible(),port("nom","texte",true)),
  composant:signature("geometrie","entite",cible(),port("nom","texte",true)),
  effacer:signature("geometrie","rien",cible()),
  selection:signature("lecture","entites"),
  faces:signature("lecture","entites"),
  aretes:signature("lecture","entites"),
  objets:signature("lecture","entites"),
  genre:signature("lecture","texte",port("element","entite")),
  aire:signature("lecture","nombre",port("face","entite")),
  longueur:signature("lecture","nombre",port("arete","entite")),
  points:signature("lecture","points",port("element","entite")),
  nom:signature("lecture","texte",port("objet","entite")),
  parametre:signature("lecture","nombre",port("nom","texte")),
  afficher:signature("journal","rien",port("valeur","valeur")),
};
export const estFonctionSchema = (nom:unknown):nom is FonctionSchema =>
  typeof nom==="string" && (FONCTIONS_SCHEMA as readonly string[]).includes(nom);
export function portSchemaCompatible(attendu:EntreeSchema,recu:ValeurPortSchema):boolean{
  return recu!=="rien"&&(attendu==="valeur"||attendu===recu||(attendu==="cible"&&(recu==="entite"||recu==="entites")));
}
