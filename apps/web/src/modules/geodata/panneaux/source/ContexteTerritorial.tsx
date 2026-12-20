import { useEffect, useId, useMemo, useRef, useState } from "react";
import { contoursPerimetres, ECHELLES_PERIMETRE, empriseSite, type EchellePerimetre } from "@parcours/geodata-model";
import { api, type BlocRecu, type FicheRecue, type Fond, type SitePriveRecu, type ZoneRecue } from "../../client";
import { geometrieDeZone } from "../../site-prive-ops";
import { LIBELLE_SITE_PRIVE } from "../SitePrive";
import { blocsConsultables, empriseValide, quartierConfirme, quartierDe, type EmpriseContexte } from "./contexte-territorial";
import { contexte as m } from "./messages";
import "./contexte-territorial.css";

interface Props {
  unite: { nom: string; code: string; coucheId: string | null; versionId: string | null; emprise: EmpriseContexte | null } | null;
  fiche: FicheRecue | null;
  empriseFiche: EmpriseContexte | null;
  zone: ZoneRecue | null;
  site: SitePriveRecu | null;
  fond: Fond["type"] | null;
  neutreDisponible: boolean;
  neutreApplique: boolean;
  onFondNeutre(): void;
  onNavigation(): void;
  onSiteVisible?(site: SitePriveRecu | null): void;
  onCadrer(emprise: EmpriseContexte): void;
}

type Choix = "unite" | "zone" | "quartier" | "parcelle" | "prive" | EchellePerimetre | BlocRecu;
type Lecture = "chargement" | "erreur" | "absent" | BlocRecu[];
const NIVEAUX = "M4 6h16M7 12h13M10 18h10"; // BarreTerritoriale
const cleBloc = (b: BlocRecu) => JSON.stringify([b.identite.sourceId, b.identite.code, b.objet.versionId]);

/** Une nouvelle référence ou révision invalide les choix, le dialogue et les lectures en vol.
 * La caméra et la taille de la carte ne font jamais partie de cette clé. */
export function ContexteTerritorial(p: Props) {
  const { unite: u, fiche: f, zone: z, site: s } = p;
  const cle = JSON.stringify([quartierDe(f), u?.coucheId, u?.code, u?.versionId, f?.couche.id, f?.code, f?.couche.version.id,
    z?.id, z?.revision, s?.id, s?.revision]);
  return <ChoixTerritorial key={cle} {...p} />;
}

function ChoixTerritorial(p: Props) {
  const { unite, fiche, zone, site, fond, neutreApplique } = p;
  const [ouvert, ouvrir] = useState(true);
  const [choix, choisir] = useState<Choix>("unite");
  const [attente, demander] = useState(false);
  const [essai, reessayer] = useState(0);
  const [lecture, lire] = useState<Lecture>("absent");
  const dialogue = useRef<HTMLDialogElement>(null);
  const boutonSite = useRef<HTMLButtonElement>(null);
  const id = useId();
  const [candidat] = useState(() => quartierDe(fiche));
  const quartier = Array.isArray(lecture) && candidat;
  useEffect(() => {
    if (!candidat) return;
    let courant = true;
    lire("chargement");
    api.blocs(candidat).then(r => {
      if (courant) lire(quartierConfirme(candidat, r) ? blocsConsultables(candidat, r) : "absent");
    })
      .catch(() => { if (courant) lire("erreur"); });
    return () => { courant = false; };
  }, [candidat, essai]);

  const zoneLibre = zone?.nature === "zone" ? geometrieDeZone(zone.geometrie) : null;
  const empriseZone = zoneLibre && empriseValide(empriseSite(zoneLibre));
  const parcelle = fiche?.niveau === "parcelle" && fiche.couche.version.etat === "publiee" &&
    fiche.couche.version.privee === false && fiche.couche.id.trim() && fiche.couche.version.droits.consultation === "autorise" &&
    fiche.couche.version.qualification?.etat === "qualifiee" && fiche.code.trim() && fiche.couche.version.id.trim();
  const objet = (choix === "quartier" && quartier || choix === "parcelle" && parcelle) ? fiche : null;
  const blocs = Array.isArray(lecture) ? lecture : [];
  const bloc = typeof choix === "object" && blocs.includes(choix) ? choix : null;
  const emprisePrivee = useMemo(() => site && empriseValide(empriseSite(site.geometrie)), [site]);
  const perimetres = useMemo(() => site && neutreApplique ? contoursPerimetres(site) : [], [site, neutreApplique]);
  const perimetre = perimetres.find(c => c.echelle === choix);
  const prive = neutreApplique && site && (choix === "prive" || perimetre);
  const visible = prive ? site : null;
  useEffect(() => {
    p.onSiteVisible?.(visible);
    return () => p.onSiteVisible?.(null);
  }, [visible, p.onSiteVisible]);
  const afficherZone = choix === "zone" && empriseZone && zone;
  const mode = prive ? perimetre ? "perimetre" : "prive" : afficherZone ? "zone" : bloc ? "bloc"
    : objet ? objet.niveau : unite ? "unite" : "vide";
  const nom = prive ? LIBELLE_SITE_PRIVE : afficherZone ? zone.nom : bloc?.nom ?? (objet ? objet.nom ?? objet.code : unite?.nom);
  const nature = prive ? perimetre ? m.perimetres[perimetre.echelle] : m.site : afficherZone ? m.zone : bloc?.type ??
    (objet ? choix === "quartier" ? m.quartier : m.parcelle : unite ? m.unite : null);
  const statut = prive ? m.prive : afficherZone ? m.actif : bloc || objet ? m.publie : null;
  const revision = prive ? site.revision : afficherZone ? zone.revision : bloc?.objet.versionId ?? objet?.couche.version.id ?? unite?.versionId;
  function cadrer(c: Choix, e: EmpriseContexte | null) {
    demander(false);
    choisir(c);
    if (e) p.onCadrer(e);
  }
  // Le parent atteste le retrait effectif de la source raster. Un choix de fond seul ne suffit pas.
  useEffect(() => {
    if (!attente) return;
    if (!site || !emprisePrivee || fond !== "neutre") { demander(false); return; }
    if (neutreApplique) cadrer("prive", emprisePrivee);
  }, [attente, neutreApplique, site, emprisePrivee, fond]);
  useEffect(() => {
    if (!neutreApplique && (choix === "prive" || ECHELLES_PERIMETRE.some(e => e === choix))) choisir("unite");
  }, [neutreApplique, choix]);
  function fermer() {
    dialogue.current?.close();
    boutonSite.current?.focus();
  }

  return <section className="gd-contexte" data-gd-contexte={mode} aria-labelledby={id}>
    <div className="gd-contexte-titre">
      <h3 id={id}>{m.titre}</h3>
      <button type="button" aria-expanded={ouvert} aria-controls={id + "-detail"} onClick={() => ouvrir(!ouvert)}>
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d={NIVEAUX} /></svg>
        <span>{m.basculer}</span>
      </button>
    </div>
    <dl data-gd-contexte-etat aria-live="polite">
      <div><dt>{m.emprise}</dt><dd translate={nom && !prive ? "no" : undefined}>{nom || m.inconnu}</dd></div>
      {ouvert && <>
        <div><dt>{m.nature}</dt><dd translate={bloc ? "no" : undefined}>{nature || m.inconnu}</dd></div>
        <div><dt>{m.statut}</dt><dd>{statut ?? m.inconnu}</dd></div>
        <div><dt>{m.revision}</dt><dd translate={revision != null ? "no" : undefined}>{revision ?? m.inconnu}</dd></div>
      </>}
    </dl>
    <div id={id + "-detail"} hidden={!ouvert}>
      <div className="gd-contexte-actions">
        <button type="button" data-gd-contexte-unite onClick={() => {
          cadrer("unite", unite?.emprise ?? null);
          if (!unite?.emprise) p.onNavigation();
        }}>{m.unite}</button>
        <button type="button" ref={boutonSite} data-gd-contexte-site disabled={!emprisePrivee || !fond || !p.neutreDisponible || attente}
          aria-haspopup={fond === "raster" ? "dialog" : undefined}
          onClick={() => fond === "raster" ? dialogue.current?.showModal() : demander(true)}>{m.cadrer}</button>
        {quartier && p.empriseFiche && <button type="button" onClick={() => cadrer("quartier", p.empriseFiche)}>{m.quartier}</button>}
        {blocs.length === 0 && <button type="button" data-gd-contexte-bloc disabled>{m.bloc}</button>}
        {blocs.map(b => <button type="button" key={cleBloc(b)} data-gd-contexte-bloc aria-pressed={bloc === b}
          onClick={() => cadrer(b, [...b.emprise])}><span>{m.bloc}</span>{" "}<span translate="no">{b.nom} ({b.objet.versionId})</span></button>)}
        {parcelle && p.empriseFiche && <button type="button" onClick={() => cadrer("parcelle", p.empriseFiche)}>{m.parcelle}</button>}
        {empriseZone && <button type="button" onClick={() => cadrer("zone", empriseZone)}>{m.zone}</button>}
        {prive && perimetres.map(c => <button type="button" key={c.echelle} aria-pressed={choix === c.echelle}
          onClick={() => cadrer(c.echelle, empriseValide(empriseSite({ repere: "geographic", type: "Polygon", coordinates: [c.anneau] })))}>
          <span>{m.perimetres[c.echelle]}</span>{" "}<span translate="no">{c.rayonM} {m.metre}</span>
        </button>)}
      </div>
      {lecture === "erreur" ? <p role="alert"><span>{m.erreur}</span>{" "}<button type="button" onClick={() => reessayer(n => n + 1)}>{m.reessayer}</button></p>
        : lecture === "chargement" ? <p role="status">{m.chargement}</p> : !blocs.length && <p data-gd-contexte-vide>{m.vide}</p>}
      {bloc && <p translate="no">{bloc.provenance}{bloc.precision && " (" + bloc.precision + ")"}</p>}
    </div>
    <dialog ref={dialogue} aria-labelledby={id + "-titre"} aria-describedby={id + "-avis"}
      onCancel={e => { e.preventDefault(); fermer(); }}>
      <h3 id={id + "-titre"}>{m.proposition}</h3>
      <p id={id + "-avis"}>{m.avertissement}</p>
      <div className="gd-contexte-actions">
        <button type="button" data-gd-contexte-annuler onClick={fermer}>
          {typeof document !== "undefined" && document.documentElement.lang === "en" ? m.annulerCadrage : m.annuler}
        </button>
        <button type="button" data-gd-contexte-accepter disabled={!site || !p.neutreDisponible || fond !== "raster"}
          onClick={() => { fermer(); demander(true); p.onFondNeutre(); }}>{m.accepter}</button>
      </div>
    </dialog>
  </section>;
}
