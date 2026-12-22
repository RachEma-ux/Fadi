/** F10.C2.2 : outils et sélection d’habillage dans le panneau Feuilles, pas dans le modèle 3D. */
import { ChampNombre } from "./champ-nombre";
import { useEffect, useState } from "react";
import {
  CADRE, HABILLAGE_TEXTE_MAX, HAUTEURS_ISO_3098, POINTS_HABILLAGE_MAX, TEXTES_DEFAUT,
  type CompositionFeuille, type DessinHabillageFeuille, type Feuille, type HabillageFeuille, type P2, type PrimitiveFeuille,
} from "@parcours/sandbox-planche-model";
import { t } from "../messages";

export interface ActionsHabillagePapier {
  readonly poser: (dessin: DessinHabillageFeuille) => boolean;
  readonly retirer: (id: string) => boolean;
  readonly fermer: () => void;
}
type OutilHabillage = DessinHabillageFeuille["genre"];
const PLUMES = [.13, .18, .25, .35, .5, .7] as const;

export function pointSurPapier(rect: { left: number; top: number; width: number; height: number }, client: P2,
  papier: Pick<CompositionFeuille,"largeur" | "hauteur">): P2 | null {
  if (rect.width <= 0 || rect.height <= 0 || papier.largeur <= 0 || papier.hauteur <= 0) return null;
  const x = (client.x - rect.left) * papier.largeur / rect.width;
  const y = (client.y - rect.top) * papier.hauteur / rect.height;
  return [x,y].every(Number.isFinite) && x >= 0 && x <= papier.largeur && y >= 0 && y <= papier.hauteur ? { x,y } : null;
}

export function useHabillagePapier(feuille: Feuille | null, c: CompositionFeuille | null, actions: ActionsHabillagePapier | undefined, lecture: boolean) {
  const actif = !!(feuille && c && actions && !lecture);
  const id = feuille?.id ?? null;
  const [outil,setOutil] = useState<OutilHabillage>("texte");
  const [texte,setTexte] = useState("");
  const [hauteur,setHauteur] = useState<number>(TEXTES_DEFAUT.titres);
  const [plume,setPlume] = useState(EPAISSEURS_PAPIER_DEFAUT);
  const [trace,setTrace] = useState<{ readonly id:string; readonly points:readonly P2[] } | null>(null);
  const [choisi,setChoisi] = useState<string | null>(null);
  const [refus,setRefus] = useState(false);
  const [xTexte,setX] = useState("");
  const [yTexte,setY] = useState("");
  useEffect(() => {
    setTrace(null); setChoisi(null); setRefus(false); setX(""); setY("");
  }, [actif,id]);
  const points = actif && trace?.id === id ? (trace?.points ?? []) : [];
  const dessine = actif && trace !== null && trace.id === id;
  const selection = actif ? (feuille?.habillages?.find(h => h.id === choisi) ?? null) : null;
  const annuler = () => { setTrace(null); setRefus(false); };
  const armer = () => {
    if (!actif || !id || (outil === "texte" && !texte.trim())) return;
    setTrace({ id,points:[] }); setChoisi(null); setRefus(false);
  };
  const valider = (dessin: DessinHabillageFeuille) => {
    if (!actif || !actions) return;
    if (actions.poser(dessin)) annuler();
    else setRefus(true);
  };
  const ajouter = (p: P2) => {
    if (!dessine || !id || !c) return;
    const point = { x: Math.round(p.x * 10) / 10, y: Math.round(p.y * 10) / 10 };
    if (![point.x,point.y].every(Number.isFinite) || point.x < CADRE.reliure || point.y < CADRE.marge ||
      point.x > c.largeur-CADRE.marge || point.y > c.hauteur-CADRE.marge ||
      points.length >= POINTS_HABILLAGE_MAX || points.some((q,i) => i === points.length-1 && Math.hypot(q.x-point.x,q.y-point.y) <= .01)) {
      setRefus(true); return;
    }
    setRefus(false);
    if (outil === "texte") {
      valider({ genre:"texte",point,texte:texte.trim(),hauteur }); return;
    }
    if (outil === "ligne" && points.length === 1) {
      valider({ genre:"ligne",points:[points[0]!,point],plume }); return;
    }
    setTrace({id,points:[...points,point]});
  };
  const terminer = () => {
    if (dessine && outil === "polyligne" && points.length >= 3) valider({ genre:"polyligne",points,plume });
  };
  const retirer = () => {
    if (selection && actions?.retirer(selection.id)) setChoisi(null);
  };
  const changerOutil = (o: OutilHabillage) => { annuler(); setOutil(o); };
  return { actif,outil,changerOutil,texte,setTexte,hauteur,setHauteur,plume,setPlume,points,dessine,selection,setChoisi,
    refus,armer,annuler,ajouter,terminer,retirer,xTexte,setX,yTexte,setY };
}
const EPAISSEURS_PAPIER_DEFAUT = .25;
type EtatHabillagePapier = ReturnType<typeof useHabillagePapier>;

export function apercuHabillagePapier(c: CompositionFeuille, h: Pick<EtatHabillagePapier,"points" | "selection">): CompositionFeuille {
  const couleur = [28,96,198] as const;
  const prims: PrimitiveFeuille[] = [];
  const surligne = (points: readonly P2[]) => {
    if (points.length >= 2) prims.push({ genre:"trait",a:points[0]!,b:points[points.length-1]!,trace:points,epaisseur:.5,tirets:[1.5,1],couleur });
    for (const p of points) prims.push({ genre:"trait",a:{ x:p.x-1,y:p.y },b:{ x:p.x+1,y:p.y },epaisseur:.5,couleur });
  };
  if (h.selection?.genre === "texte") {
    const p = h.selection.point;
    surligne([p]);
  } else if (h.selection) surligne(h.selection.points);
  surligne(h.points);
  return prims.length ? { ...c,primitives:[...c.primitives,...prims] } : c;
}

export function HabillageFeuilleUi({ etat:e, habillages, fermer }: { readonly etat:EtatHabillagePapier; readonly habillages:readonly HabillageFeuille[]; readonly fermer:()=>void }) {
  const saisie = (s: string) => s.trim() ? Number(s.replace(",",".")) : NaN;
  return <fieldset className="planche-feuilles-champ" data-planche-habillage onKeyDown={ev => {
    ev.stopPropagation();
    if (ev.key === "Escape") { ev.preventDefault(); e.annuler(); }
  }}>
    <legend>{t("planche.feuilles.habiller-feuille")}</legend>
    <p className="inspecteur-aide">{t("planche.feuilles.habillage.aide")}</p>
    <label className="planche-feuilles-champ">{t("planche.feuilles.habillage.outil")}
      <select data-planche-habillage-outil value={e.outil} onChange={ev => e.changerOutil(ev.target.value as OutilHabillage)}>
        {(["texte","ligne","polyligne"] as const).map(o => <option key={o} value={o}>{t(`planche.feuilles.habillage.${o}`)}</option>)}
      </select>
    </label>
    {e.outil === "texte" ? <>
      <label className="planche-feuilles-champ">{t("planche.feuilles.habillage.texte")}
        <input data-planche-habillage-texte value={e.texte} maxLength={HABILLAGE_TEXTE_MAX} onChange={ev => e.setTexte(ev.target.value)} />
      </label>
      <label className="planche-feuilles-champ">{t("planche.feuilles.habillage.hauteur")}
        <select value={e.hauteur} onChange={ev => e.setHauteur(Number(ev.target.value))}>
          {HAUTEURS_ISO_3098.map(h => <option key={h} value={h}>{h} mm</option>)}
        </select>
      </label>
    </> : <label className="planche-feuilles-champ">{t("planche.feuilles.habillage.plume")}
      <select value={e.plume} onChange={ev => e.setPlume(Number(ev.target.value))}>{PLUMES.map(p => <option key={p} value={p}>{p} mm</option>)}</select>
    </label>}
    <div className="planche-debit-barre">
      <button type="button" data-planche-habillage-armer disabled={e.dessine || (e.outil === "texte" && !e.texte.trim())} onClick={e.armer}>{t("planche.feuilles.habillage.dessiner")}</button>
      {e.dessine && <button type="button" data-planche-habillage-annuler onClick={e.annuler}>{t("planche.feuilles.habillage.annuler")}</button>}
      {e.dessine && e.outil === "polyligne" && <button type="button" data-planche-habillage-terminer disabled={e.points.length < 3} onClick={e.terminer}>{t("planche.feuilles.habillage.terminer")}</button>}
      <button type="button" onClick={fermer}>{t("planche.feuilles.habillage.fermer")}</button>
    </div>
    {e.dessine && <>
      <p role="status">{t("planche.feuilles.habillage.points", { n:String(e.points.length) })}</p>
      <label className="planche-feuilles-champ">{t("planche.feuilles.habillage.x")} <ChampNombre inputMode="decimal" value={e.xTexte} onChange={v => e.setX(v.target.value)} /></label>
      <label className="planche-feuilles-champ">{t("planche.feuilles.habillage.y")} <ChampNombre inputMode="decimal" value={e.yTexte} onChange={v => e.setY(v.target.value)} /></label>
      <button type="button" onClick={() => e.ajouter({x:saisie(e.xTexte),y:saisie(e.yTexte)})}>{t("planche.feuilles.habillage.ajouter-point")}</button>
    </>}
    {e.refus && <p role="alert">{t("planche.feuilles.habillage.refus")}</p>}
    {habillages.length > 0 && <div className="planche-feuilles-champ">
      <label>{t("planche.feuilles.habillage.liste")} <select data-planche-habillage-liste value={e.selection?.id ?? ""} onChange={v => { e.annuler(); e.setChoisi(v.target.value || null); }}>
        <option value="">{t("planche.feuilles.habillage.aucun")}</option>
        {habillages.map((h,i) => <option key={h.id} value={h.id}>{i+1} · {h.genre === "texte" ? h.texte : t(`planche.feuilles.habillage.${h.genre}`)}</option>)}
      </select></label>
      <button type="button" data-planche-habillage-retirer disabled={!e.selection} onClick={e.retirer}>{t("planche.feuilles.habillage.retirer")}</button>
    </div>}
  </fieldset>;
}
