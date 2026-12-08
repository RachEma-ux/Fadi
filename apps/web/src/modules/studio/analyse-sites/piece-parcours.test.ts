import { afterEach, expect, it, vi } from "vitest";
import { joindreReceptionParcours } from "./piece-parcours";
const envoi="80000000-0000-4000-8000-000000000001";
const publication={id:"pub",revision:"2"};
const ref={id:envoi,revision:"2026-12-08T08:30:00Z"};
const recu={module:"Parcours",manifeste:{format:"studio.parcours-handoff/1",publication,transfert:{format:"fadi.private-transfer/1",requeteId:envoi,ressource:publication,espaceSource:"author",destinataireId:"reader",usage:"partage"},preuves:[],permissions:[],artefacts:[],recu:ref}};
afterEach(()=>vi.unstubAllGlobals());
it("dépose un lien protégé via le client natif Parcours et retrouve la pièce à la reprise",async()=>{
  let octets="",nom="",posts=0;
  vi.stubGlobal("fetch",async(path:string,init:RequestInit={})=>{
    if(path.endsWith("/manifeste")) return Response.json(recu);
    if(path.endsWith("/files/row")) return new Response(octets);
    expect(path).toBe("/projects/projet/steps/3/files");
    if(init.method==="POST"){
      posts++;octets=await (init.body as File).text();nom=decodeURIComponent((init.headers as Record<string,string>)["X-File-Name"]!);
      expect(init.credentials).toBe("include");expect((init.headers as Record<string,string>)["Content-Type"]).toBe("application/octet-stream");
      expect(JSON.parse(octets)).toEqual({format:"studio05.reference-parcours/1",manifeste:"/studio05/api/transmissions/"+envoi+"/manifeste"});
      return Response.json({file:{id:"row",name:nom,size:octets.length}},{status:201});
    }
    return Response.json(posts?[{id:"row",name:nom,size:octets.length}]:[]);
  });
  expect((await joindreReceptionParcours(envoi,"projet",3)).id).toBe("row");
  expect((await joindreReceptionParcours(envoi,"projet",3)).id).toBe("row");
  expect(posts).toBe(1);
});
it.each(["06","Parcours"])("refuse le dépôt pour %s en l'absence d'un reçu Parcours",async module=>{
  const f=vi.fn(async()=>Response.json({...recu,module,manifeste:{...recu.manifeste,recu:module==="06"?ref:null}}));vi.stubGlobal("fetch",f);
  await expect(joindreReceptionParcours(envoi,"projet",3)).rejects.toThrow();expect(f).toHaveBeenCalledTimes(1);
});
it("conserve le refus d'écriture du projet",async()=>{
  vi.stubGlobal("fetch",async(path:string,init:RequestInit={})=>path.endsWith("/manifeste")?Response.json(recu):init.method==="POST"?Response.json({error:"forbidden"},{status:403}):Response.json([]));
  await expect(joindreReceptionParcours(envoi,"projet",21)).rejects.toMatchObject({status:403});
});
