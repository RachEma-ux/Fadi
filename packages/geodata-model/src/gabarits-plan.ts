import { z } from "zod";
import { crsDiagramme } from "./crs-diagramme.js";

export const schemaFeuillePlan = z.strictObject({
  gabarit: z.enum(["situation", "topographie", "superposition"]),
  version: z.literal("1"),
  orientation: z.enum(["paysage", "portrait"]),
  legende: z.enum(["droite", "dessous"]),
  terrain: z.strictObject({
    versionId: z.string().trim().min(1).max(256),
    equidistance: z.number().positive().max(10000),
  }).nullable(),
});
export type FeuillePlan = z.infer<typeof schemaFeuillePlan>;

// Les styles et l'ordre des couches proviennent de la composition versionnée.
// Les traces de zone sont superposées au fond, dans leur ordre édité.
const commun = {
  version:"1", emplacements:{ fond:"plan", traces:"plan", sources:"legende", repere:"marge" },
  ordre:["altitude","courbes","composition","traces"], style:"composition",
} as const;
export const gabaritsPlan = [
  { ...commun, role:"contexte", trace:"limite de situation", id: "situation", contexte: 1, relief: false, titre: "Situation", icone: "map-pin",
    motif: "Zone et contexte versionné requis." },
  { ...commun, role:"contexte", trace:"emprise du relief", id: "topographie", contexte: 0, relief: true, titre: "Topographie et courbes", icone: "map-2",
    motif: "Terrain publié et courbes qualifiées requis." },
  { ...commun, role:"superposition", trace:"emprise commune", id: "superposition", contexte: 2, relief: false, titre: "Superposition", icone: "stack-2",
    motif: "Deux calques compatibles requis." },
] as const;

type PreuvePlan = { qualification: unknown; empreinte: unknown; crs: unknown };

/** Après contrôle des droits et des références exactes. Aucune couche visible ignorée. */
export function resoudrePlan(id: FeuillePlan["gabarit"], zoneValide: boolean,
  visibles: PreuvePlan[], terrainQualifie: boolean) {
  const definition = gabaritsPlan.find(g => g.id === id);
  if (!definition || !zoneValide || definition.relief !== terrainQualifie ||
      visibles.length < definition.contexte || !visibles.every(v =>
        // Chaîne brute de l'import (« EPSG:4326 (GeoTIFF) ») ou code du contrat : même lecture côté API et interface.
        v.qualification === "qualifiee" && crsDiagramme(v.crs) !== null &&
        typeof v.empreinte === "string" && /^[0-9a-f]{64}$/i.test(v.empreinte))) return null;
  return definition;
}

export const motifsPlan = {
  repere:"Repère ou échelle indisponible.",
  qualification:"Couche visible non qualifiée.",
  empreinte:"Empreinte de version indisponible.",
  terrain:"Terrain publié et courbes qualifiées requis.",
  couches:"Nombre de couches visibles insuffisant.",
  version:"Version de gabarit indisponible.",
} as const;
export type MotifGabaritPlan = keyof typeof motifsPlan;
type Entree = PreuvePlan & { coucheId:string; versionId:string };

/** Après contrôle des droits et références exactes. Les primitives de couche
 * pointent sur le style complet de la composition, sans en faire une copie. */
export function composerPlan(id: FeuillePlan["gabarit"], zoneValide:boolean, visibles:Entree[],
  relief:boolean, version:string) {
  const refus=(motif:MotifGabaritPlan)=>({ok:false,motif} as const);
  const definition=gabaritsPlan.find(g=>g.id===id && g.version===version);
  if(!definition)return refus("version");
  if(!zoneValide)return refus("repere");
  if(definition.relief!==relief)return refus("terrain");
  if(visibles.length<definition.contexte)return refus("couches");
  for(const v of visibles){
    if(v.qualification!=="qualifiee")return refus("qualification");
    if(crsDiagramme(v.crs)===null)return refus("repere");
    if(typeof v.empreinte!=="string"||!/^[0-9a-f]{64}$/.test(v.empreinte))return refus("empreinte");
  }
  const couches=visibles.map(({coucheId,versionId})=>({
    coucheId,versionId,role:definition.role,style:definition.style,emplacement:definition.emplacements.fond,
  }));
  const primitives={
    couches,
    terrain:definition.relief?definition.ordre.slice(0,2):[],
    traces:{role:definition.trace,style:"traces",emplacement:definition.emplacements.traces},
    ordre:definition.ordre.filter(role=>definition.relief||role==="composition"||role==="traces"),
  };
  return {ok:true,definition,primitives} as const;
}

type PrimitivesPlan = Extract<ReturnType<typeof composerPlan>, {ok:true}>["primitives"];

/** Seules les références résolues peuvent emprunter le style d'une couche visible.
 * L'ordre des primitives prévaut sur celui de la liste de réglages. */
export function resoudreDessinPlan<C extends {coucheId:string; versionId:string; visible:boolean}, T>(
  primitives:PrimitivesPlan, couches:readonly C[], traces:readonly T[],
) {
  const fond:C[]=[];
  for(const p of primitives.couches){
    const couche=couches.find(c=>c.visible && c.coucheId===p.coucheId && c.versionId===p.versionId);
    if(!couche) return null;
    if(p.emplacement==="plan" && p.style==="composition") fond.push(couche);
  }
  const ordre=primitives.ordre;
  const relief=primitives.terrain.includes("altitude") && primitives.terrain.includes("courbes");
  return {
    couches:ordre.includes("composition")?fond:[],
    traces:ordre.includes("traces") && primitives.traces.emplacement==="plan" &&
      primitives.traces.style==="traces" ? traces : [],
    relief,
  };
}
