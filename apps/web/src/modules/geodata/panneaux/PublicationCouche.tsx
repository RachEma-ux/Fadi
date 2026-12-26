/**
 * Publication d'une couche préparée, dans « Publication des versions ». Carte pliée ; à l'ouverture, le serveur dit ce qui
 * empêche la publication, et le bouton n'existe que si rien ne l'empêche. L'emprise couverte se déclare ici ou reste
 * « Non évalué ». Second temps commun aux gestes d'administration : l'effet, un rappel, le motif, la confirmation.
 */
import { useEffect, useId, useRef, useState } from "react";
import { motifEcrit } from "@parcours/geodata-model";
import { effetDuGeste, versionPerimee, type VersionAdministree } from "../administration-versions-ops";
import { api, ErreurGeoData, type ZoneRecue } from "../client";
import { nombreFr } from "../jeu-contexte-ops";
import { contourDe, libelleBlocage, lireEmpriseFichier, OCTETS_MAX_EMPRISE, toucheEtendue, traceContour, type Contour, type Etendue } from "../publication-couche-ops";
import { GesteConfirme, texteErreur } from "./ConfirmationGeste";
import { SommairePliable } from "./SommairePliable";

type Choix = "aucune" | "zone" | "fichier";
type Verdict = { etat: "lecture" } | { etat: "erreur"; message: string } | { etat: "lu"; blocages: { code: string; message: string }[]; etendue: Etendue | null };

const CHOIX: readonly (readonly [Choix, string])[] = [["aucune", "Ne pas déclarer"], ["zone", "Une de mes zones"], ["fichier", "Un fichier GeoJSON"]];

function Apercu({ contour }: { contour: Contour }) {
  const d = traceContour(contour, 320, 130);
  return d ? <svg className="gd-publication-apercu" viewBox="0 0 320 130" role="img" aria-label="Contour de l’emprise choisie"><path d={d} fillRule="evenodd" /></svg> : null;
}

export function PublicationCouche(p: {
  readonly version: VersionAdministree; readonly preparation: NonNullable<VersionAdministree["preparation"]>; readonly zones: readonly ZoneRecue[];
  readonly onFait: (avis: string) => void; readonly onPerimee: () => void; readonly onOuvrirZones: () => void;
}) {
  const { version: v, preparation } = p;
  const id = useId();
  const [verdict, setVerdict] = useState<Verdict | null>(null);
  const [choix, setChoix] = useState<Choix>("aucune");
  const [zoneId, setZoneId] = useState("");
  const [fichier, setFichier] = useState<{ nom: string; contour: Contour } | null>(null);
  const [base, setBase] = useState("");
  const [erreur, setErreur] = useState<string | null>(null);
  const [confirme, setConfirme] = useState(false);
  const bouton = useRef<HTMLButtonElement>(null);
  const zones = p.zones.filter((z) => z.nature === "zone" && contourDe(z.geometrie));
  const zone = zones.find((z) => z.id === zoneId);
  const contour = choix === "zone" ? contourDe(zone?.geometrie) : choix === "fichier" ? fichier?.contour ?? null : null;
  const pret = choix === "aucune" || (!!contour && motifEcrit(base, 3) !== null);

  const lireVerdict = () => {
    setVerdict({ etat: "lecture" });
    api.verdictPublication(v.id).then((r) => (r.etat === "preparation" ? setVerdict({ etat: "lu", blocages: r.blocages, etendue: r.etendue }) : p.onPerimee()))
      .catch((e) => setVerdict({ etat: "erreur", message: texteErreur(e) }));
  };
  /** La version n'est plus celle qui a été relue : la confirmation se ferme et les contrôles sont redemandés. */
  const relire = () => { setConfirme(false); setErreur(null); lireVerdict(); };
  // Même règle quand la liste, relue pour une autre raison, apporte une autre empreinte.
  const relue = useRef(preparation.empreinte);
  useEffect(() => {
    if (relue.current === preparation.empreinte) return;
    relue.current = preparation.empreinte;
    if (verdict) relire();
  }, [preparation.empreinte]);
  // Le motif prend le focus à l'ouverture de la confirmation ; il revient au bouton quand elle se referme.
  const etaitConfirme = useRef(false);
  useEffect(() => {
    if (!confirme && etaitConfirme.current) bouton.current?.focus();
    etaitConfirme.current = confirme;
  }, [confirme]);

  const lireFichier = async (f: File | undefined) => {
    setErreur(null); setFichier(null);
    if (!f) return;
    if (f.size > OCTETS_MAX_EMPRISE) return setErreur("Fichier trop lourd : 200 Ko au plus.");
    const r = lireEmpriseFichier(await f.text());
    if (r.ok) setFichier({ nom: f.name, contour: r.contour }); else setErreur(r.message);
  };
  const publier = async (motif: string) => {
    try {
      await api.publierVersion(v.id, preparation.empreinte, motif, contour ? { geometrie: contour, base: base.trim() } : null);
    } catch (e) {
      if (versionPerimee(e)) { relire(); return p.onPerimee(); }
      if (!(e instanceof ErreurGeoData)) throw e;
      if (e.code === "publication_bloquee") return relire();
      // Seul un refus qui porte sur le contour parle du contour ; tout autre refus garde la phrase du serveur.
      const champs = Array.isArray(e.corps["champs"]) ? e.corps["champs"].map(String) : [];
      if (!champs.some((c) => c.startsWith("empriseCouverte"))) throw e;
      setConfirme(false);
      return setErreur(champs.includes("empriseCouverte.geometrie") ? "Le contour n’est pas utilisable : il se croise ou ne se ferme pas. Corrigez-le, puis réessayez." : e.message);
    }
    p.onFait(contour ? "Version publiée, emprise couverte déclarée." : "Version publiée, sans emprise couverte.");
  };

  return (
    <li className="gd-carte-couche" data-gd-version={v.id}>
      <details onToggle={(e) => { if (e.currentTarget.open && !verdict) lireVerdict(); }}>
        <SommairePliable titre={<span translate="no">{v.titre}</span>} resume={<>
          <span translate="no">{v.libelle}</span>{" · "}<span>{(preparation.couches > 1 ? "{0} couches" : "{0} couche").replace("{0}", nombreFr(preparation.couches))}</span>{" · "}
          <span>{preparation.controlesReussis ? "contrôles réussis" : "contrôles non réussis"}</span></>} />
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
            {contour && verdict.etendue && !toucheEtendue(contour, verdict.etendue) && <p role="status" className="gd-alerte" data-gd-emprise-ecart>Ce contour ne touche aucun objet de la couche. Vérifiez-le : ses coordonnées sont peut-être inversées.</p>}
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
            {confirme && <GesteConfirme titre="Confirmer la publication" danger={false} effets={effetDuGeste(v, "publier")} envoyer={publier} onAbandon={() => setConfirme(false)}>
              <dl data-gd-publication-rappel>
                <dt>Version</dt><dd translate="no">{v.titre}, {v.libelle}</dd>
                <dt>Emprise couverte</dt><dd>{choix === "zone" ? <span translate="no">{zone?.nom}</span> : choix === "fichier" ? <span translate="no">{fichier?.nom}</span> : "Non déclarée"}</dd>
                {choix !== "aucune" && <><dt>Ce qui la fonde, lisible par tous</dt><dd translate="no" className="gd-publication-base">{base.trim()}</dd></>}
              </dl>
            </GesteConfirme>}
          </>}
          <details><SommairePliable titre="Références techniques" resume="Identifiant et empreinte de la version" />
            <dl className="gd-publication-references"><dt>Identifiant</dt><dd translate="no">{v.id}</dd><dt>Empreinte</dt><dd translate="no">{preparation.empreinte}</dd>
              {verdict?.etat === "lu" && verdict.blocages.filter((b) => b.code === "archives").map((b) => <div key={b.code}><dt>Archive</dt><dd translate="no">{b.message}</dd></div>)}</dl>
          </details>
        </div>
      </details>
    </li>
  );
}
