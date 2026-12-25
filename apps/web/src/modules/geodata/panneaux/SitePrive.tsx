/**
 * Volet « Site de projet » de GeoData (lot SU-3, programme Source universelle) : localiser le site étudié, puis déclarer
 * ses périmètres d'analyse. Deux entrées convergent vers le même site privé :
 *  (a) un fichier KML / KMZ lu **dans ce navigateur** (`lireFichierKmlSite`) : polygones listés, choix explicite de ceux
 *      qui forment le site, lignes et points écartés avec compte rendu ; le fichier n'est jamais envoyé ;
 *  (b) la carte : dessin d'un contour, reprise d'une zone d'étude, reprise d'un emplacement enregistré.
 * Seule la géométrie retenue va à l'API (`/geodata/api/sites`), dans l'espace privé. Périmètres local, urbain, territorial,
 * régional : rayons déclarés en mètres, vides = « non défini » (aucune distance par défaut). Un site activé ouvre la garde
 * de confidentialité du serveur ; l'avertissement dit ce qui est garanti et ce qui ne l'est pas.
 */
import {
  avertissementsPerimetres, centreSite, ECHELLES_PERIMETRE, empriseSite, ErreurKmlSite, geometrieDepuisKml, lireFichierKmlSite, PERIMETRES_NON_DEFINIS,
  type EchellePerimetre, type GeometrieSite, type LectureKmlSite, type OrigineSite, type PerimetreAnalyse,
} from "@parcours/geodata-model";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api, ErreurGeoData, type EmplacementRecu, type PlaceSiteRecue, type SitePriveRecu } from "../client";
import { IconeTabler } from "./IconeTabler";
import { MESSAGES_PLACE_SITE as M } from "../messages";
import { derniereLecture, relirePuisCadrer } from "../etat/derniere-lecture";
import {
  avertissementsConfidentialite, compteRenduKml, empriseACadrer, geometrieDEmplacement, geometrieDeTrace, geometrieDeZone, LIBELLES_ECHELLES, perimetresDeSaisie, phrasePlaceSite, saisiesDe,
} from "../site-prive-ops";

/** Libellé du bouton et du volet, tel que décidé par le maître d'ouvrage (seule occurrence du mot dans le module). */
export const LIBELLE_SITE_PRIVE = "Site de projet";
/** Raccourci du bouton (Alt + lettre libre de la carte), contrôlé par test avec ceux des barres. */
export const RACCOURCI_SITE_PRIVE = "Alt+B";
/** Icône propre : contour de parcelle fermé, borné, et un cercle de périmètre. */
export const ICONE_SITE_PRIVE = "M7 9l5-3 5 3-1 6H8L7 9ZM7 9h.01M12 6h.01M17 9h.01M16 15h.01M8 15h.01M3.5 12a8.5 8.5 0 1 0 17 0 8.5 8.5 0 0 0-17 0";

/** Ce que la carte montre du site (contour et périmètres définis). */
export interface AffichageSitePrive {
  /** `null` : aucun contour retenu, seule la partie visée est montrée. */
  readonly geometrie: GeometrieSite | null; readonly perimetres: readonly PerimetreAnalyse[];
  /** Partie du fichier visée dans la liste (focus ou pointeur) : trait appuyé, rien d'enregistré. */
  readonly visee?: GeometrieSite;
}

interface Edition {
  readonly id: string | null;
  readonly revision: number;
  readonly nom: string;
  readonly origine: OrigineSite | null;
  readonly geometrie: GeometrieSite | null;
  readonly saisies: Record<EchellePerimetre, string>;
}
const NOUVELLE: Edition = { id: null, revision: 0, nom: "", origine: null, geometrie: null, saisies: saisiesDe(PERIMETRES_NON_DEFINIS) };
const message = (e: unknown) => (e instanceof ErreurGeoData || e instanceof ErreurKmlSite ? e.message : "Opération impossible.");
const LIBELLES_ORIGINES: Record<OrigineSite, string> = { kml: "Fichier KML / KMZ", dessin: "Dessin sur la carte", selection: "Zone d'étude reprise", emplacement: "Emplacement repris" };

export function PanneauSitePrive(p: {
  /** Zones d'étude de l'espace (reprise d'une zone). */
  zones: readonly { id: string; nature: string; nom: string; revision: number; geometrie: { type: string; coordinates: unknown } }[];
  /** Tracé terminé sur la carte pour le site (null tant qu'aucun). */
  trace: readonly [number, number][] | null;
  dessinEnCours: boolean;
  onDessiner(): void;
  onAnnulerDessin(): void;
  /** Le fond de carte affiché est demandé à un fournisseur externe par le navigateur. */
  fondExterne: boolean;
  onFondNeutre(): void;
  onCentrer(emprise: readonly [number, number, number, number]): void;
  /** Site montré sur la carte (édition en cours, sinon site actif), ou rien. */
  onAffichage(a: AffichageSitePrive | null): void;
  /** État de la garde (un site actif) après chaque lecture ou changement. */
  onGarde(actif: boolean): void;
  onAnnonce(m: string): void;
}) {
  const [liste, setListe] = useState<SitePriveRecu[] | null>(null);
  const [erreurListe, setErreurListe] = useState<string | null>(null);
  /** A05 : place des sites par rapport aux zones ; `null` : pas encore lue, `"echec"` : non évaluée. */
  const [places, setPlaces] = useState<Record<string, PlaceSiteRecue> | "echec" | null>(null);
  const [edition, setEdition] = useState<Edition>(NOUVELLE);
  const [lecture, setLecture] = useState<{ nom: string; l: LectureKmlSite; choisis: ReadonlySet<number> } | null>(null);
  const [vise, setVise] = useState<number | null>(null);
  const [emplacements, setEmplacements] = useState<EmplacementRecu[] | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, setEnCours] = useState(false);
  const fichier = useRef<HTMLInputElement>(null);
  const { onGarde, onAffichage } = p;

  // Deux gestes rapprochés (désactiver puis retirer) lancent deux lectures : seule la dernière demandée s'affiche, sinon
  // une réponse partie avant le retrait et arrivée après ferait réapparaître le site.
  const relire = useMemo(() => derniereLecture(() => api.sites(), (r) => { setListe(r.sites); onGarde(r.garde.actif); }, (e) => setErreurListe(message(e))), [onGarde]);
  const charger = useCallback(() => { setErreurListe(null); return relire(); }, [relire]);
  useEffect(() => { void charger(); }, [charger]);
  const situer = useMemo(() => derniereLecture(() => api.sitesZones(), (r) => setPlaces(r.places), () => setPlaces("echec")), []);
  // Relue quand un site ou une zone change ; un site sans réponse à lui n'affiche rien plutôt qu'une place périmée.
  const cleSites = liste?.map((s) => `${s.id}:${s.revision}`).sort().join() ?? "", cleZones = p.zones.map((z) => `${z.id}:${z.revision}`).join();
  useEffect(() => { setPlaces(null); if (cleSites) void situer(); }, [cleSites, cleZones, situer]);

  // Tracé terminé pour le site : il devient la géométrie en cours d'édition.
  useEffect(() => {
    if (!p.trace) return;
    const g = geometrieDeTrace(p.trace);
    if (g) { setEdition((e) => ({ ...e, origine: "dessin", geometrie: g })); setLecture(null); }
  }, [p.trace]);

  const actif = liste?.find((s) => s.actif) ?? null;
  const perimetresLus = perimetresDeSaisie(edition.saisies);
  // Carte : l'édition en cours si elle a une géométrie, sinon le site actif.
  useEffect(() => {
    const visee = lecture && vise !== null ? geometrieDepuisKml(lecture.l, [vise]) ?? undefined : undefined;
    if (edition.geometrie || visee) onAffichage({ geometrie: edition.geometrie, perimetres: perimetresLus.ok ? perimetresLus.perimetres : PERIMETRES_NON_DEFINIS, visee });
    else onAffichage(actif ? { geometrie: actif.geometrie, perimetres: actif.perimetres } : null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [edition.geometrie, JSON.stringify(edition.saisies), actif?.id, actif?.revision, onAffichage, lecture?.l, vise]);

  const lireFichier = async (f: File) => {
    setErreur(null);
    setVise(null);
    try {
      const l = await lireFichierKmlSite(new Uint8Array(await f.arrayBuffer()));
      const geometrie = l.polygones.length === 1 ? geometrieDepuisKml(l, [0]) : null;
      setLecture({ nom: f.name, l, choisis: new Set(l.polygones.length === 1 ? [0] : []) });
      setEdition((e) => ({ ...e, nom: e.nom || l.nom, origine: "kml", geometrie }));
      // La carte se cadre sur le contour lu (comme à l'ouverture d'un site) : sinon une parcelle reste hors de vue.
      // Plusieurs contours : tous sont dans la vue, chacun se repère ensuite depuis la liste.
      const emprise = empriseACadrer(geometrie ?? geometrieDepuisKml(l, l.polygones.map((_, i) => i)));
      if (emprise) p.onCentrer(emprise);
      if (!l.polygones.length) setErreur("Aucun polygone dans ce fichier : rien ne peut former le site.");
    } catch (e) { setLecture(null); setErreur(message(e)); }
  };
  const choisirPolygone = (i: number, oui: boolean) => {
    if (!lecture) return;
    const choisis = new Set(lecture.choisis);
    if (oui) choisis.add(i); else choisis.delete(i);
    setLecture({ ...lecture, choisis });
    const geometrie = geometrieDepuisKml(lecture.l, [...choisis]);
    setEdition((e) => ({ ...e, origine: "kml", geometrie }));
    const emprise = empriseACadrer(geometrie);
    if (emprise) p.onCentrer(emprise);
  };
  const reprendreZone = (id: string) => {
    const z = p.zones.find((x) => x.id === id);
    const g = z ? geometrieDeZone(z.geometrie) : null;
    if (!z || !g) return;
    setLecture(null);
    setEdition((e) => ({ ...e, nom: e.nom || z.nom, origine: "selection", geometrie: g }));
  };
  const chargerEmplacements = async () => { try { setEmplacements((await api.emplacements()).emplacements); } catch (e) { setErreur(message(e)); } };
  const reprendreEmplacement = (id: string) => {
    const x = emplacements?.find((e) => e.id === id);
    if (!x) return;
    setLecture(null);
    setEdition((e) => ({ ...e, nom: e.nom || x.lieu, origine: "emplacement", geometrie: geometrieDEmplacement(x) }));
  };

  const enregistrer = async () => {
    setErreur(null);
    if (!edition.nom.trim()) return setErreur("Nom : de 1 à 120 caractères.");
    if (!edition.geometrie || !edition.origine) return setErreur("Choisissez d'abord la géométrie du site (fichier, dessin, zone ou emplacement).");
    if (!perimetresLus.ok) return setErreur(`Rayon ${LIBELLES_ECHELLES[perimetresLus.echelle]} : un nombre de mètres supérieur à zéro, ou vide (non défini).`);
    setEnCours(true);
    try {
      const corps = { nom: edition.nom, origine: edition.origine, geometrie: edition.geometrie, perimetres: perimetresLus.perimetres };
      const s = edition.id ? await api.modifierSite(edition.id, edition.revision, corps) : await api.creerSite(corps);
      setEdition({ id: s.id, revision: s.revision, nom: s.nom, origine: s.origine, geometrie: s.geometrie, saisies: saisiesDe(s.perimetres) });
      setLecture(null);
      p.onAnnonce(`Site « ${s.nom} » enregistré.`);
      await charger();
    } catch (e) { setErreur(message(e)); } finally { setEnCours(false); }
  };
  const basculerActif = async (s: SitePriveRecu) => {
    setErreur(null);
    try {
      if (s.actif) { await api.desactiverSites(); p.onAnnonce(`Site « ${s.nom} » désactivé.`); }
      else { await api.activerSite(s.id); p.onAnnonce(`Site « ${s.nom} » actif.`); }
      // Site activé : la carte se cadre sur son contour, une fois la liste relue affichée.
      if (s.actif) await charger();
      else await relirePuisCadrer(charger, () => p.onCentrer(empriseSite(s.geometrie)));
    } catch (e) { setErreur(message(e)); }
  };
  const retirer = async (s: SitePriveRecu) => {
    if (!window.confirm(`Retirer le site « ${s.nom} » ? Sa géométrie et ses périmètres sont effacés.`)) return;
    try {
      await api.supprimerSite(s.id);
      if (edition.id === s.id) setEdition(NOUVELLE);
      p.onAnnonce(`Site « ${s.nom} » retiré.`);
      await charger();
    } catch (e) { setErreur(message(e)); }
  };
  const ouvrir = (s: SitePriveRecu) => { setLecture(null); setErreur(null); setEdition({ id: s.id, revision: s.revision, nom: s.nom, origine: s.origine, geometrie: s.geometrie, saisies: saisiesDe(s.perimetres) }); p.onCentrer(empriseSite(s.geometrie)); };

  const avis = perimetresLus.ok ? avertissementsPerimetres(perimetresLus.perimetres) : [];
  const zones = p.zones.filter((z) => z.nature === "zone" && geometrieDeZone(z.geometrie));
  const centre = edition.geometrie ? centreSite(edition.geometrie) : null;

  return (
    <div className="gd-site-prive" data-gd-site-prive={actif ? "actif" : "inactif"}>
      <div className={`gd-avis-confidentialite${actif ? " gd-alerte" : ""}`} role="note" data-gd-site-garde={actif ? "actif" : "inactif"}>
        {avertissementsConfidentialite({ actif: !!actif, fondExterne: p.fondExterne }).map((t) => <p key={t}>{t}</p>)}
        {p.fondExterne && <div className="gd-actions"><button type="button" onClick={p.onFondNeutre} data-gd-site-fond-neutre>Fond neutre</button></div>}
      </div>

      <h3>{edition.id ? "Modifier le site" : "Nouveau site"}</h3>
      <div className="gd-actions" role="group" aria-label="Localiser le site">
        <button type="button" onClick={() => fichier.current?.click()} data-gd-site-kml>Importer un KML / KMZ</button>
        <input ref={fichier} type="file" accept=".kml,.kmz,application/vnd.google-earth.kml+xml,application/vnd.google-earth.kmz" hidden
          onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void lireFichier(f); }} data-gd-site-fichier />
        {p.dessinEnCours
          ? <button type="button" onClick={p.onAnnulerDessin} data-gd-site-dessin-annuler>Annuler le dessin</button>
          : <button type="button" onClick={p.onDessiner} data-gd-site-dessiner>Dessiner sur la carte</button>}
      </div>
      {p.dessinEnCours && <p className="gd-discret" role="status">Cliquez les sommets du contour, puis double-clic ou Entrée pour terminer.</p>}
      <label className="gd-champ">Reprendre une zone d'étude
        <select value="" onChange={(e) => reprendreZone(e.target.value)} disabled={!zones.length} data-gd-site-zone>
          <option value="">{zones.length ? "Choisir…" : "Aucune zone d'étude"}</option>
          {zones.map((z) => <option key={z.id} value={z.id} translate="no">{z.nom}</option>)}
        </select>
      </label>
      <label className="gd-champ">Reprendre un emplacement
        <select value="" onFocus={() => { if (!emplacements) void chargerEmplacements(); }} onChange={(e) => reprendreEmplacement(e.target.value)} data-gd-site-emplacement>
          <option value="">{emplacements?.length === 0 ? "Aucun emplacement" : "Choisir…"}</option>
          {emplacements?.map((x) => <option key={x.id} value={x.id} translate="no">{x.lieu}</option>)}
        </select>
      </label>

      {lecture && (
        <div className="gd-site-lecture" data-gd-site-lecture={lecture.l.polygones.length}>
          <p className="gd-discret"><span>Fichier lu dans ce navigateur :</span> <span translate="no">{lecture.nom}</span></p>
          <ul className="gd-liste-simple">
            {compteRenduKml(lecture.l).map((x) => <li key={x.libelle}><span>{x.libelle}</span> : <span>{x.nombre}</span></li>)}
            {lecture.l.ecartes.altitudesEcartees && <li>Altitudes du fichier non conservées</li>}
          </ul>
          {lecture.l.polygones.length > 1 && <p className="gd-discret">Cochez les polygones qui forment le site.</p>}
          <ul className="gd-liste-simple">
            {lecture.l.polygones.map((q, i) => (
              <li key={i} data-gd-site-partie={q.partie?.rang} data-vise={vise === i || undefined}
                onFocus={() => setVise(i)} onBlur={() => setVise(null)} onMouseEnter={() => setVise(i)} onMouseLeave={() => setVise(null)}><label><input type="checkbox" checked={lecture.choisis.has(i)} onChange={(e) => choisirPolygone(i, e.target.checked)} data-gd-site-polygone={i} />{" "}
                <span translate="no">{q.nom}</span>{q.partie && <> · <span>{`partie ${q.partie.rang} sur ${q.partie.total}`}</span></>}{q.anneaux.length > 1 && <span> (avec trous)</span>}</label></li>
            ))}
          </ul>
        </div>
      )}

      <form className="gd-formulaire" onSubmit={(e) => { e.preventDefault(); void enregistrer(); }} data-gd-site-formulaire={edition.id ?? "nouveau"}>
        <label className="gd-champ">Nom du site
          <input value={edition.nom} maxLength={120} onChange={(e) => setEdition({ ...edition, nom: e.target.value })} data-gd-site-nom />
        </label>
        <p className="gd-discret" data-gd-site-geometrie={edition.geometrie?.type ?? ""}>
          {edition.geometrie && edition.origine
            ? <><span>Géométrie :</span> <span>{LIBELLES_ORIGINES[edition.origine]}</span> · <span>WGS 84</span></>
            : <span>Géométrie : non définie</span>}
        </p>
        {centre && <p className="gd-discret"><span>Centre indicatif des périmètres :</span> <span translate="no">{`${centre.lat.toFixed(6)}° N, ${centre.lon.toFixed(6)}° E`}</span></p>}
        <fieldset className="gd-perimetres">
          <legend>Périmètres d'analyse (rayon déclaré, en mètres)</legend>
          <p className="gd-discret">Cercles centrés sur le site. Un champ vide reste « non défini » : aucune distance n'est proposée par défaut.</p>
          {ECHELLES_PERIMETRE.map((e) => (
            <label key={e} className="gd-champ">{LIBELLES_ECHELLES[e]}
              <input value={edition.saisies[e]} inputMode="decimal" placeholder="non défini" maxLength={12} aria-invalid={!perimetresLus.ok && perimetresLus.echelle === e}
                onChange={(x) => setEdition({ ...edition, saisies: { ...edition.saisies, [e]: x.target.value } })} data-gd-site-rayon={e} />
            </label>
          ))}
          {avis.map((a) => <p key={a.echelle} className="gd-discret" role="status">{`Le périmètre ${LIBELLES_ECHELLES[a.echelle]} n'est pas plus large que le périmètre ${LIBELLES_ECHELLES[a.precedente]}.`}</p>)}
        </fieldset>
        <div className="gd-actions">
          <button type="submit" disabled={enCours} data-gd-site-enregistrer>Enregistrer le site</button>
          {(edition.id || edition.geometrie) && <button type="button" onClick={() => { setEdition(NOUVELLE); setLecture(null); setErreur(null); }} data-gd-site-nouveau>Nouveau site</button>}
        </div>
      </form>
      {erreur && <p role="alert" className="gd-alerte" data-gd-site-erreur>{erreur}</p>}

      <h3>Sites enregistrés</h3>
      {erreurListe && <p role="alert" className="gd-alerte">{erreurListe} <button type="button" onClick={() => void charger()}>Réessayer</button></p>}
      {liste === null && !erreurListe && <p className="gd-etat" role="status">Chargement…</p>}
      {liste?.length === 0 && <p className="gd-etat">Aucun site enregistré.</p>}
      <ul className="gd-liste">
        {liste?.map((s) => (
          <li key={s.id} className="gd-carte-couche" aria-current={edition.id === s.id ? "true" : undefined} data-gd-site={s.id} data-gd-site-actif={s.actif ? "oui" : "non"}>
            <strong translate="no">{s.nom}</strong>{s.actif && <>{" "}<span className="gd-badge">Actif</span></>}
            <p className="gd-discret"><span>{LIBELLES_ORIGINES[s.origine]}</span> · <span>Privé</span></p>
            {places && places !== "echec" && places[s.id] && <PlaceDuSite place={places[s.id]!} />}
            <div className="gd-actions">
              <button type="button" aria-pressed={s.actif} onClick={() => void basculerActif(s)} data-gd-site-activer={s.id}>{s.actif ? "Désactiver" : "Activer"}</button>
              <button type="button" onClick={() => ouvrir(s)} data-gd-site-ouvrir={s.id}>Ouvrir</button>
              <button type="button" onClick={() => void retirer(s)} data-gd-site-retirer={s.id}>Retirer</button>
            </div>
          </li>
        ))}
      </ul>
      {places === "echec" && <div className="gd-actions" data-gd-site-place="echec"><p className="gd-discret">{M.echec}</p>
        <button type="button" onClick={() => { setPlaces(null); void situer(); }}>{M.reessayer}</button></div>}
    </div>
  );
}

/** Ton d'information dans tous les cas : un site hors des zones reste valable et utilisable. */
function PlaceDuSite({ place }: { place: PlaceSiteRecue }) {
  return <p className="gd-discret gd-site-place" data-gd-site-place={place.etat}><IconeTabler nom="info-circle" /><span>{phrasePlaceSite(place)}</span></p>;
}
