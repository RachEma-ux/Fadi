// Recette autonome : OCCT côté Node, véritable travailleur d’import côté Chromium.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { chromium } from "playwright";
import { tsImport } from "tsx/esm/api";

const { lireStepSandbox } = await tsImport("../../api/src/lib/sandbox-step.ts", import.meta.url);
const fichier = readFileSync(new URL("./fixtures/planche-fabricant-step.step",import.meta.url),"utf8");
const resolveDir = fileURLToPath(new URL("../src/modules/sandbox/planche/",import.meta.url));
async function compiler(contents) {
  const r = await build({stdin:{contents,resolveDir},format:"esm",bundle:true,write:false,external:["node:module"],
    define:{"process.env.NODE_ENV":'"production"'}});
  return r.outputFiles[0].text;
}
const worker = await compiler('import "./import-planche.worker";');
const client = await compiler(`
  import { preparerReferenceFabricant } from "./import-hors-fil";
  import { ajouterRectangle, ajouterReference, construireScene, maillagesPlanche, modeleVide,
    pieceVisaC5, poserScene, positionsReference, referencesDe, trianglesAuProjet, v3 } from "@parcours/sandbox-planche-model";
  window.mesurer = async ({lecture,x}) => {
    const scene=poserScene(modeleVide(),construireScene(lecture,1,"z"),1);
    const avant=positionsReference(maillagesPlanche(scene.modele));
    const m=ajouterRectangle(modeleVide(),v3(x,0.25,0.25),v3(-2,0,0),v3(0,0.25,0)).modele;
    const r=ajouterReference(m,{nom:"Socle",format:"step",echelle:1,triangles:avant.triangles,date:"2026-12-20",
      fichier:{id:"sbxref_123e4567-e89b-12d3-a456-426614174000",empreinte:"a".repeat(64),taille:1234}});
    if (!r.ok) throw Error(r.erreur);
    const ref=referencesDe(r.modele)[0];
    const mesurer=positions=>{
      const piece=pieceVisaC5(r.modele,ref,positions,0,"Essai");
      return {source:[...trianglesAuProjet(ref,positions)],rendu:[...positions],distances:piece.distances};
    };
    const initial=mesurer(avant.positions);
    const issue=await preparerReferenceFabricant(lecture,()=>{}).issue;
    if (issue.genre!=="fini-reference") throw Error(issue.genre);
    return [initial,mesurer(issue.positions)];
  };
`);
const navigateur=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
try {
  const page=await navigateur.newPage();
  await page.route("**/*",route=>{
    const path=new URL(route.request().url()).pathname;
    if (path==="/") return route.fulfill({contentType:"text/html",body:'<script type="module" src="/client.js"></script>'});
    if (path==="/client.js" || path==="/import-planche.worker.ts")
      return route.fulfill({contentType:"application/javascript",body:path==="/client.js"?client:worker});
    return route.abort();
  });
  await page.goto("http://localhost/");

  for (const mm of [500000100,10100,100,0,500000125]) {
    for (const passage of ["import","réouverture"]) {
      const octets=Buffer.from(fichier.replace("#16 = CARTESIAN_POINT('',(0.,0.,0.));",
        "#16 = CARTESIAN_POINT('',("+mm+".,0.,0.));"));
      const lu=await lireStepSandbox(octets,new AbortController().signal);
      assert.ok(lu.ok,lu.code);
      const {lecture}=JSON.parse(lu.contenu);
      const x=mm/1000;
      assert.equal(lecture.objets[0].pose[3],x);
      const [avant,apres]=await page.evaluate(d=>window.mesurer(d),{lecture,x});
      assert.equal(avant.distances.find(d=>d.local[0]===x).distance,0);
      assert.equal(avant.distances.find(d=>d.local[0]===x-2).distance,2);
      const point=apres.distances.find(d=>d.local[0]===x);
      console.log(passage,x,point.distance,point.depassement);
      assert.equal(point.depassement,false);
      assert.deepEqual(apres,avant,passage+" à X = "+x);
    }
  }

} finally { await navigateur.close(); }
