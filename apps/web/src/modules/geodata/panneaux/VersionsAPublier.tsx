/**
 * Écran « Versions à publier » du responsable de publication, ouvert depuis ☰ › Administration GeoData. Versions
 * préparées pliées ; à l'ouverture, le serveur dit ce qui empêche la publication, et le bouton n'existe que si rien ne
 * l'empêche. L'emprise couverte se déclare ici ou reste « Non évalué ». Publier ne se défait pas : une confirmation
 * courte répète la version et l'emprise. Aucune donnée ici : tout vient de l'API, qui refait chaque contrôle.
 */
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { api, ErreurGeoData, type VersionPreparee, type ZoneRecue } from "../client";
import { nombreFr } from "../jeu-contexte-ops";
import { contourDe, libelleBlocage, lireEmpriseFichier, OCTETS_MAX_EMPRISE, traceContour, type Contour } from "../versions-a-publier-ops";
import { IconeTabler } from "./IconeTabler";
import { SommairePliable } from "./SommairePliable";

const texteErreur = (e: unknown) => (e instanceof Error ? e.message : "Action impossible.");
type Choix = "aucune" | "zone" | "fichier";
type Verdict = { etat: "lecture" } | { etat: "erreur"; message: string } | { etat: "lu"; blocages: { code: string; message: string }[] };

const CHOIX: readonly (readonly [Choix, string])[] = [["aucune", "Ne pas déclarer"], ["zone", "Une de mes zones"], ["fichier", "Un fichier GeoJSON"]];

function Apercu({ contour }: { contour: Contour }) {
  const d = traceContour(contour, 320, 130);
  return d ? <svg className="gd-publication-apercu" viewBox="0 0 320 130" role="img" aria-label="Contour de l’emprise choisie"><path d={d} fillRule="evenodd" /></svg> : null;
}

function Version(p: { v: VersionPreparee; zones: readonly ZoneRecue[]; onPubliee: (declaree: boolean) => void; onDepassee: () => void; onOuvrirZones: () => void }) {
  const { v } = p;
  const id = useId();
  const [verdict, setVerdict] = useState<Verdict | null>(null);
  const [choix, setChoix] = useState<Choix>("aucune");
  const [zoneId, setZoneId] = useState("");
  const [fichier, setFichier] = useState<{ nom: string; contour: Contour } | null>(null);
  const [base, setBase] = useState("");
  const [erreur, setErreur] = useState<string | null>(null);
  const [confirme, setConfirme] = useState(false);
  const [envoi, setEnvoi] = useState(false);
  const confirmation = useRef<HTMLDivElement>(null);
  const bouton = useRef<HTMLButtonElement>(null);
  const zones = p.zones.filter((z) => z.nature === "zone" && contourDe(z.geometrie));
  const zone = zones.find((z) => z.id === zoneId);
  const contour = choix === "zone" ? contourDe(zone?.geometrie) : choix === "fichier" ? fichier?.contour ?? null : null;
  const pret = choix === "aucune" || (!!contour && base.trim().length >= 3);

  const lireVerdict = useCallback(() => {
    setVerdict({ etat: "lecture" });
    api.verdictPublication(v.id).then((r) => (r.etat === "preparation" ? setVerdict({ etat: "lu", blocages: r.blocages }) : p.onDepassee()))
      .catch((e) => setVerdict({ etat: "erreur", message: texteErreur(e) }));
  }, [v.id]); // eslint-disable-line react-hooks/exhaustive-deps
  // Le focus suit la confirmation, puis revient au bouton quand elle se referme.
  const etaitConfirme = useRef(false);
  useEffect(() => {
    if (confirme) confirmation.current?.focus(); else if (etaitConfirme.current) bouton.current?.focus();
    etaitConfirme.current = confirme;
  }, [confirme]);

  const lireFichier = async (f: File | undefined) => {
    setErreur(null); setFichier(null);
    if (!f) return;
    if (f.size > OCTETS_MAX_EMPRISE) return setErreur("Fichier trop lourd : 200 Ko au plus.");
    const r = lireEmpriseFichier(await f.text());
    if (r.ok) setFichier({ nom: f.name, contour: r.contour }); else setErreur(r.message);
  };
  const revenir = () => setConfirme(false);
  const publier = async () => {
    setEnvoi(true); setErreur(null);
    try {
      await api.publierVersion(v.id, v.empreinte, contour ? { geometrie: contour, base: base.trim() } : null);
      p.onPubliee(!!contour);
    } catch (e) {
      setConfirme(false);
      if (e instanceof ErreurGeoData && (e.code === "deja_publiee" || e.code === "version_modifiee")) return p.onDepassee();
      if (e instanceof ErreurGeoData && e.code === "publication_bloquee") return lireVerdict();
      setErreur(e instanceof ErreurGeoData && e.statut === 400 && contour
        ? "Le contour n’est pas utilisable : il se croise ou ne se ferme pas. Corrigez-le, puis réessayez." : texteErreur(e));
    } finally { setEnvoi(false); }
  };

  return (
    <li className="gd-carte-couche" data-gd-version={v.id}>
      <details onToggle={(e) => { if (e.currentTarget.open && !verdict) lireVerdict(); }}>
        <SommairePliable titre={<span translate="no">{v.source.titre}</span>} resume={<>
          <span translate="no">{v.libelle}</span>{" · "}<span>{(v.couches > 1 ? "{0} couches" : "{0} couche").replace("{0}", nombreFr(v.couches))}</span>{" · "}
          <span>{v.controles?.ok === true ? "contrôles réussis" : "contrôles non réussis"}</span></>} />
        <div className="gd-publication">
          {verdict?.etat === "lecture" && <p role="status">Lecture des contrôles…</p>}
          {verdict?.etat === "erreur" && <div role="alert" className="gd-alerte"><p>{verdict.message}</p><button type="button" onClick={lireVerdict}>Réessayer</button></div>}
          {verdict?.etat === "lu" && verdict.blocages.length > 0 && <div data-gd-publication-blocages>
            <p><strong>Cette version ne peut pas être publiée.</strong></p>
            <ul>{verdict.blocages.map((b) => <li key={b.code}>{libelleBlocage(b.code)}</li>)}</ul>
            <p className="gd-discret">Une nouvelle préparation de la source est nécessaire, une fois ces points réglés.</p>
          </div>}
          {verdict?.etat === "lu" && !verdict.blocages.length && <>
            <fieldset className="gd-publication-choix" disabled={confirme}>
              <legend>Emprise couverte</legend>
              <p className="gd-discret">La zone où la source renseigne vraiment. Elle ne se déduit pas des objets.</p>
              {CHOIX.map(([c, libelle]) => <label key={c}><input type="radio" name={id} checked={choix === c} onChange={() => { setChoix(c); setErreur(null); }} data-gd-emprise={c} /><span>{libelle}</span></label>)}
            </fieldset>
            {choix === "aucune" && <p>La couverture restera « Non évalué » pour cette version. Les ratios de Comparer ne se calculeront pas dessus.</p>}
            {choix === "zone" && (zones.length
              ? <label className="gd-publication-champ">Zone<select value={zoneId} disabled={confirme} onChange={(e) => setZoneId(e.target.value)} data-gd-emprise-zone>
                <option value="">Choisir une de mes zones</option>
                {zones.map((z) => <option key={z.id} value={z.id} translate="no">{z.nom}</option>)}
              </select></label>
              : <p>Aucune zone dans votre espace. Dessinez-en une, ou importez un fichier.</p>)}
            {choix === "fichier" && <label className="gd-publication-champ">Fichier GeoJSON, un seul contour
              <input type="file" accept=".geojson,.json,application/geo+json" disabled={confirme} onChange={(e) => void lireFichier(e.target.files?.[0])} data-gd-emprise-fichier /></label>}
            {contour && <Apercu contour={contour} />}
            {choix !== "aucune" && <>
              {contour && <p className="gd-alerte" data-gd-emprise-avis>Ce contour servira aux calculs de tous ceux qui voient la couche. Il ne leur est pas affiché, mais leurs résultats peuvent le laisser deviner. N’utilisez pas une zone qui doit rester privée.</p>}
              <label className="gd-publication-champ">Ce qui fonde cette emprise
                <textarea value={base} rows={3} maxLength={500} disabled={confirme} onChange={(e) => setBase(e.target.value)} aria-describedby={`${id}-base`} data-gd-emprise-base /></label>
              <p id={`${id}-base`} className="gd-discret">Cette phrase est lisible par tous ceux qui voient la couche.</p>
            </>}
            {erreur && <div role="alert" className="gd-alerte"><p>La version n’a pas été publiée.</p><p>{erreur}</p>
              {choix === "zone" && zone && <button type="button" onClick={p.onOuvrirZones}>Ouvrir mes zones</button>}</div>}
            {!confirme && <button ref={bouton} type="button" className="gd-principal" disabled={!pret} onClick={() => { setErreur(null); setConfirme(true); }} data-gd-publier>
              {choix === "aucune" ? "Publier sans emprise" : "Publier la version"}</button>}
            {confirme && <div ref={confirmation} tabIndex={-1} role="group" aria-labelledby={`${id}-confirmer`} className="gd-publication-confirmer" data-gd-publication-confirmation
              onKeyDown={(e) => { if (e.key === "Escape" && !envoi) { e.stopPropagation(); revenir(); } }}>
              <p id={`${id}-confirmer`}><strong>Publier cette version ? Ce geste ne se défait pas.</strong></p>
              <dl>
                <dt>Version</dt><dd translate="no">{v.source.titre}, {v.libelle}</dd>
                <dt>Emprise couverte</dt><dd>{choix === "zone" ? <span translate="no">{zone?.nom}</span> : choix === "fichier" ? <span translate="no">{fichier?.nom}</span> : "Non déclarée"}</dd>
                {choix !== "aucune" && <><dt>Ce qui la fonde, lisible par tous</dt><dd translate="no" className="gd-publication-base">{base.trim()}</dd></>}
              </dl>
              <p className="gd-discret">Ensuite, ni la version ni son emprise ne se corrigent : il faudra une nouvelle version.</p>
              <div className="gd-publication-actions">
                <button type="button" className="gd-principal" disabled={envoi} onClick={() => void publier()} data-gd-publier-confirmer>Publier définitivement</button>
                <button type="button" disabled={envoi} onClick={revenir}>Revenir sans publier</button>
              </div>
            </div>}
          </>}
          <details><SommairePliable titre="Références techniques" resume="Identifiant et empreinte de la version" />
            <dl className="gd-publication-references"><dt>Identifiant</dt><dd translate="no">{v.id}</dd><dt>Empreinte</dt><dd translate="no">{v.empreinte}</dd>
              {verdict?.etat === "lu" && verdict.blocages.filter((b) => b.code === "archives").map((b) => <div key={b.code}><dt>Archive</dt><dd translate="no">{b.message}</dd></div>)}</dl>
          </details>
        </div>
      </details>
    </li>
  );
}

export function VersionsAPublier(p: { zones: readonly ZoneRecue[]; onPubliee: () => void; onOuvrirZones: () => void; onFermer: () => void }) {
  const [versions, setVersions] = useState<readonly VersionPreparee[] | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [avis, setAvis] = useState<{ version: string; texte: string } | null>(null);
  const titre = useRef<HTMLHeadingElement>(null);
  const charger = useCallback(() => {
    setErreur(null);
    api.versionsAPublier().then((r) => setVersions(r.versions)).catch((e) => setErreur(texteErreur(e)));
  }, []);
  useEffect(() => { titre.current?.focus(); charger(); }, [charger]);
  const finir = (v: VersionPreparee, texte: string) => { setAvis({ version: `${v.source.titre}, ${v.libelle}`, texte }); titre.current?.focus(); charger(); };

  return (
    <section className="gd-ecran-gabarits" role="dialog" aria-modal="false" aria-labelledby="gd-versions-titre" data-gd-versions-a-publier>
      <div className="gd-gabarits-entete">
        <h2 id="gd-versions-titre" ref={titre} tabIndex={-1}>Versions à publier</h2>
        <button type="button" onClick={p.onFermer} data-gd-versions-fermer><IconeTabler nom="arrow-left" /> Retour à la carte</button>
      </div>
      <p className="gd-discret">Visible du responsable de publication seulement.</p>
      {avis && <p role="status" className="gd-publication-avis"><strong translate="no">{avis.version}</strong><br /><span>{avis.texte}</span></p>}
      {erreur && <div role="alert" className="gd-alerte"><p>{erreur}</p><button type="button" onClick={charger}>Réessayer</button></div>}
      {!versions && !erreur && <p role="status">Lecture des versions…</p>}
      {versions?.length === 0 && <p>Aucune version en préparation.</p>}
      {!!versions?.length && <ul className="gd-liste">{versions.map((v) => <Version key={v.id} v={v} zones={p.zones} onOuvrirZones={p.onOuvrirZones}
        onPubliee={(declaree) => { finir(v, declaree ? "Version publiée, emprise couverte déclarée." : "Version publiée, sans emprise couverte."); p.onPubliee(); }}
        onDepassee={() => finir(v, "Cette version a changé ou n’attend plus de publication. La liste est relue.")} />)}</ul>}
    </section>
  );
}
