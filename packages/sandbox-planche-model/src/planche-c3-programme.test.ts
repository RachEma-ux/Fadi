import { expect, it } from "vitest";
import { ajouterRectangle, modeleVide } from "./geometrie-libre.js";
import { lireModelePlanche } from "./delta.js";
import { creerLocal, modifierLocal, supprimerLocal } from "./locaux.js";
import { v3 } from "./vecteur.js";
import { verifierProgramme, saisirExigence, lireExigences } from "./planche-c3-programme.js";

let m = modeleVide();
const [a] = [0,1,2].map(i => {
  const s = ajouterRectangle(m,v3(i*5,0,0),v3(3,0,0),v3(0,4,0)).modele;
  const face = Object.keys(s.racine.faces).find(k=>!m.racine.faces[k])!;
  const r = creerLocal(s,face,{numero:String(i),nom:"Essai",hauteur:3});
  if (!r.ok) throw Error(r.erreur);
  m = r.modele;
  return r.id;
}) as [string,string,string];
const critere = {source:"Essai",sens:"minimum" as const,valeur:2};
it("sépare hauteur déclarée et libre, refuse de juger sans source",()=>{
  const e = {local:a,libelle:"Essai",grandeur:"hauteur" as const,critere};
  const r = verifierProgramme(m,[e,{...e,grandeur:"hauteurLibre"},{...e,grandeur:"surface",critere:{...critere,source:" "}},
    {...e,grandeur:"volume",critere:{...critere,sens:"maximum"}}]);
  expect(r.map(l=>l.mesure)).toEqual([3,null,12,36]);
  expect(r.map(l=>l.etat)).toEqual(["satisfait","non-evalue","non-evalue","ecart"]);
});
it("conserve les exigences sourcées et refuse un critère incomplet",()=>{
  const e = {local:a,fiche:"programme" as const,libelle:"Essai",grandeur:"surface" as const,critere};
  const revision = saisirExigence(m,"fiche",e)!;
  expect(lireExigences(m)).toEqual([]);
  expect(lireExigences(revision)).toEqual([{...e,cle:"fiche"}]);
  expect(saisirExigence(m,"fiche",{...e,critere:{...critere,valeur:null}})).toBeNull();
  expect(saisirExigence(m,"fiche",{...e,fiche:"hauteurs"})).toBeNull();
  expect(lireExigences(saisirExigence(revision,"fiche",null)!)).toEqual([]);
});

it("recalcule à la réouverture, après révision de hauteur et après suppression du local",()=>{
  const e = {local:a,fiche:"hauteurs" as const,libelle:"Plafond",grandeur:"hauteur" as const,
    critere:{source:"Fiche A",valeur:3,sens:"egal" as const}};
  const initial = saisirExigence(m,"plafond",e)!;
  const relu = lireModelePlanche(JSON.parse(JSON.stringify(initial)))!;
  const bilan = (dessin:typeof m)=>verifierProgramme(dessin,lireExigences(dessin)!)[0];
  expect(bilan(relu)).toMatchObject({mesure:3,etat:"satisfait",origineHauteur:"declaree"});
  const revision = modifierLocal(relu,a,{numero:"A",nom:"Essai",hauteur:2.8});
  if (!revision.ok) throw Error(revision.erreur);
  expect(bilan(revision.modele)).toMatchObject({numero:"A",mesure:2.8,etat:"ecart"});
  const retrait = supprimerLocal(revision.modele,a);
  if (!retrait.ok) throw Error(retrait.erreur);
  expect(bilan(retrait.modele)).toMatchObject({numero:null,mesure:null,etat:"non-evalue",critere:e.critere});
  expect(bilan(initial)?.etat).toBe("satisfait");
});

it("conserve un seuil nul explicite et refuse les critères non finis ou sans source",()=>{
  const e = {local:a,fiche:"programme" as const,libelle:"Volume",grandeur:"volume" as const,
    critere:{source:"Fiche B",valeur:0,sens:"maximum" as const}};
  const revision = saisirExigence(m,"volume",e)!;
  expect(verifierProgramme(revision,lireExigences(revision)!)[0]?.etat).toBe("ecart");
  for (const c of [{...e.critere,source:" "},{...e.critere,valeur:Infinity},{...e.critere,valeur:NaN}]) {
    expect(saisirExigence(m,"volume",{...e,critere:c})).toBeNull();
    expect(verifierProgramme(m,[{...e,critere:c}])[0]?.etat).toBe("non-evalue");
  }
});
