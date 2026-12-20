// Compile the synthetic inputs against the native model in the checked-out repository.
import { build } from "esbuild";
import { fileURLToPath, pathToFileURL } from "node:url";
import { join } from "node:path";

export const racineVolume=fileURLToPath(new URL("../../../",import.meta.url));
const manifold=import.meta.resolve("manifold-3d");
export const optionsVolume={bundle:true,platform:"node",format:"esm",alias:{"@parcours/sandbox-planche-model":
  join(racineVolume,"packages/sandbox-planche-model/src/index.ts")},logLevel:"error",
  plugins:[{name:"manifold-natif",setup(p){p.onResolve({filter:/^manifold-3d$/},()=>({path:manifold,external:true}));}}]};
export const sourceVolume=join(racineVolume,"apps/web/e2e/fixtures/volume-compose-synthetique.ts");
export const booleensVolume=join(racineVolume,"apps/web/src/modules/sandbox/planche/booleens-manifold.ts");
export function compilerVolume(fichier,contents){
  return build({...optionsVolume,outfile:fichier,stdin:{resolveDir:racineVolume,contents}});
}
export async function modelesTemoins(tmp){
  const fichier=join(tmp,"modeles.mjs");
  await compilerVolume(fichier,`
import {casVolumeMesure} from ${JSON.stringify(sourceVolume)};
import {chargerBooleens} from ${JSON.stringify(booleensVolume)};
import {recalculerVolume} from "@parcours/sandbox-planche-model";
const moteur=await chargerBooleens();
export function calcule(n,ecart){
 const f=casVolumeMesure(n,ecart),x=recalculerVolume(f.modele,moteur,f.occ);
 if(!x.ok)throw Error(x.motif);
 return {modele:x.modele,occ:f.occ};
}
`);
  return (await import(pathToFileURL(fichier).href)).calcule;
}
