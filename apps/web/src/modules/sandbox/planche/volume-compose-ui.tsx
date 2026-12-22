/**
 * Volume composé (famille F04 « Solides et booléens », lot 1 ; maquettes f04-lot1a, f04-lot1b, f04-lot1c validées le
 * 29.11.2026, point 40) : case « Garder les volumes modifiables » dans la vue, encart du volume ouvert, recours d'une
 * retouche refusée. Affichage seulement : les opérations sont celles du modèle (`volume-compose.ts`).
 */
import { lireMotifVolume, type lireListeOperationsVolume, type OperationVolume, type DiagnosticAretesVolume } from "@parcours/sandbox-planche-model";
import type { CleMessage } from "../messages";
import { t, tn } from "../messages";
import { Pictogramme } from "../pictogrammes/Pictogramme";
import { COMMANDE_FINALISER_VOLUME, commandeListeVolume, type IdCommandeListeVolume } from "./commandes-objets";
import { afficherRaccourci } from "./outils-planche";
import { PliableInfo } from "./section-info";

/** Maquette f04-lot1a : case dans la vue, pendant Union, Soustraction et Intersection ; décochée par défaut. */
export function OptionVolumesModifiables({ coche, lecture, onBasculer }: { readonly coche: boolean; readonly lecture: boolean; readonly onBasculer: (coche: boolean) => void }) {
  return (
    <label className="planche-volume-option" onPointerDown={(e) => e.stopPropagation()} data-planche-volume-option>
      <input type="checkbox" checked={coche} disabled={lecture} onChange={(e) => onBasculer(e.target.checked)} />
      {t("planche.volume.option")}
    </label>
  );
}

export interface SourceAffichee {
  readonly id: string;
  readonly nom: string;
  readonly role: "base" | "union" | "soustraction" | "intersection";
}

/** Maquette f04-lot1b : encart du volume composé ouvert (sources numérotées, rôle, entrée et sortie). */
export function EncartVolumeOuvert({ sources }: { readonly sources: readonly SourceAffichee[] }) {
  return (
    <aside className="planche-volume-encart" aria-label={t("planche.volume.encart.titre")} onPointerDown={(e) => e.stopPropagation()} data-planche-volume-encart>
      <b>{t("planche.volume.encart.titre")}</b> · {t("planche.volume.encart.nombre", { nombre: String(sources.length) })}
      <ol>
        {sources.map((s) => (
          <li key={s.id} data-planche-volume-source={s.id} data-role={s.role}>
            <span translate="no">{s.nom}</span> — {s.role === "soustraction" ? <b className="planche-volume-retiree">{t("planche.volume.role.soustraction")}</b> : t(`planche.volume.role.${s.role}` as CleMessage)}
          </li>
        ))}
      </ol>
      <p>{t("planche.volume.encart.outils")}</p>
      <p>
        <b>{t("planche.volume.encart.sortie")}</b> {t("planche.volume.encart.sortie-avant")}
        <kbd>{t("planche.volume.encart.echap")}</kbd>
        {t("planche.volume.encart.sortie-apres")}
      </p>
      <p className="planche-volume-gris">{t("planche.volume.encart.entree")}</p>
    </aside>
  );
}

/** Maquette f04-lot1c : recours d'une retouche refusée sur un volume composé fermé. */
export function RecoursRetoucheVolume({ lecture, onOuvrir, onFinaliser }: { readonly lecture: boolean; readonly onOuvrir: () => void; readonly onFinaliser: () => void }) {
  return (
    <span className="planche-volume-recours" data-planche-volume-recours>
      <button type="button" className="est-principal" disabled={lecture} onClick={onOuvrir} data-planche-volume-ouvrir>
        {t("planche.volume.ouvrir")}
      </button>
      {/* Règle d'or : Finaliser est une commande complète (icône propre, menu Outils, raccourci de la porte Modification). */}
      <button
        type="button"
        disabled={lecture}
        onClick={onFinaliser}
        title={`${t(COMMANDE_FINALISER_VOLUME.libelle)} (${afficherRaccourci(COMMANDE_FINALISER_VOLUME.raccourci)})`}
        data-planche-volume-finaliser
        data-planche-commande={COMMANDE_FINALISER_VOLUME.id}
      >
        <Pictogramme picto={COMMANDE_FINALISER_VOLUME.picto} /> {t(COMMANDE_FINALISER_VOLUME.court)}
      </button>
    </span>
  );
}

/** Motif d'un recalcul refusé, dans la langue de l'interface (revue #761) ; un motif hors du modèle reste tel quel en français. */
export function motifVolumeAffiche(motif: string): string {
  const m = lireMotifVolume(motif);
  if (!m) return t("planche.volume.motif.inconnu", { motif });
  return t(`planche.volume.motif.${m.cle === "inconnu" ? "inconnu-objet" : m.cle}` as CleMessage, m.args);
}

/**
 * F04.2 : reste dans Info entité ; gestes explicites plutôt qu'un glisser-déposer inaccessible. Revue #761 : chaque geste
 * est une commande (icône, « Outils ▾ », raccourci Maj+Q) qui agit sur la ligne courante ; les contrôles de la ligne
 * appellent la même commande.
 */
export function ListeOperationsVolume({liste,lecture,provisoire,erreur,motifEdition,courante,choisir,executer,disponibilite,enAttente,defauts,indexDefaut}:{readonly liste:NonNullable<ReturnType<typeof lireListeOperationsVolume>>;
  readonly lecture:boolean; readonly motifEdition:string|null; readonly provisoire:boolean;readonly erreur:string|null;
  readonly courante:string|null; readonly choisir:(id:string)=>void; readonly enAttente:number;
  readonly defauts?:DiagnosticAretesVolume; readonly indexDefaut?:number|null;
  readonly executer:(id:IdCommandeListeVolume,ligne?:string,operation?:OperationVolume)=>void;
  readonly disponibilite:(id:IdCommandeListeVolume)=>CleMessage|null}){
  // Contre-revue #761 : pendant un recalcul, les gestes restent permis et attendent leur tour (rejoués dans l'ordre).
  const bloquee=lecture||liste.ouvert;
  const titre=(id:IdCommandeListeVolume)=>{const c=commandeListeVolume(id);return `${t(c.libelle)} (${afficherRaccourci(c.raccourci)})`;};
  const annuler=commandeListeVolume("annuler-recalcul-volume");
  const inspecter=commandeListeVolume("voir-aretes-volume");
  const precedent=commandeListeVolume("defaut-volume-precedent"),suivant=commandeListeVolume("defaut-volume-suivant");
  const arete=indexDefaut==null?undefined:defauts?.aretes[indexDefaut];
  const changer=commandeListeVolume("changer-operation-volume"), activer=commandeListeVolume("activer-operation-volume");
  const monter=commandeListeVolume("monter-operation-volume"), descendre=commandeListeVolume("descendre-operation-volume");
  return <section className="planche-volume-operations" aria-label={t("planche.volume.liste.titre")} data-planche-volume-operations>
    <PliableInfo nom="volumes" titre={t("planche.volume.liste.titre")} alerte={Boolean(erreur||liste.motif)}
      resultat={erreur??liste.motif??(provisoire?"calcul":undefined)}
      resume={<span className="est-abregeable">{erreur??(provisoire?t("planche.volume.liste.calcul"):liste.motif?t("planche.volume.liste.dernier",{motif:motifVolumeAffiche(liste.motif)}):tn("planche.volume.liste.resume",liste.sources.filter(s=>!s.base).length))}</span>}>
    {provisoire&&<p><span role="status">{t("planche.volume.liste.calcul")}</span>{" "}
      <button type="button" onClick={()=>executer(annuler.id)} disabled={disponibilite(annuler.id)!==null} title={titre(annuler.id)}
        data-planche-volume-annuler data-planche-commande={annuler.id}><Pictogramme picto={annuler.picto}/> {t("planche.volume.liste.annuler")}</button></p>}
    {enAttente>0&&<p role="status" data-planche-volume-en-attente={enAttente}>{t("planche.volume.liste.en-attente",{nombre:String(enAttente)})}</p>}
    {erreur&&<p role="alert">{erreur}{defauts&&<>{" · "}<span data-planche-volume-defaut-source>{t("planche.volume.defauts.source",{rang:String(defauts.rang),nom:defauts.nom})}</span></>}</p>}
    {defauts&&<div data-planche-volume-defauts>
      <button type="button" data-planche-commande={inspecter.id} title={titre(inspecter.id)}
        aria-pressed={!!arete} disabled={disponibilite(inspecter.id)!==null} onClick={()=>executer(inspecter.id)}>
        <Pictogramme picto={inspecter.picto}/> {t(arete?"planche.volume.defauts.masquer":"planche.volume.defauts.voir")}
      </button>
      {arete&&indexDefaut!=null&&<>
        <p role="status" data-planche-volume-defaut-courant={arete.id}>{t("planche.volume.defauts.compteur",{
          rang:String(defauts.rang),nom:defauts.nom,motif:t(`planche.volume.defauts.${arete.motif}`),
          index:String(indexDefaut+1),total:String(defauts.aretes.length),
        })}</p>
        {[precedent,suivant].map(c=><button key={c.id} type="button" data-planche-commande={c.id} title={titre(c.id)}
          disabled={disponibilite(c.id)!==null} onClick={()=>executer(c.id)}><Pictogramme picto={c.picto}/> {t(c.libelle)}</button>)}
      </>}
    </div>}
    {motifEdition&&<p className="inspecteur-aide">{motifEdition}</p>}
    {liste.ouvert&&<p>{t("planche.volume.liste.fermer")}</p>}
    {liste.motif&&<p role="status">{t("planche.volume.liste.dernier", {motif:motifVolumeAffiche(liste.motif)})}</p>}
    <ol>{liste.sources.map(s=><li key={s.id} data-planche-volume-operation={s.id} data-planche-volume-active={String(s.active)}
      data-planche-volume-courante={String(s.id===courante)} aria-current={s.id===courante?"true":undefined}
      onClick={()=>{if(!s.base)choisir(s.id);}} onFocus={()=>{if(!s.base)choisir(s.id);}}>
      <strong translate="no">{s.nom}</strong>{" "}{s.compose&&<small>{t("planche.volume.liste.compose")}</small>}
      {s.id===courante&&<small> · {t("planche.volume.liste.courante")}</small>}
      {s.base?<span> · {t("planche.volume.role.base")}</span>:<div>
        <label title={titre(changer.id)}><Pictogramme picto={changer.picto}/>{" "}{t("planche.volume.liste.operation")}{" "}
          <select aria-label={t("planche.volume.liste.operation-nom",{nom:s.nom})} value={s.operation} disabled={bloquee}
            data-planche-commande={changer.id}
            onKeyDown={e=>e.stopPropagation()} onChange={e=>executer(changer.id,s.id,e.target.value as OperationVolume)}>
            {(["union","soustraction","intersection"] as const).map(op=>
              <option key={op} value={op}>{t(`planche.volume.role.${op}`)}</option>)}
          </select>
        </label>{" "}
        <label title={titre(activer.id)}><input type="checkbox" checked={s.active} disabled={bloquee||!s.basculer}
          data-planche-commande={activer.id}
          onKeyDown={e=>e.stopPropagation()} onChange={()=>executer(activer.id,s.id)}/>{" "}
          <Pictogramme picto={activer.picto}/>{" "}{t("planche.volume.liste.active")}</label>
        {!s.active&&<small>{t("planche.volume.liste.sans-effet")}</small>}
        <button type="button" aria-label={t("planche.volume.liste.monter-nom",{nom:s.nom})} title={titre(monter.id)} disabled={bloquee||!s.monter}
          data-planche-commande={monter.id} onClick={()=>executer(monter.id,s.id)}><Pictogramme picto={monter.picto}/> {t("planche.volume.liste.monter")}</button>
        <button type="button" aria-label={t("planche.volume.liste.descendre-nom",{nom:s.nom})} title={titre(descendre.id)} disabled={bloquee||!s.descendre}
          data-planche-commande={descendre.id} onClick={()=>executer(descendre.id,s.id)}><Pictogramme picto={descendre.picto}/> {t("planche.volume.liste.descendre")}</button>
      </div>}
    </li>)}</ol>
    </PliableInfo>
  </section>;
}
