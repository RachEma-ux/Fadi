import { ChampNombre } from "./champ-nombre";
import { analyserSaisie, formaterLongueurUnite, saisieDuProjet, type MesureJeu, type Modele, type MotifJeu, type PositionJeu, type SegmentJeu, type UniteSaisie } from "@parcours/sandbox-planche-model";
import { useEffect, useRef, useState } from "react";
import { t } from "../messages";

export interface JeuxVoisinsAffiches {
  readonly racine: HTMLElement;
  readonly mesures: readonly MesureJeu[];
  readonly cadre: readonly SegmentJeu[];
}
interface Props {
  readonly modele: Modele;
  readonly mesures: readonly MesureJeu[];
  readonly lecture: boolean;
  readonly unite?: UniteSaisie | undefined;
  readonly separateur: "," | ".";
  readonly ecrireVue: (v: JeuxVoisinsAffiches | null)=>void;
  readonly prevoir: (m: MesureJeu, valeur: number)=>PositionJeu;
  readonly confirmer: (m: MesureJeu, valeur: number)=>boolean;
  readonly fermer: ()=>void;
}

export function JeuxVoisinsVue({modele,mesures,lecture,unite,separateur,ecrireVue,prevoir,confirmer,fermer}: Props) {
  const racine=useRef<HTMLDivElement|null>(null);
  const [mesure,setMesure]=useState<MesureJeu|null>(null);
  const [texte,setTexte]=useState("");
  const [apercu,setApercu]=useState<{valeur:number;cadre:readonly SegmentJeu[]} | null>(null);
  const [motif,setMotif]=useState<MotifJeu|null>(null);
  useEffect(() => {
    if(!racine.current)return;
    ecrireVue({racine:racine.current,mesures,cadre:apercu?.cadre??[]});
    return ()=>ecrireVue(null);
  },[mesures,apercu,ecrireVue]);
  const demarrer=(m:MesureJeu)=>{
    if(lecture || m.etat!=="libre")return;
    setMesure(m);setTexte(formaterLongueurUnite(m.distance!,unite,separateur,4));setApercu(null);setMotif(null);
  };
  const projeter=()=>{
    if(!mesure)return;
    const r=analyserSaisie(texte,{...saisieDuProjet(modele),attendu:"longueur",separateurDecimal:separateur});
    if(r.genre!=="longueur"){setMotif("valeur");setApercu(null);return;}
    const p=prevoir(mesure,r.valeur);
    if(!p.ok){setMotif(p.motif);setApercu(null);return;}
    setMotif(null);setApercu({valeur:r.valeur,cadre:p.cadre});
  };
  const libelle=(m:MesureJeu)=>t("planche.jeux-voisins.direction",{axe:m.direction.toUpperCase(),
    mesure:m.distance===null?t(`planche.jeux-voisins.motif.${m.etat==="libre"?"sans-voisin":m.etat}`):formaterLongueurUnite(m.distance,unite,separateur,3)});
  return <div className="planche-jeux-voisins" ref={racine} data-planche-jeux-voisins>
    {mesures.map(m=><button type="button" key={m.direction} data-planche-jeu-direction={m.direction} data-planche-jeu-etat={m.etat}
      disabled={lecture||m.etat!=="libre"} className="planche-jeu-cote" title={libelle(m)}
      aria-pressed={mesure?.direction===m.direction} onClick={()=>demarrer(m)}>{libelle(m)}</button>)}
    <div className="planche-jeu-saisie" role="group" aria-label={t("planche.jeux-voisins.titre")}
      onKeyDown={e=>{e.stopPropagation();if(e.key==="Escape"){e.preventDefault();fermer();}}}>
      {!mesure && <p>{t(lecture?"planche.jeux-voisins.lecture":"planche.jeux-voisins.aide")}</p>}
      {mesure && <form onSubmit={e=>{e.preventDefault();projeter();}}>
        <label className="planche-debit-champ">
          <span>{t("planche.jeux-voisins.saisie",{axe:mesure.direction.toUpperCase()})}</span>
          <ChampNombre autoFocus inputMode="decimal" data-planche-jeu-saisie value={texte} onChange={e=>{setTexte(e.target.value);setApercu(null);setMotif(null);}}/>
        </label>
        <button type="submit" data-planche-jeu-prevoir>{t("planche.jeux-voisins.prevoir")}</button>
        <button type="button" disabled={!apercu||lecture} data-planche-jeu-confirmer onClick={()=>{
          if(apercu&&!confirmer(mesure,apercu.valeur)){setApercu(null);setMotif("perime");}
        }}>{t("planche.jeux-voisins.confirmer")}</button>
      </form>}
      {motif && <p role="status" data-planche-jeu-refus={motif}>{t(`planche.jeux-voisins.motif.${motif}`)}</p>}
      <button type="button" data-planche-jeu-fermer onClick={fermer}>{t("planche.jeux-voisins.fermer")}</button>
    </div>
  </div>;
}
