import { expect, it } from "vitest";
import { ajouterNiveau, modeleVide, modifierSolFini, v3 } from "@parcours/sandbox-planche-model";
import { creerConfirmationEscalierDroitHote } from "./escaliers-droit-confirmation-hote";

function fixture() {
  const bas = ajouterNiveau(modeleVide(), { nom:"RDC", altitude:0, hauteur:3 });
  if (!bas.ok) throw Error("niveau");
  const haut = ajouterNiveau(bas.modele, { nom:"R+1", altitude:3, hauteur:3 });
  if (!haut.ok) throw Error("niveau");
  const s1 = modifierSolFini(haut.modele,bas.id,0.08);
  if (!s1.ok) throw Error("sol");
  const s2 = modifierSolFini(s1.modele,haut.id,0.20);
  if (!s2.ok) throw Error("sol");
  const canalOfficiel = { id:"escaliers" };
  const etat = { planche:{}, revision:1, canalActif:canalOfficiel, modele:s2.modele, lectureSeule:false, racine:true };
  const saisie={ pied:v3(1,2,5), arrivee:v3(5.2,2,123), parametres:{ depart:bas.id, arrivee:haut.id, largeur:1, contremarches:16, paillasse:0.18 } };
  let appels=0;
  let concurrent=false;
  const action=creerConfirmationEscalierDroitHote({
    canalOfficiel,
    lire:()=>({...etat}),
    appliquerSiCourant:(avant,modele,id)=>{
      if(concurrent || avant.revision!==etat.revision || avant.modele!==etat.modele) return false;
      expect(modele.racine.occurrences[id]).toBeDefined();
      etat.modele=modele;
      appels++;
      return true;
    },
  });
  return { etat, saisie, action, appels:()=>appels, simulerConflit:()=>{concurrent=true;} };
}

it("confirme un escalier droit natif une seule fois, en utilisant les niveaux et non la cote des clics",()=>{
  const f=fixture();
  const p=f.action.preparer(f.saisie)!;
  expect(p.hauteur).toBe(3.12);
  expect(p.empreinte.every(v=>v.z===0.08)).toBe(true);
  expect(Object.keys(f.etat.modele.annotations?.escaliers ?? {})).toHaveLength(0);
  const r=f.action.confirmer(p.confirmation);
  expect(r.ok).toBe(true);
  if (!r.ok) throw Error(r.motif);
  expect(f.etat.modele.annotations?.escaliers?.[r.id]?.a.z).toBe(0.08);
  expect(f.appels()).toBe(1);
  expect(f.action.confirmer(p.confirmation)).toEqual({ok:false,motif:"confirmation_absente"});
});

it("refuse le canal de carte usurpé, le contexte imbriqué, la lecture seule et les niveaux inventés",()=>{
  const f=fixture();
  const vrai=f.etat.canalActif;
  f.etat.canalActif={id:"escaliers"};
  expect(f.action.preparer(f.saisie)).toBeNull();
  f.etat.canalActif=vrai;
  f.etat.racine=false;
  expect(f.action.preparer(f.saisie)).toBeNull();
  f.etat.racine=true;
  f.etat.lectureSeule=true;
  expect(f.action.preparer(f.saisie)).toBeNull();
  f.etat.lectureSeule=false;
  expect(f.action.preparer({...f.saisie,parametres:{...f.saisie.parametres,depart:"absent"}})).toBeNull();
  expect(f.appels()).toBe(0);
});

it("rejette l’annulation, un jeton d’une autre instance, une révision changée, une autre Planche et une concurrence au commit",()=>{
  const f=fixture();
  const proposer=()=>f.action.preparer(f.saisie)!.confirmation;
  const annule=proposer();
  f.action.annuler();
  expect(f.action.confirmer(annule)).toEqual({ok:false,motif:"confirmation_absente"});
  const enCours=proposer();
  const tiers=fixture();
  expect(f.action.confirmer(tiers.action.preparer(tiers.saisie)!.confirmation)).toEqual({ok:false,motif:"confirmation_absente"});
  f.etat.revision++;
  expect(f.action.confirmer(enCours)).toEqual({ok:false,motif:"contexte_change"});
  const changePlanche=proposer();
  f.etat.planche={};
  expect(f.action.confirmer(changePlanche)).toEqual({ok:false,motif:"contexte_change"});
  const lecture=proposer();
  f.etat.lectureSeule=true;
  expect(f.action.confirmer(lecture)).toEqual({ok:false,motif:"contexte_change"});
  f.etat.lectureSeule=false;
  const conflit=proposer();
  f.simulerConflit();
  expect(f.action.confirmer(conflit)).toEqual({ok:false,motif:"contexte_change"});
  expect(f.appels()).toBe(0);
});
