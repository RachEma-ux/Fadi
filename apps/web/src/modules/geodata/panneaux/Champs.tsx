/**
 * Volet « Champs et récits » de GeoData (SU-6c, programme Source universelle #687) : couches de champ environnemental
 * courantes et qualifiées, lues par l'API (`/geodata/api/champs`, `/recits`), et lecteur de récit étape par étape.
 *
 * Interface ≠ base de données : le volet ne contient aucune donnée ; tout vient de la base, chargé par la chaîne d'import.
 * Le niveau scientifique (E0 à E3) est affiché partout et décide du rendu : E0 = emprise seule, sans valeur ni légende
 * chiffrée ; animation en E2 / E3 seulement. Une valeur absente reste « non évaluée ». La carte ne reçoit une grille que si
 * son repère est géographique (aucune conversion implicite) ; sinon la lecture au point se fait dans le repère de la couche.
 */
import { capacitesRendu, type NiveauScientifique, type PaletteV1 } from "@parcours/geodata-model";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { langueNombres } from "../nombres-affiches";
import { apiChamps, apiMesRecits, ErreurGeoData, type ChampRecu, type EchantillonRecu, type MonRecitRecu, type RecitRecu, type ResumeChampRecu, type ResumeRecitRecu } from "../client";
import {
  animationPermise, indexPasPourInstant, bornesValeurs, etapeBornee, libelleEchantillon, LIBELLES_MOTIF_RECIT, LIBELLES_NIVEAU, libelleInstant, libelleReference, libelleRevision, lireCoordonnee, nombreAffiche, PORTEE_NIVEAU,
  fondRampe, grilleTypeeDuPas, planAffichageChamp, projetableSurCarte, rampeDuChamp, type AffichageChamp, type GrilleTypee,
} from "../champs-ops";
import { cleImageChamp, creerCalculImageChamp, MESSAGE_IMAGE_INDISPONIBLE, type CalculImageChamp } from "../champ-image-hors-fil";
import { MesRecits, type VueCarte } from "./MesRecits";

/** Libellé du bouton et du volet. */
export const LIBELLE_CHAMPS = "Champs et récits";
/** Raccourci du bouton (Alt + lettre libre de la carte), contrôlé par test avec ceux des barres. */
export const RACCOURCI_CHAMPS = "Alt+F";
/** Icône propre : isolignes ondulées d'un champ et une flèche de flux. */
export const ICONE_CHAMPS = "M3 8c3-3 6 3 9 0s6 3 9 0M3 13c3-3 6 3 9 0s6 3 9 0M5 19h11M13 16.5l3 2.5-3 2.5";

const message = (e: unknown) => (e instanceof ErreurGeoData ? e.message : "Lecture impossible.");

function Niveau({ niveau }: { niveau: NiveauScientifique }) {
  return <span className="gd-niveau-champ" data-niveau={niveau} title={PORTEE_NIVEAU[niveau]} data-gd-niveau={niveau}>{LIBELLES_NIVEAU[niveau]}</span>;
}

interface Proprietes {
  /** Palette Colorgram appliquée à la carte (GWS-520) : la grille et sa légende en prennent les couleurs. */
  palette?: PaletteV1 | null;
  /** Ce que la carte montre de la couche ouverte (null : rien). */
  onAfficher(a: AffichageChamp | null): void;
  /** Vue de présentation d'une étape de récit (temporaire : ne change ni les sources ni les valeurs). */
  onVue(vue: { centre: readonly [number, number]; zoom: number; cap?: number }): void;
  /** Vue actuelle de la carte (WGS 84), à garder dans une étape de récit ; null tant que la carte n'est pas prête. */
  vue(): VueCarte | null;
}

export function PanneauChamps({ palette = null, onAfficher, onVue, vue }: Proprietes) {
  const choixRampe = useMemo(() => rampeDuChamp(palette), [palette]);
  const [rampeAffichee, setRampeAffichee] = useState(choixRampe);
  const { rampe, origine: origineRampe } = rampeAffichee;
  const [champs, setChamps] = useState<ResumeChampRecu[] | null>(null);
  const [recits, setRecits] = useState<ResumeRecitRecu[] | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [ouvert, setOuvert] = useState<ChampRecu | null>(null);
  const [pas, setPas] = useState(0);
  const [lecture, setLecture] = useState(false);
  const [saisie, setSaisie] = useState({ x: "", y: "" });
  const [echantillon, setEchantillon] = useState<{ e: EchantillonRecu | null; erreur: string | null } | null>(null);
  const [recit, setRecit] = useState<RecitRecu | MonRecitRecu | null>(null);
  const [etape, setEtape] = useState(0);
  /** Instant d'une étape de récit qui tombe entre deux pas : dit, jamais remplacé par un autre pas. */
  const [instantHorsPas, setInstantHorsPas] = useState<string | null>(null);
  const minuterie = useRef<number | null>(null);
  /** Numéros des dernières demandes : une réponse tardive d'une sélection précédente est ignorée. */
  const demandeCouche = useRef(0);
  const demandeValeur = useRef(0);
  /** Compute Engine, lot B8.1 : image du champ coloriée hors du fil principal (un travailleur par volet). */
  const calculImage = useRef<CalculImageChamp | null>(null);
  const [imageIndisponible, setImageIndisponible] = useState(false);
  /** Bornes des valeurs de la couche ouverte (tous ses pas), calculées une fois par couche et non à chaque pas. */
  const bornesCouche = useMemo(() => (ouvert ? bornesValeurs(ouvert.couche.pas) : null), [ouvert]);
  /** Lot B8.1-c : grilles typées des pas de la couche ouverte, préparées une fois chacune, au premier affichage du pas. */
  const grillesTypees = useMemo<(GrilleTypee | undefined)[]>(() => [], [ouvert]);

  useEffect(() => {
    Promise.all([apiChamps.champs(), apiChamps.recits()])
      .then(([c, r]) => { setChamps(c.champs); setRecits(r.recits); })
      .catch((e) => { setErreur(message(e)); setChamps([]); setRecits([]); });
  }, []);

  /** Ouvre une couche : révision courante, ou la révision citée par un récit (jamais remplacée par la courante). */
  const ouvrir = useCallback(async (id: string, o: { revision?: string; instant?: string } = {}) => {
    const n = ++demandeCouche.current;
    setErreur(null); setLecture(false);
    try {
      const c = await apiChamps.champ(id, o.revision);
      if (n !== demandeCouche.current) return;
      const i = o.instant === undefined ? 0 : indexPasPourInstant(c.couche.pas, o.instant);
      setOuvert(c); setPas(i ?? 0); setInstantHorsPas(i === null ? o.instant ?? null : null);
    } catch (e) { if (n === demandeCouche.current) { setOuvert(null); setErreur(message(e)); } }
  }, []);

  // Une lecture au point ne vaut que pour sa couche, sa révision, son instant et ses coordonnées : effacée dès qu'un
  // de ces choix change, et une réponse en retard pour une sélection précédente est ignorée.
  useEffect(() => { demandeValeur.current++; setEchantillon(null); }, [ouvert, pas, instantHorsPas, saisie.x, saisie.y]);

  // Carte : la couche ouverte au pas choisi ; retirée à la fermeture du volet.
  // Un instant hors des pas n'affiche aucune grille (aucune interpolation d'image) ; la lecture au point l'interpole.
  // L'image se calcule hors du fil principal ; la carte garde l'affichage précédent jusqu'à la nouvelle image (aucun clignement
  // pendant l'animation). La légende conserve sa rampe jusqu'à cette même réponse. Une réponse périmée est ignorée.
  useEffect(() => {
    const plan = ouvert && instantHorsPas === null ? planAffichageChamp({ niveau: ouvert.niveau, crs: ouvert.crs, pas: ouvert.couche.pas }, pas, bornesCouche) : null;
    if (!ouvert || !plan || !plan.bornes) {
      setRampeAffichee(choixRampe);
      setImageIndisponible(false);
      onAfficher(plan ? { coins: plan.coins, image: null } : null);
      return;
    }
    calculImage.current ??= creerCalculImageChamp();
    let actuelle = true;
    const grille = (grillesTypees[pas] ??= grilleTypeeDuPas(plan.pas));
    const rampeDemandee = choixRampe.rampe;
    void calculImage.current.demander(cleImageChamp(ouvert, pas, plan.bornes, rampeDemandee), { grille, bornes: plan.bornes, rampe: rampeDemandee }).then((r) => {
      if (!actuelle || r.genre === "ecartee") return;
      setRampeAffichee(choixRampe);
      setImageIndisponible(r.genre === "erreur");
      onAfficher({ coins: plan.coins, image: r.genre === "image" ? r.image : null });
    });
    return () => { actuelle = false; };
  }, [ouvert, pas, instantHorsPas, bornesCouche, grillesTypees, choixRampe, onAfficher]);
  useEffect(() => () => { onAfficher(null); calculImage.current?.arreter(); calculImage.current = null; }, [onAfficher]);

  // Animation : E2 / E3 seulement, un pas par seconde.
  useEffect(() => {
    if (!lecture || !ouvert || !animationPermise(ouvert.niveau, ouvert.couche.pas.length)) return;
    const n = ouvert.couche.pas.length;
    minuterie.current = window.setInterval(() => setPas((p) => (p + 1) % n), 1000);
    return () => { if (minuterie.current !== null) window.clearInterval(minuterie.current); minuterie.current = null; };
  }, [lecture, ouvert]);

  const lire = async () => {
    if (!ouvert) return;
    const x = lireCoordonnee(saisie.x), y = lireCoordonnee(saisie.y), instant = instantHorsPas ?? ouvert.couche.pas[pas]?.instant;
    if (x === null || y === null || !instant) { setEchantillon({ e: null, erreur: "x et y : deux nombres dans le repère de la couche." }); return; }
    const n = ++demandeValeur.current;
    try { const e = await apiChamps.echantillon(ouvert.id, ouvert.revision, x, y, instant); if (n === demandeValeur.current) setEchantillon({ e, erreur: null }); }
    catch (e) { if (n === demandeValeur.current) setEchantillon({ e: null, erreur: message(e) }); }
  };

  const ouvrirRecit = async (id: string) => {
    setErreur(null);
    try { setRecit(await apiChamps.recit(id)); setEtape(0); } catch (e) { setRecit(null); setErreur(message(e)); }
  };

  const lireRevision = async (id: string, revision: number) => {
    setErreur(null);
    try { setRecit(await apiMesRecits.lire(id, revision)); setEtape(0); } catch (e) { setErreur(message(e)); }
  };

  const montrerEtape = (i: number) => {
    if (!recit) return;
    const k = etapeBornee(i, recit.recit.etapes.length);
    setEtape(k);
    const e = recit.recit.etapes[k];
    if (e?.vue) onVue({ centre: e.vue.centre, zoom: e.vue.zoom, ...(e.vue.cap === undefined ? {} : { cap: e.vue.cap }) });
    const ref = e?.references.find((r) => r.sorte === "champ");
    if (ref) void ouvrir(ref.id, { revision: ref.revision, ...(e?.instant === undefined ? {} : { instant: e.instant }) });
  };

  if (champs === null || recits === null) return <p className="gd-discret" data-gd-champs-chargement>Lecture des champs…</p>;

  const capacites = ouvert ? capacitesRendu(ouvert.niveau) : null;
  const bornes = capacites?.legendeChiffree ? bornesCouche : null;
  const etapeCourante = recit?.recit.etapes[etape];
  const evaluationEtape = recit?.evaluation.etapes[etape];
  // Une étape sans couche n'est pas une erreur : dite en texte neutre, à part des motifs.
  const sansCouche = !!evaluationEtape?.motifs.includes("reference") && !etapeCourante?.references.length;
  const motifsEtape = evaluationEtape?.motifs.filter((m) => m !== "reference" || !sansCouche) ?? [];

  return <div className="gd-champs" data-gd-champs>
    {erreur && <p className="gd-erreur" role="alert" data-gd-champs-erreur>{erreur}</p>}
    <section aria-label="Champs environnementaux" data-gd-champs-liste>
      <h3>Champs environnementaux</h3>
      {champs.length === 0
        ? <div className="gd-source-vide" data-gd-champs-vide><p><strong>Aucun champ chargé en base</strong></p><p>Un champ n'apparaît qu'une fois chargé par la chaîne d'import depuis une version publiée et qualifiée ; l'interface n'en garde aucune copie.</p></div>
        : <ul className="gd-champs-liste">{champs.map((c) => <li key={c.id}>
          <button type="button" aria-pressed={ouvert?.id === c.id} onClick={() => { setInstantHorsPas(null); void ouvrir(c.id); }} data-gd-champ={c.id}>
            <span translate="no">{c.id}</span> <Niveau niveau={c.niveau} /> <span className="gd-discret" translate="no">{`${c.unite} · ${c.crs}`}</span> <span className="gd-discret">{`${c.instants.length} pas`}</span>
          </button>
        </li>)}</ul>}
    </section>

    {ouvert && capacites && <section className="gd-champ-ouvert" aria-label="Couche ouverte" data-gd-champ-ouvert={ouvert.id} data-gd-champ-niveau={ouvert.niveau}>
      <h3><span translate="no">{ouvert.id}</span> <span className="gd-discret">{libelleRevision(ouvert.revision)}</span></h3>
      {!ouvert.courante && <p className="gd-discret" data-gd-champ-revision-remplacee>Révision remplacée depuis : affichée telle que citée par le récit, jamais remplacée par la révision courante.</p>}
      <p><Niveau niveau={ouvert.niveau} /> {PORTEE_NIVEAU[ouvert.niveau]}</p>
      {imageIndisponible && <p className="gd-discret" role="status" data-gd-champ-image-indisponible>{MESSAGE_IMAGE_INDISPONIBLE}</p>}
      <dl className="gd-champ-preuve">
        <dt>Repère</dt><dd translate="no">{ouvert.crs}</dd>
        <dt>Unité</dt><dd translate="no">{ouvert.unite}</dd>
        <dt>Nature du résultat</dt><dd translate="no">{ouvert.couche.resultat.nature}</dd>
        <dt>Méthode</dt><dd>{ouvert.couche.resultat.methodologyRef ? <span translate="no">{ouvert.couche.resultat.methodologyRef}</span> : "non renseignée"}</dd>
        <dt>Rapport qualité</dt><dd>{ouvert.couche.resultat.qualityReportId ? <span translate="no">{ouvert.couche.resultat.qualityReportId}</span> : "non renseigné"}</dd>
        <dt>Versions citées</dt><dd><ul>{ouvert.couche.resultat.inputs.map((i, k) => <li key={k} translate="no">{i.datasetId} · {i.versionId}</li>)}</ul></dd>
      </dl>
      {!projetableSurCarte(ouvert.crs) && <p className="gd-discret" data-gd-champ-hors-carte>Repère projeté : la couche n'est pas posée sur la carte (aucune conversion implicite) ; lisez une valeur au point dans son repère.</p>}
      {ouvert.couche.pas.length > 0 && <div className="gd-champ-pas">
        {instantHorsPas !== null && <p className="gd-discret" data-gd-champ-instant-hors-pas>Instant de l'étape entre deux pas de la couche : aucune grille affichée ; la lecture au point l'interpole.</p>}
        <label>Instant <select value={instantHorsPas === null ? pas : ""} onChange={(e) => { setLecture(false); setInstantHorsPas(null); setPas(Number(e.target.value)); }} data-gd-champ-instant>
          {instantHorsPas !== null && <option value="" disabled>{libelleInstant(instantHorsPas)}</option>}
          {ouvert.couche.pas.map((p, i) => <option key={p.instant} value={i}>{libelleInstant(p.instant)}</option>)}
        </select></label>
        {animationPermise(ouvert.niveau, ouvert.couche.pas.length)
          ? <button type="button" aria-pressed={lecture} onClick={() => setLecture((l) => !l)} data-gd-champ-animation>{lecture ? "Arrêter" : "Animer"}</button>
          : <span className="gd-discret" data-gd-champ-sans-animation>Animation réservée aux niveaux E2 et E3.</span>}
      </div>}
      {capacites.legendeChiffree
        ? (bornes ? <><p className="gd-champ-legende" data-gd-champ-legende><span className="gd-champ-rampe" aria-hidden="true" style={{ background: fondRampe(rampe) }} /> <span translate="no">{`${nombreAffiche(bornes.min, langueNombres())} — ${nombreAffiche(bornes.max, langueNombres())} ${ouvert.unite}`}</span></p>
          {origineRampe !== "native" && <p className="gd-discret" data-gd-champ-couleurs={origineRampe}>{origineRampe === "colorgram"
            ? "Couleurs de la palette Colorgram appliquée, du clair au foncé."
            : "Palette Colorgram trop peu contrastée pour un champ : couleurs natives."}</p>}</>
          : <p className="gd-discret">Aucune valeur présente dans la grille : légende non évaluée.</p>)
        : <p className="gd-discret" data-gd-champ-sans-legende>Niveau illustratif : ni valeur ni légende chiffrée.</p>}
      <form className="gd-champ-point" onSubmit={(e) => { e.preventDefault(); void lire(); }} data-gd-champ-point>
        <label>x <input inputMode="decimal" value={saisie.x} onChange={(e) => setSaisie((s) => ({ ...s, x: e.target.value }))} /></label>
        <label>y <input inputMode="decimal" value={saisie.y} onChange={(e) => setSaisie((s) => ({ ...s, y: e.target.value }))} /></label>
        <button type="submit">Lire la valeur au point</button>
      </form>
      {echantillon && <p data-gd-champ-valeur>{echantillon.erreur ?? (echantillon.e ? libelleEchantillon(echantillon.e) : "")}</p>}
      {echantillon?.e && <p className="gd-discret"><span translate="no">{`x ${echantillon.e.x} · y ${echantillon.e.y}`}</span> · <span>{libelleInstant(echantillon.e.instant)}</span> · <span>{libelleReference({ id: ouvert.id, revision: echantillon.e.revision })}</span></p>}
    </section>}

    <section aria-label="Récits" data-gd-recits>
      <h3>Récits</h3>
      {recits.length === 0
        ? <p className="gd-discret" data-gd-recits-vide>Aucun récit chargé en base.</p>
        : <ul className="gd-champs-liste">{recits.map((r) => <li key={r.id}>
          <button type="button" aria-pressed={recit?.recit.id === r.id} onClick={() => void ouvrirRecit(r.id)} data-gd-recit={r.id}>
            <span translate="no">{r.titre}</span> <Niveau niveau={r.niveau} />
          </button>
        </li>)}</ul>}
    </section>

    <MesRecits champs={champs} ouvert={recit && "revisionCourante" in recit ? recit.recit.id : null} vue={vue}
      onOuvrir={(r) => { setRecit(r); setEtape(0); }} onSupprime={(id) => setRecit((r) => (r?.recit.id === id ? null : r))} />

    {recit && <section aria-label="Lecture du récit">
      {etapeCourante && evaluationEtape && <article className="gd-recit" data-gd-recit-ouvert={recit.recit.id} data-gd-recit-etape={etape}>
        <h4 translate="no">{recit.recit.titre}</h4>
        <p className="gd-discret">Niveau du récit : <Niveau niveau={recit.evaluation.niveau} /></p>
        {"revisionCourante" in recit && recit.revisionCourante > 1 && <label className="gd-champ">Révision
          <select value={recit.revision} onChange={(e) => void lireRevision(recit.recit.id, Number(e.target.value))} data-gd-recit-revision>
            {Array.from({ length: recit.revisionCourante }, (_, k) => recit.revisionCourante - k).map((n) => <option key={n} value={n}>{n === recit.revisionCourante ? `${n} (actuelle)` : String(n)}</option>)}
          </select>
        </label>}
        <p className="gd-discret">{`Étape ${etape + 1} sur ${recit.recit.etapes.length}`}</p>
        <h5 translate="no">{etapeCourante.titre}</h5>
        <p className="gd-discret">Niveau de l'étape : <Niveau niveau={evaluationEtape.niveau} /></p>
        <p translate="no">{etapeCourante.texte}</p>
        {motifsEtape.length > 0 && <ul className="gd-recit-motifs" data-gd-recit-motifs>{motifsEtape.map((m) => <li key={m}>{LIBELLES_MOTIF_RECIT[m]}</li>)}</ul>}
        {sansCouche && <p className="gd-discret" data-gd-recit-sans-couche>Aucune couche citée par cette étape</p>}
        {etapeCourante.references.length > 0 && <><p className="gd-discret">Références :</p>
          <ul className="gd-recit-references">{etapeCourante.references.map((r) => <li key={`${r.sorte}-${r.id}-${r.revision}`}>{libelleReference(r)}</li>)}</ul></>}
        <div className="gd-recit-navigation">
          <button type="button" disabled={etape === 0} onClick={() => montrerEtape(etape - 1)} data-gd-recit-precedente>Étape précédente</button>
          <button type="button" disabled={etape >= recit.recit.etapes.length - 1} onClick={() => montrerEtape(etape + 1)} data-gd-recit-suivante>Étape suivante</button>
          <button type="button" onClick={() => montrerEtape(etape)} data-gd-recit-montrer>Montrer sur la carte</button>
        </div>
      </article>}
    </section>}
  </div>;
}
