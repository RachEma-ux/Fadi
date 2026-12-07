import { readFile } from "node:fs/promises";
import { describe,expect,it } from "vitest";
import { construireScene,modeleVide,poserScene,resumerScene } from "@parcours/sandbox-planche-model";
import { LIMITE_FBX_OCTETS,lireFbxWasm } from "./lire-fbx-wasm";

const binaire = (await readFile(new URL("./fadi-fbx.wasm",import.meta.url))).slice();
const module = new WebAssembly.Module(binaire);
const temoin = await readFile(new URL("../../../../e2e/fixtures/planche-fbx-synthetique.fbx",import.meta.url));

describe("F15.7 — vrai ufbx WebAssembly avec le moteur Fabricants",()=>{
  it("lit une géométrie partagée, préserve les unités, colore et sépare la transformation non rigide",async()=>{
    expect(WebAssembly.Module.imports(module)).toEqual([]);
    const lu=await lireFbxWasm(module,temoin);
    expect(lu).toMatchObject({format:"fbx",uniteFichier:.01,axeFichier:"y"});
    expect(lu.objets.map(o=>o.nom).sort()).toEqual(["Non rigide","Rigide A","Rigide B"]);
    expect(new Set(lu.objets.filter(o=>o.nom.startsWith("Rigide")).map(o=>o.cle)).size).toBe(1);
    expect(lu.objets.find(o=>o.nom==="Non rigide")?.cle).not.toBe(lu.objets.find(o=>o.nom==="Rigide A")?.cle);
    expect(Object.values(lu.matieres)).toContainEqual({nom:"Teinte bleue",couleur:"#1452bd"});
    expect(resumerScene(lu,.01,"y")).toMatchObject({objets:3,triangles:36,repetes:1,matieres:1});
    const c=construireScene(lu,.01,"y");
    expect(c.composants).toBe(1);
    const r=poserScene(modeleVide(),c,.01,{format:"fbx",fichier:"planche-fbx-synthetique.fbx"});
    expect(r.occurrences).toHaveLength(3);
    expect(r.triangles).toBe(36);
    expect(Object.values(r.modele.annotations?.correspondances??{})[0]?.format).toBe("fbx");
  });

  it("ne prend pas les valeurs par défaut d’ufbx pour des métadonnées explicites",async()=>{
    // Témoins synthétiques : seuls les noms de deux propriétés optionnelles changent, à longueur égale.
    const sans=Buffer.from(temoin.toString("latin1").replaceAll("UnitScaleFactor","SkipScaleFactor").replaceAll("UpAxis","NoAxis")
      .replaceAll("FrontAxis","FrontAxiz").replaceAll("CoordAxis","CoordAxiz"),"latin1");
    expect(sans.byteLength).toBe(temoin.byteLength);
    const lu=await lireFbxWasm(module,sans);
    expect(lu.uniteFichier).toBeNull();
    expect(lu.axeFichier).toBeNull();
    expect(lu.objets).toHaveLength(3);
  });

  it("refuse un fichier invalide et un dépassement avant toute pose",async()=>{
    await expect(lireFbxWasm(module,Uint8Array.of(1,2,3))).rejects.toHaveProperty("raison","illisible");
    await expect(lireFbxWasm(module,new Uint8Array(LIMITE_FBX_OCTETS+1))).rejects.toHaveProperty("raison","trop-grand");
  });

  // Revue F15.7 (Codex A, P1) : un repère déclaré est validé tel qu'écrit ; absent ≠ invalide.
  /** Copie du témoin binaire où l'entier de la propriété `nom` (P: nom, "int", "Integer", "", valeur) vaut `valeur`. */
  const avec=(source:Buffer,valeurs:Record<string,number>)=>{
    const b=Buffer.from(source);
    for(const [nom,valeur] of Object.entries(valeurs)){
      const i=b.indexOf(Buffer.concat([Buffer.from(nom,"latin1"),Buffer.from("S","latin1")]));
      expect(i,nom).toBeGreaterThan(0);
      const j=b.indexOf(Buffer.from([0x53,0,0,0,0,0x49]),i);
      expect(j,nom).toBeGreaterThan(i);
      b.writeInt32LE(valeur,j+6);
    }
    return b;
  };
  it("refuse un repère déclaré incompatible, partiel ou contradictoire, et accepte Z haut standard",async()=>{
    expect((await lireFbxWasm(module,avec(temoin,{UpAxis:1,UpAxisSign:1,FrontAxis:2,FrontAxisSign:1,CoordAxis:0,CoordAxisSign:1}))).axeFichier).toBe("y");
    await expect(lireFbxWasm(module,avec(temoin,{FrontAxis:1}))).rejects.toHaveProperty("raison","axe");
    await expect(lireFbxWasm(module,avec(temoin,{FrontAxisSign:-1}))).rejects.toHaveProperty("raison","axe");
    await expect(lireFbxWasm(module,avec(temoin,{CoordAxisSign:-1}))).rejects.toHaveProperty("raison","axe");
    await expect(lireFbxWasm(module,avec(temoin,{UpAxis:0}))).rejects.toHaveProperty("raison","axe");
    await expect(lireFbxWasm(module,avec(temoin,{UpAxisSign:0}))).rejects.toHaveProperty("raison","axe");
    // X vertical sans signe déclaré : connu et exclu, jamais « absent ».
    const partiel=Buffer.from(avec(temoin,{UpAxis:0}).toString("latin1").replaceAll("UpAxisSign","NoAxisSign"),"latin1");
    await expect(lireFbxWasm(module,partiel)).rejects.toHaveProperty("raison","axe");
    expect((await lireFbxWasm(module,avec(temoin,{UpAxis:2,UpAxisSign:1,FrontAxis:1,FrontAxisSign:-1,CoordAxis:0,CoordAxisSign:1}))).axeFichier).toBe("z");
  });
});
