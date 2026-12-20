import { ecrireRacineEtAnnotations, modeleVide, modifierAnnotations, nombreOccurrences, type Modele } from "./geometrie-libre.js";
import { compilerSchema, MAX_SCHEMAS_PLANCHE, validerSchema, type SchemaParametrique } from "./schema-parametrique.js";

export function enregistrerSchemaParametrique(modele:Modele,brut:unknown):Modele|null{
  const v=validerSchema(brut);if(!v.ok)return null;
  const table=modele.annotations?.schemasParametriques??{};
  if(!table[v.schema.id]&&Object.keys(table).length>=MAX_SCHEMAS_PLANCHE)return null;
  const r=table[v.schema.id];
  return modifierAnnotations(modele,a=>{a.schemasParametriques={...table,[v.schema.id]:{schema:v.schema,...(r?.groupe?{groupe:r.groupe}:{})}};}).modele;
}

/** Isoler le dessin généré : jamais de fusion locale d'une face du script avec une face de l'utilisateur. */
export function preparerSchemaParametrique(modele:Modele,brut:unknown){
  const c=compilerSchema(brut);if(!c.ok)return c;
  const table=modele.annotations?.schemasParametriques??{};
  if(!table[c.schema.id]&&Object.keys(table).length>=MAX_SCHEMAS_PLANCHE)return {ok:false as const,raison:"limite" as const};
  const m={...modeleVide(),prochainId:modele.prochainId};
  const scratch=modele.annotations?.reglages===undefined?m:
    modifierAnnotations(m,a=>{a.reglages=modele.annotations!.reglages!;}).modele;
  return {...c,scratch};
}

/** Applique un résultat validé du Worker à l'instantané d'origine, sans relancer le code sur le fil principal. */
export function poserSchemaParametrique(modele:Modele,schema:SchemaParametrique,genere:Modele):Modele|null{
  const v=validerSchema(schema);if(!v.ok||genere.prochainId<=modele.prochainId)return null;
  const rac=genere.racine, [g,...autres]=Object.values(rac.occurrences);
  if(!g||autres.length||Object.keys(rac.faces).length||Object.keys(rac.aretes).length||Object.keys(rac.sommets).length||Object.keys(rac.courbes).length)return null;
  const d=genere.definitions[g.definition];
  if(!d||d.genre!=="groupe"||Object.keys(genere.definitions).length!==1||Object.keys(d.contenu.occurrences).length)return null;
  const table=modele.annotations?.schemasParametriques??{};
  const ancienId=table[v.schema.id]?.groupe;
  const ancien=ancienId?modele.racine.occurrences[ancienId]:undefined;
  const ancienneDef=ancien?modele.definitions[ancien.definition]:undefined;
  if(ancien&&(ancien.verrouille||ancien.copieDe||ancienneDef?.genre!=="groupe"||nombreOccurrences(modele,ancien.definition)!==1))return null;
  if(!ancien&&(modele.racine.occurrences[g.id]||modele.definitions[g.definition]))return null;
  if(!table[v.schema.id]&&Object.keys(table).length>=MAX_SCHEMAS_PLANCHE)return null;
  // Préserver l'identité, le déplacement manuel et les références externes du groupe quand il existe encore.
  const id=ancien?.id??g.id, definition=ancienneDef?.id??d.id;
  const fus={...modele,prochainId:genere.prochainId,definitions:{...modele.definitions,[definition]:{...(ancienneDef??d),id:definition,contenu:d.contenu}}};
  return ecrireRacineEtAnnotations(fus,(occurrences,annotations)=>{
    occurrences.set(id,ancien??g);
    annotations.schemasParametriques={...table,[v.schema.id]:{schema:v.schema,groupe:id}};
  }).modele;
}
