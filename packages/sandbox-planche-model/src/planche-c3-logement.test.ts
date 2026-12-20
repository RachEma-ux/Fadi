import { expect, it } from "vitest";
import { ajouterRectangle, modeleVide } from "./geometrie-libre.js";
import { creerLocal } from "./locaux.js";
import { v3 } from "./vecteur.js";
import { verifierChemin, verifierUnite, saisirAccessibilite, releverUnites } from "./planche-c3-logement.js";

let m = modeleVide();
const [a,b,c] = [0,1,2].map(i => {
  const s = ajouterRectangle(m,v3(i*5,0,0),v3(3,0,0),v3(0,4,0)).modele;
  const face = Object.keys(s.racine.faces).find(k=>!m.racine.faces[k])!;
  const r = creerLocal(s,face,{numero:String(i),nom:"Essai",hauteur:3});
  if (!r.ok) throw Error(r.erreur);
  m = r.modele;
  return r.id;
}) as [string,string,string];
const critere = {source:"Essai",sens:"minimum" as const,valeur:2};
const p = {depart:a,arrivee:b,repere:"A",grandeur:"Largeur",unite:"m",mesure:2,sourceMesure:"Essai",critere};
const q = {...p,depart:b,arrivee:c,repere:"B"};
const chemin = {depart:a,arrivee:c,passages:[p,q]};

it("distingue rupture, premier obstacle, absence de mesure et valeur nulle",()=>{
  expect(verifierChemin(m,chemin).etat).toBe("satisfait");
  expect(verifierChemin(m,{...chemin,passages:[p,{...q,depart:a}]}).premierObstacle).toBe(1);
  expect(verifierChemin(m,{...chemin,passages:[p]}).ruptureFinale).toBe(true);
  expect(verifierChemin(m,{...chemin,passages:[{...p,mesure:0},{...q,mesure:1}]}).premierObstacle).toBe(0);
  expect(verifierChemin(m,{...chemin,passages:[p,{...q,mesure:null}]}).etat).toBe("non-evalue");
});
it("lie chaque fonction à son propre local et à un chemin depuis l'entrée",()=>{
  const f = {fonction:"Essai",source:"Fiche",local:c,chemin};
  expect(verifierUnite(m,a,[f]).etat).toBe("satisfait");
  expect(verifierUnite(m,a,[{...f,local:b}]).etat).toBe("non-evalue");
  expect(verifierUnite(m,a,[]).etat).toBe("non-evalue");
});

it("ne qualifie pas un repère inconnu de point bloquant", () => {
  for (const passages of [[p,{...q,arrivee:""}],[{...p,depart:"absent"},q],[p,{...q,sourceMesure:" "}]]) {
    expect(verifierChemin(m,{...chemin,passages})).toMatchObject({
      etat:"non-evalue", ruptureFinale:false, premierObstacle:null
    });
  }
  expect(verifierChemin(m,{...chemin,passages:[q,p]}).premierObstacle).toBe(0);
});

it("réévalue la desserte après modification ou retrait d'un chemin partagé",()=>{
  const trajet = {genre:"chemin" as const,nom:"Essai",chemin};
  const f = {genre:"fonction" as const,logement:"A",entree:a,local:c,fonction:"Essai",source:"Fiche",parcours:"voie"};
  const initial = saisirAccessibilite(m,"voie",trajet)!;
  expect(saisirAccessibilite(initial,"usage",{...f,local:b})).toBeNull();
  const revision = saisirAccessibilite(initial,"usage",f)!;
  expect(releverUnites(revision)?.[0]?.etat).toBe("satisfait");
  const obstacle = saisirAccessibilite(revision,"voie",{...trajet,chemin:{...chemin,passages:[p,{...q,mesure:0}]}})!;
  expect(releverUnites(obstacle)?.[0]?.etat).toBe("ecart");
  const retrait = saisirAccessibilite(obstacle,"voie",null)!;
  expect(releverUnites(retrait)?.[0]?.etat).toBe("non-evalue");
  expect(releverUnites(revision)?.[0]?.etat).toBe("satisfait");
});
it("refuse les mesures sans source et admet une mesure explicitement absente",()=>{
  const saisir = (mesure:number|null)=>saisirAccessibilite(m,"voie",{genre:"chemin",nom:"Essai",
    chemin:{...chemin,passages:[p,{...q,mesure,sourceMesure:""}]}});
  expect(saisir(1)).toBeNull();
  expect(saisir(null)).not.toBeNull();
});
