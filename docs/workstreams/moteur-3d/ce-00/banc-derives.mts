/** Dérivés terrain CPU/GDAL, donné synthétique natif. Ne mesure ni API ni stockage partagé. */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { pathToFileURL } from "node:url";
const root = resolve(process.env.FADI_SOURCE ?? process.cwd());
const dir = resolve(root,"apps/api/src/lib/geodata/terrain");
const refs = {"derives.ts":"037d3d7b4d8d2b19e216529faafc8a189cd12644","fixtures-synthetiques.ts":"87c5b853fe34af1547267dcb86a9eb9270a8f3fb","stockage.ts":"2acce1be141164450d188affa3b10ec948da072a"};
for(const [name,expected] of Object.entries(refs)) {
  const b=await readFile(resolve(dir,name));
  assert.equal(createHash("sha1").update(`blob ${b.length}\0`).update(b).digest("hex"),expected);
}
const load=(f:string)=>import(pathToFileURL(resolve(dir,f)).href);
const {calculerDerives,versionGdal}=await load("derives.ts");
const {ecrireFixture}=await load("fixtures-synthetiques.ts");
const version=await versionGdal(); assert.ok(version,"GDAL requis");
const folder=await mkdtemp(join(tmpdir(),"ce00-gdal-"));
const raw: object[]=[];
try {
  for (const [largeur,hauteur] of [[60,40],[192,128]]) {
    const chemin=join(folder,`original-${largeur}.tif`);
    ecrireFixture(chemin,{largeur,hauteur,valeur:(c:number)=>c===Math.floor(largeur/2)?-9999:500+c});
    let ref="";
    for(let i=-1;i<4;i++){
      const cible=join(folder,`${largeur}-${i}`);
      const t=performance.now();
      const r=await calculerDerives(chemin,cible,{geographique:false,nodata:-9999,equidistance:10});
      const ms=performance.now()-t;
      assert.equal(r.cellulesTotal,largeur*hauteur);
      assert.equal(r.cellulesValides,(largeur-1)*hauteur);
      assert.deepEqual(r.fichiers.map(x=>x.nature),["altitude","pente","ombrage"]);
      assert.equal(r.rectangles.length,2);
      const empreinte=createHash("sha256").update(JSON.stringify([r.rectangles,r.courbes,r.fichiers.map(x=>x.empreinte)])).digest("hex");
      if(!ref) ref=empreinte; else assert.equal(empreinte,ref);
      raw.push({largeur,hauteur,i,phase:i<0?"echauffement":"mesure",ms,valides:r.cellulesValides,courbes:r.courbes.length,octets:r.fichiers.reduce((n,f)=>n+f.taille,0),sha256:empreinte});
      await rm(cible,{recursive:true,force:true});
    }
  }
  console.log(JSON.stringify({base:"185fcbd8f464d3888b594a711d4ffdcaf51511da",refs,version,node:process.version,raw},null,2));
} finally {await rm(folder,{recursive:true,force:true});}
