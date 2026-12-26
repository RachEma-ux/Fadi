/**
 * B7-3 · écran « Sources d'acquisition » du responsable de publication (☰ › Administration GeoData) : activer une source
 * sur une fiche approuvée, ou la couper, avec sa licence et les budgets de ses plans. Deux temps et un motif pour chaque
 * geste. Le serveur relit la fiche et refait tous les contrôles.
 */
import { useCallback, useEffect, useState } from "react";
import {
  cleFiche, corpsActivation, effetActivation, effetCoupure, etatPlan, etatSource, fichesActivables, filtrerSources, libellesRefus, phraseActivation, phraseBudget,
  phraseFichesBloquees, phrasePlansPrives, PREUVE_MAX, resumeSources, SAISIE_SOURCE_VIDE, SECTIONS_SOURCES, usagesBloques,
  type FicheActivableRecue, type SaisieSource, type SourceAdministreeRecue,
} from "../administration-sources-ops";
import { apiAdministration, ErreurGeoData } from "../client";
import { GesteConfirme, texteErreur } from "./ConfirmationGeste";
import { IconeTabler } from "./IconeTabler";

const motifsDuRefus = (e: unknown): readonly string[] =>
  e instanceof ErreurGeoData && Array.isArray(e.corps["motifs"]) && e.corps["motifs"].length ? libellesRefus(e.corps["motifs"].map(String)) : [texteErreur(e)];
/** Texte reçu, laissé tel quel ; absent → « Non évalué ». */
const Recu = ({ texte }: { readonly texte: string | null }) => (texte ? <span translate="no">{texte}</span> : <span>Non évalué</span>);

function FormulaireActivation(p: { readonly fiches: readonly FicheActivableRecue[]; readonly envoyer: (corps: Parameters<typeof apiAdministration.activerSource>[1]) => Promise<void>; readonly onAbandon: () => void }) {
  const [s, setS] = useState<SaisieSource>(SAISIE_SOURCE_VIDE);
  const [confirme, setConfirme] = useState(false);
  const pret = corpsActivation(s, p.fiches);
  const choisie = fichesActivables(p.fiches).find((f) => cleFiche(f) === s.cle);
  const bloquees = phraseFichesBloquees(p.fiches);
  return (
    <div className="gd-gabarit-formulaire" data-gd-activation>
      <label>Fiche approuvée
        <select value={s.cle} disabled={confirme} onChange={(e) => setS({ ...s, cle: e.target.value })} data-gd-fiche>
          <option value="">Choisir une fiche</option>
          {fichesActivables(p.fiches).map((f) => <option key={cleFiche(f)} value={cleFiche(f)} translate="no">{f.titre}</option>)}
        </select></label>
      {choisie && <p className="gd-discret">Licence : <Recu texte={choisie.licence} /></p>}
      {bloquees && <p className="gd-discret">{bloquees}</p>}
      <label>Preuve de la couverture vérifiée
        <textarea value={s.couverture} maxLength={PREUVE_MAX} disabled={confirme} onChange={(e) => setS({ ...s, couverture: e.target.value })} data-gd-couverture /></label>
      <label>Preuve de la qualité (facultative)
        <textarea value={s.qualite} maxLength={PREUVE_MAX} disabled={confirme} onChange={(e) => setS({ ...s, qualite: e.target.value })} data-gd-qualite /></label>
      {!confirme && <div className="gd-actions">
        <button type="button" disabled={!pret} onClick={() => setConfirme(true)} data-gd-continuer><IconeTabler nom="chevron-right" /> Voir l'effet et confirmer</button>
        <button type="button" onClick={p.onAbandon} data-gd-abandonner><IconeTabler nom="x" /> Ne rien changer</button>
      </div>}
      {confirme && pret && <GesteConfirme titre="Confirmer l'activation" effets={effetActivation(pret.corps.qualitePreuve !== null)} danger={false} motifsDuRefus={motifsDuRefus}
        envoyer={(motif) => p.envoyer({ ...pret.corps, motif })} onAbandon={() => setConfirme(false)} />}
    </div>
  );
}

function LigneSource(p: { readonly source: SourceAdministreeRecue; readonly fiches: readonly FicheActivableRecue[]; readonly onFait: (avis: string) => void; readonly onPerimee: () => void }) {
  const s = p.source;
  const [ouvert, setOuvert] = useState(false);
  const a = s.activation;
  const agir = async (f: () => Promise<unknown>, avis: string) => {
    try { await f(); } catch (e) {
      // Activation changée entre-temps par un autre compte : la liste est relue.
      if (e instanceof ErreurGeoData && (e.statut === 404 || e.code === "deja_activee")) p.onPerimee();
      throw e;
    }
    p.onFait(avis);
  };
  const bloques = a ? usagesBloques(a.droits) : [];
  const prives = phrasePlansPrives(s.plansPrives);
  return (
    <li className="gd-carte-couche" data-gd-source={s.id}>
      <strong translate="no">{s.jeu}</strong>
      <p className="gd-discret" translate="no">{s.producteur} · {s.territoire}</p>
      <p className="gd-discret">{phraseActivation(s)}</p>
      {a ? (
        <>
          <p className="gd-discret">Fiche approuvée : <Recu texte={a.fiche} /></p>
          <p className="gd-discret">Licence : <Recu texte={a.licence} /></p>
          {bloques.length > 0 && <p className="gd-discret">Usages non autorisés : {bloques.map((u, i) => <span key={u}>{i > 0 && ", "}<span>{u}</span></span>)}</p>}
          <p className="gd-discret">Preuve de la couverture : <Recu texte={a.couverturePreuve} /></p>
          <p className="gd-discret">Preuve de la qualité : <Recu texte={a.qualitePreuve} /></p>
          <p className="gd-discret">Motif de l'activation : <Recu texte={a.motif} /></p>
        </>
      ) : <p className="gd-discret">Licence indiquée par le registre, à vérifier : <Recu texte={s.licenceIndicative} /></p>}
      {!a && s.revocation && <p className="gd-discret">Motif de la coupure : <Recu texte={s.revocation.motif} /></p>}
      {s.plans.length === 0 ? <p className="gd-discret">Quota : Non évalué. Aucun plan d'acquisition commun n'a de budget.</p>
        : <ul data-gd-budgets>{s.plans.map((x, i) => <li key={i}><span>{etatPlan(x.etat)}</span> · <span>{phraseBudget(x)}</span></li>)}</ul>}
      {prives && <p className="gd-discret">{prives}</p>}
      {!ouvert && <div className="gd-actions"><button type="button" onClick={() => setOuvert(true)} data-gd-geste={a ? "couper" : "activer"}>
        <IconeTabler nom={a ? "archive" : "cloud-download"} /> {a ? "Couper cette source" : "Activer cette source"}</button></div>}
      {ouvert && a && <GesteConfirme titre="Confirmer la coupure" effets={effetCoupure(s)} danger onAbandon={() => setOuvert(false)}
        envoyer={(motif) => agir(() => apiAdministration.couperSource(s.id, motif), "Source coupée.")} />}
      {ouvert && !a && <FormulaireActivation fiches={p.fiches} onAbandon={() => setOuvert(false)}
        envoyer={(corps) => agir(() => apiAdministration.activerSource(s.id, corps), "Source activée.")} />}
    </li>
  );
}

export interface LectureSources { readonly sources: readonly SourceAdministreeRecue[]; readonly fiches: readonly FicheActivableRecue[] }

/** Contenu de l'écran, sans lecture réseau. */
export function VueSources(p: {
  readonly lu: LectureSources | null; readonly erreur: string | null; readonly avis: string | null;
  readonly onFermer: () => void; readonly onFait: (avis: string) => void; readonly onPerimee: () => void;
}) {
  const [recherche, setRecherche] = useState("");
  const { lu } = p;
  const retenues = lu ? filtrerSources(lu.sources, recherche) : [];
  return (
    <section className="gd-ecran-gabarits gd-administration" role="dialog" aria-modal="false" aria-labelledby="gd-sources-titre" data-gd-administration-sources>
      <div className="gd-gabarits-entete">
        <h2 id="gd-sources-titre"><IconeTabler nom="license" /> Sources d'acquisition</h2>
        <button type="button" onClick={p.onFermer} data-gd-fermer><IconeTabler nom="arrow-left" /> Retour à la carte</button>
      </div>
      <p className="gd-discret">Réservé au responsable de publication. Une source s'active sur une fiche approuvée ; ses budgets se règlent dans ses plans d'acquisition.</p>
      {p.avis && <p role="status">{p.avis}</p>}
      {p.erreur && <p role="alert" className="gd-alerte">Sources illisibles : <span>{p.erreur}</span></p>}
      {!lu && !p.erreur && <p className="gd-discret">Lecture des sources…</p>}
      {lu && lu.sources.length === 0 && <p className="gd-discret">Le registre des sources n'est pas chargé sur ce serveur.</p>}
      {lu && lu.sources.length > 0 && (
        <>
          <label className="gd-gabarit-formulaire">Chercher un producteur, un jeu ou un territoire
            <input type="search" value={recherche} onChange={(e) => setRecherche(e.target.value)} data-gd-recherche /></label>
          {SECTIONS_SOURCES.map((x) => {
            const sources = retenues.filter((s) => etatSource(s) === x.etat);
            return (
              <details key={x.etat} className="gd-carte-couche" data-gd-section={x.etat}>
                <summary className="gd-jeu-sommaire">
                  <span className="gd-jeu-chevron"><IconeTabler nom="chevron-right" /></span>
                  <span className="gd-jeu-texte"><span className="gd-jeu-titre">{x.titre}</span><span className="gd-discret">{resumeSources(sources.length)}</span></span>
                </summary>
                <ul className="gd-liste">{sources.map((s) => <LigneSource key={s.id} source={s} fiches={lu.fiches} onFait={p.onFait} onPerimee={p.onPerimee} />)}</ul>
              </details>
            );
          })}
        </>
      )}
    </section>
  );
}

export function AdministrationSources(p: { readonly onFermer: () => void }) {
  const [lu, setLu] = useState<LectureSources | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [avis, setAvis] = useState<string | null>(null);
  const charger = useCallback(async () => {
    try { setLu(await apiAdministration.sources()); setErreur(null); } catch (e) {
      // Échec d'une relecture : la dernière liste lue reste visible, avec la raison.
      setErreur(texteErreur(e));
    }
  }, []);
  useEffect(() => { void charger(); }, [charger]);
  return <VueSources lu={lu} erreur={erreur} avis={avis} onFermer={p.onFermer}
    onPerimee={() => { setAvis("Cette source a changé entre-temps : la liste est relue, vérifiez-la avant de recommencer."); void charger(); }}
    onFait={(texte) => { setAvis(texte); void charger(); }} />;
}
