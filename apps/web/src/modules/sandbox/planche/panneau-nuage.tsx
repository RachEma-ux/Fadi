/**
 * Panneau de l'étape 7f du lot C4 (cas 4 du catalogue des extensions : D10-F23a-009) : « Nuage de points ». Relevé posé
 * en référence verrouillée ; tranche horizontale (altitude, épaisseur) et boîte de découpe réglée par ses poignées dans
 * la vue ; accrochage aux points mesurés ; plan ajusté aux points choisis (maquette validée).
 */
import { ChampNombre } from "./champ-nombre";
import { useEffect, type ReactNode } from "react";
import { t } from "../messages";
import { Pictogramme } from "../pictogrammes/Pictogramme";
import { COMMANDES_NUAGE, type Disponibilite, type IdCommandeNuage } from "./commandes-objets";
import { afficherRaccourci } from "./outils-planche";

const arreter = (e: { stopPropagation(): void }) => e.stopPropagation();

export interface FicheNuage {
  readonly fichier: string;
  readonly points: string;
  readonly unite: string;
}

export function PanneauNuage({
  fiche,
  etat,
  altitude,
  onAltitude,
  epaisseur,
  onEpaisseur,
  boite,
  recadrage, changerRecadrage, dessiner, dessine, sommets, terminer, annulerTrace, retirerContour, contourActif,
  positionsRecadrees, avecCouleurs, planDisponible, poserPlan,
  accrocher,
  onAccrocher,
  choisis,
  resultat,
  erreur,
  executer,
  disponibilite,
  charger,
}: {
  /** Fiche du nuage posé, ou `null` sans nuage. */
  fiche: FicheNuage | null;
  /** Lecture du fichier archivé : en cours, introuvable, ou prête. */
  etat: "lecture" | "introuvable" | "pret";
  altitude: string;
  onAltitude: (v: string) => void;
  epaisseur: string;
  onEpaisseur: (v: string) => void;
  /** Texte de la boîte de découpe (dimensions et points de la tranche). */
  boite: string | null;
  recadrage:"boite"|"polygone";
  changerRecadrage:(mode:"boite"|"polygone")=>void;
  dessiner:()=>void;
  dessine:boolean;
  sommets:number;
  terminer:()=>void;
  annulerTrace:()=>void;
  retirerContour:()=>void;
  contourActif:boolean;
  positionsRecadrees:number;
  avecCouleurs:boolean;
  planDisponible:boolean;
  poserPlan:(destination:"travail"|"face")=>void;
  accrocher: boolean;
  onAccrocher: (v: boolean) => void;
  choisis: number;
  resultat: string | null;
  erreur: string | null;
  executer: (id: IdCommandeNuage) => void;
  disponibilite: (id: IdCommandeNuage) => Disponibilite;
  /** Bouton « Charger une référence » (commande existante des références), montré sans nuage. */
  charger: ReactNode;
}) {
  const c = COMMANDES_NUAGE.find((x) => x.id === "ajuster-plan-nuage")!;
  const d = disponibilite("ajuster-plan-nuage");
  const touche = c.raccourci.split(",").pop()!.trim();
  useEffect(()=>{
    if(!dessine)return;
    const echap=(e:KeyboardEvent)=>{
      if(e.key==="Escape"){e.preventDefault();e.stopImmediatePropagation();annulerTrace();}
    };
    window.addEventListener("keydown",echap,true);
    return ()=>window.removeEventListener("keydown",echap,true);
  },[dessine,annulerTrace]);
  return (
    <div className="planche-controle planche-fonds planche-ifc planche-visionneuse planche-nuage" data-planche-nuage>
      <p className="inspecteur-aide">{t("planche.nuage.aide")}</p>
      {!fiche ? (
        <>
          <p className="inspecteur-aide" data-planche-nuage-vide>{t("planche.nuage.vide")}</p>
          <div className="planche-debit-barre">{charger}</div>
        </>
      ) : (
        <>
          <dl className="planche-nuage-fiche" data-planche-nuage-fiche>
            <dt>{t("planche.nuage.fichier")}</dt>
            <dd>{fiche.fichier}</dd>
            <dt>{t("planche.nuage.points")}</dt>
            <dd data-planche-nuage-points>{fiche.points}</dd>
            <dt>{t("planche.nuage.unite")}</dt>
            <dd>{fiche.unite}</dd>
            {avecCouleurs&&<><dt>{t("planche.nuage.couleurs")}</dt><dd data-planche-nuage-couleurs>{t("planche.nuage.couleurs.origine")}</dd></>}
          </dl>
          {etat !== "pret" && <p className="inspecteur-aide" data-planche-nuage-etat={etat}>{t(etat === "lecture" ? "planche.nuage.lecture" : "planche.nuage.introuvable")}</p>}
          <p className="planche-statut-titre"><b>{t("planche.nuage.tranche")}</b></p>
          <div className="planche-nuage-tranche">
            <label>
              {t("planche.nuage.altitude")}
              <ChampNombre type="text" inputMode="decimal" value={altitude} onKeyDown={arreter} onChange={(e) => onAltitude(e.target.value)} data-planche-nuage-altitude />
            </label>
            <label>
              {t("planche.nuage.epaisseur")}
              <ChampNombre type="text" inputMode="decimal" value={epaisseur} onKeyDown={arreter} onChange={(e) => onEpaisseur(e.target.value)} data-planche-nuage-epaisseur />
            </label>
          </div>
          <div className="planche-debit-barre" role="group" aria-label={t("planche.nuage.recadrage")}>
            <button type="button" aria-pressed={recadrage==="boite"} data-planche-nuage-mode="boite" onClick={()=>changerRecadrage("boite")}>{t("planche.nuage.mode.boite")}</button>
            <button type="button" aria-pressed={recadrage==="polygone"} data-planche-nuage-mode="polygone" onClick={()=>changerRecadrage("polygone")}>{t("planche.nuage.mode.polygone")}</button>
          </div>
          {recadrage==="polygone"&&<div data-planche-nuage-polygone>
            {dessine?<>
              <p className="inspecteur-aide" data-planche-nuage-sommets={sommets}>{t("planche.nuage.polygone.trace",{n:String(sommets)})}</p>
              <button type="button" data-planche-nuage-polygone-terminer onClick={terminer}>{t("planche.nuage.polygone.terminer")}</button>{" "}
              <button type="button" onClick={annulerTrace}>{t("planche.nuage.polygone.annuler")}</button>
            </>:<>
              <button type="button" data-planche-nuage-polygone-dessiner disabled={etat!=="pret"} onClick={dessiner}>{t("planche.nuage.polygone.dessiner")}</button>{" "}
              {contourActif&&<button type="button" data-planche-nuage-polygone-retirer onClick={retirerContour}>{t("planche.nuage.polygone.retirer")}</button>}
            </>}
            {contourActif&&<p className="inspecteur-aide" data-planche-nuage-positions={positionsRecadrees}>{t("planche.nuage.polygone.retenus",{n:String(positionsRecadrees)})}</p>}
          </div>}
          {boite && <p className="inspecteur-aide" data-planche-nuage-boite>{boite}</p>}
          <label className="planche-nuage-accrocher">
            <input type="checkbox" checked={accrocher} onKeyDown={arreter} onChange={(e) => onAccrocher(e.target.checked)} data-planche-nuage-accrocher /> {t("planche.nuage.accrocher")} <small>{t("planche.nuage.accrocher.aide")}</small>
          </label>
          <div className="planche-debit-barre" role="toolbar" aria-label={t("planche.nuage.barre")}>
            <button
              type="button"
              disabled={!d.disponible}
              title={`${t(c.libelle)} (${afficherRaccourci(c.raccourci)})${d.motif ? ` — ${t(d.motif)}` : ""}`}
              aria-label={t(c.libelle)}
              onClick={() => executer("ajuster-plan-nuage")}
              data-planche-commande="ajuster-plan-nuage"
            >
              <Pictogramme picto={c.picto} /> {t(c.court)} <kbd>{afficherRaccourci(touche)}</kbd>
            </button>
          </div>
          <p className="planche-nuage-resultat" data-planche-nuage-resultat={resultat ? "plan" : "choisis"}>{resultat ?? t("planche.nuage.choisis", { n: String(choisis) })}</p>
          {planDisponible&&<div className="planche-debit-barre" role="group" aria-label={t("planche.nuage.plan.poser")}>
            {(["plan-travail-nuage","poser-face-nuage"] as const).map(id=>{
              // Règle d'or D-202 (revue Codex de #775) : commandes du registre, pictogramme et raccourci propres.
              const cc=COMMANDES_NUAGE.find(x=>x.id===id)!,dd=disponibilite(id),tt=cc.raccourci.split(",").pop()!.trim();
              return <button key={id} type="button" disabled={!dd.disponible} data-planche-nuage-poser={id==="plan-travail-nuage"?"travail":"face"} data-planche-commande={id}
                title={`${t(cc.libelle)} (${afficherRaccourci(cc.raccourci)})${dd.motif?` — ${t(dd.motif)}`:""}`} aria-label={t(cc.libelle)}
                onClick={()=>poserPlan(id==="plan-travail-nuage"?"travail":"face")}>
                <Pictogramme picto={cc.picto}/> {t(cc.court)} <kbd>{afficherRaccourci(tt)}</kbd>
              </button>;
            })}
          </div>}
        </>
      )}
      {erreur && <p className="planche-message" role="alert" data-planche-nuage-erreur>{erreur}</p>}
      <p className="inspecteur-aide">{t("planche.nuage.formats")}</p>
    </div>
  );
}

/** Bulle « Boîte de découpe : poignées dans la vue », posée sur la vue (maquette validée). */
export function BulleNuage({mode}:{mode:"boite"|"polygone"}) {
  return <p className="planche-nuage-bulle" data-planche-nuage-bulle>{t(mode==="boite"?"planche.nuage.bulle":"planche.nuage.polygone.bulle")}</p>;
}
