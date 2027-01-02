/**
 * Champ environnemental posé sur la carte (E57) : état partagé entre le volet « Champs et récits » et la carte, et la
 * carte de légende qui reste visible quand le volet est fermé.
 *
 * Tout vient de la version publiée : grandeur, unité, période, palette, crédit ; le module n'en garde aucune copie. La
 * légende garde la même échelle pour tous les pas. Pendant une animation, chaque image porte sa date, la mention
 * (« estimation (E1) »…) reste affichée et aucune image n'est calculée entre deux pas. Hors couverture : « non évalué ».
 */
import type { PaletteV1 } from "@parcours/geodata-model";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ChampRecu, PasServi } from "../client";
import { cleImageChamp, creerCalculImageChamp, MESSAGE_IMAGE_INDISPONIBLE, type CalculImageChamp } from "../champ-image-hors-fil";
import {
  bornesLegende, fondRampe, grandeurChamp, grilleTypeeDuPas, libellePeriode, mentionChamp, nombreLu, planAffichageChamp, projetableSurCarte, RAMPE_NATIVE, rampeDuChamp, rampeSource, valeurAuPointTouche,
  type AffichageChamp, type GrilleTypee,
} from "../champs-ops";
import { IconeTabler } from "./IconeTabler";

/** Durée d'une image de l'animation. */
export const DUREE_IMAGE_MS = 1000;

interface SuiteChamp {
  readonly ouvert: ChampRecu | null;
  readonly pas: number;
  readonly lecture: boolean;
  /** Instant d'une étape de récit qui tombe entre deux pas : dit, jamais remplacé par un autre pas. */
  readonly instantHorsPas: string | null;
}
const AUCUN: SuiteChamp = { ouvert: null, pas: 0, lecture: false, instantHorsPas: null };
/** Image suivante de `champ` ; rien si la lecture s'est arrêtée ou si un autre champ a pris sa place entre-temps. */
export const imageSuivante = (s: SuiteChamp, champ: ChampRecu): SuiteChamp =>
  s.lecture && s.ouvert === champ && s.instantHorsPas === null ? { ...s, pas: (s.pas + 1) % champ.couche.pas.length } : s;

/** `palette` : palette Colorgram appliquée à la carte (GWS-520) ; null ou d'origine : couleurs de la source. */
export function useChampCarte(afficher: (a: AffichageChamp | null) => void, palette: PaletteV1 | null = null) {
  // Un seul état : une image de l'animation qui arrive au moment où l'on change de champ ou de pas ne s'y applique jamais.
  const [{ ouvert, pas, lecture, instantHorsPas }, setSuite] = useState<SuiteChamp>(AUCUN);
  const [point, setPoint] = useState<{ lon: number; lat: number } | null>(null);

  const choixRampe = useMemo(() => rampeDuChamp(palette, ouvert ? rampeSource(ouvert) : RAMPE_NATIVE), [palette, ouvert]);
  /** Rampe de l'image réellement posée, avec son champ : la légende ne change de couleurs qu'avec la carte. */
  const [posee, setPosee] = useState<{ champ: ChampRecu | null; choix: typeof choixRampe }>({ champ: null, choix: choixRampe });
  /** Compute Engine, lot B8.1 : image du champ coloriée hors du fil principal (un travailleur, gardé tant que la page est montée). */
  const calculImage = useRef<CalculImageChamp | null>(null);
  const [imageIndisponible, setImageIndisponible] = useState(false);
  /** Lot B8.1-c : grilles typées des pas du champ ouvert, préparées une fois chacune, au premier affichage du pas. */
  const grillesTypees = useMemo<(GrilleTypee | undefined)[]>(() => [], [ouvert]);

  // Un instant hors des pas n'affiche aucune grille (aucune interpolation d'image) ; la lecture au point l'interpole.
  const plan = useMemo(() => (ouvert && instantHorsPas === null
    ? planAffichageChamp({ niveau: ouvert.niveau, crs: ouvert.crs, legende: ouvert.legende, pas: ouvert.couche.pas }, pas) : null), [ouvert, pas, instantHorsPas]);
  // La carte garde l'image précédente jusqu'à la nouvelle (aucun clignement pendant l'animation) ; une réponse périmée est ignorée.
  useEffect(() => {
    if (!ouvert || !plan?.bornes) {
      setImageIndisponible(false);
      afficher(plan ? { coins: plan.coins, image: null } : null);
      return;
    }
    calculImage.current ??= creerCalculImageChamp();
    let actuelle = true;
    const grille = (grillesTypees[pas] ??= grilleTypeeDuPas(plan.pas)), { rampe } = choixRampe;
    void calculImage.current.demander(cleImageChamp(ouvert, pas, plan.bornes, rampe), { grille, bornes: plan.bornes, rampe }).then((r) => {
      if (!actuelle || r.genre === "ecartee") return;
      setPosee({ champ: ouvert, choix: choixRampe });
      setImageIndisponible(r.genre === "erreur");
      afficher({ coins: plan.coins, image: r.genre === "image" ? r.image : null });
    });
    return () => { actuelle = false; };
  }, [ouvert, pas, plan, grillesTypees, choixRampe, afficher]);
  useEffect(() => () => { afficher(null); calculImage.current?.arreter(); calculImage.current = null; }, [afficher]);

  // Animation : un pas entier par image, seulement quand la règle du modèle le permet.
  const setLecture = useCallback((l: boolean) => setSuite((s) => ({ ...s, lecture: l })), []);
  useEffect(() => {
    if (!lecture || !ouvert?.animation) return;
    const minuterie = window.setInterval(() => setSuite((s) => imageSuivante(s, ouvert)), DUREE_IMAGE_MS);
    // Page cachée : la lecture s'arrête et ne reprend que sur un geste.
    const arreter = () => { if (document.hidden) setLecture(false); };
    document.addEventListener("visibilitychange", arreter);
    return () => { window.clearInterval(minuterie); document.removeEventListener("visibilitychange", arreter); };
  }, [lecture, ouvert, setLecture]);

  return {
    ouvert, pas, lecture, instantHorsPas, point, setLecture, setPoint,
    montrer(c: ChampRecu | null, p = 0, horsPas: string | null = null) { setPoint(null); setSuite({ ouvert: c, pas: p, lecture: false, instantHorsPas: horsPas }); },
    choisirPas(p: number) { setSuite((s) => ({ ...s, pas: p, lecture: false, instantHorsPas: null })); },
    /** Une valeur se lit au toucher : champ posé sur la carte (repère géographique) et niveau qui permet des valeurs. */
    lisible: ouvert !== null && plan?.bornes != null,
    couleurs: posee.champ === ouvert ? posee.choix : choixRampe, imageIndisponible,
  };
}
export type EtatChampCarte = ReturnType<typeof useChampCarte>;

/** « Janvier 2025 », « 2024 », « 2008–2017 » : le mois se traduit, l'année non. */
export function Periode({ pas }: { pas: PasServi }) {
  const p = libellePeriode("grille" in pas ? pas : { instant: pas.instant });
  return <>{p.mois && <><span>{p.mois}</span>{" "}</>}<span translate="no">{p.texte}</span></>;
}

/** Grandeur dite par la couche : elle se traduit ; à défaut, titre propre de la source, laissé tel quel. */
export const Grandeur = ({ champ }: { champ: ChampRecu }) => <span {...(champ.grandeur ? {} : { translate: "no" as const })}>{grandeurChamp(champ)}</span>;

export function DegradeChamp({ etat }: { etat: EtatChampCarte }) {
  const { ouvert: champ, couleurs } = etat;
  if (!champ) return null;
  if (!champ.legende) return champ.capacites.legendeChiffree
    ? <p className="gd-discret">Aucune valeur présente dans la grille : légende non évaluée.</p>
    : <p className="gd-discret" data-gd-champ-sans-legende>Niveau illustratif : ni valeur ni légende chiffrée.</p>;
  const b = bornesLegende(champ.legende);
  return <><div className="gd-degrade-bloc" data-gd-champ-legende>
    <div className="gd-degrade" style={{ background: fondRampe(couleurs.rampe) }} role="img" aria-label={`Dégradé de ${b.min} à ${b.max} ${champ.unite}`} />
    <div className="gd-degrade-bornes"><span>{b.min}</span><span translate="no">{champ.unite}</span><span>{b.max}</span></div>
  </div>
    {couleurs.origine !== "native" && <p className="gd-discret" data-gd-champ-couleurs={couleurs.origine}>{couleurs.origine === "colorgram"
      ? "Couleurs de la palette Colorgram appliquée, du clair au foncé."
      : "Palette Colorgram trop peu contrastée pour un champ : couleurs natives."}</p>}
    {etat.imageIndisponible && <p className="gd-discret" role="status" data-gd-champ-image-indisponible>{MESSAGE_IMAGE_INDISPONIBLE}</p>}
  </>;
}

/** Mention scientifique : toujours affichée avec les valeurs, donc aussi pendant une animation. */
export const Mention = ({ champ }: { champ: ChampRecu }) => <span className="gd-niveau-champ" data-niveau={champ.niveau} data-gd-champ-mention>{mentionChamp(champ)}</span>;

/** Valeur du pas montré au point touché sur la carte ; hors couverture : « non évalué ». */
export function PointTouche({ etat, bref }: { etat: EtatChampCarte; /** La valeur seule, pour la ligne repliée. */ bref?: boolean }) {
  const { ouvert, point, pas } = etat, courant = ouvert?.couche.pas[pas];
  if (!ouvert || !courant || !etat.lisible) return null;
  const valeur = point && valeurAuPointTouche(courant, point.lon, point.lat);
  const lue = valeur === null ? <strong>non évalué</strong> : <strong><span>{nombreLu(valeur)}</span> <span translate="no">{ouvert.unite}</span></strong>;
  if (bref) return point ? lue : null;
  return <p data-gd-champ-point-touche={!point ? "attente" : valeur === null ? "non-evalue" : "valeur"}>
    {!point ? <span className="gd-discret">Touchez la carte pour lire une valeur.</span>
      : <><span>Au point touché :</span>{" "}{lue}</>}
  </p>;
}

/** Pas précédent, lecture, pas suivant ; ou la raison de leur absence. */
export function CommandesChamp({ etat }: { etat: EtatChampCarte }) {
  const { ouvert, pas, lecture } = etat;
  if (!ouvert) return null;
  const n = ouvert.couche.pas.length;
  if (n < 2) return <p className="gd-discret" data-gd-champ-un-instant>Un seul instant, rien à animer.</p>;
  return <div className="gd-champ-commandes">
    <button type="button" aria-label="Pas précédent" title="Pas précédent" onClick={() => etat.choisirPas((pas + n - 1) % n)} data-gd-champ-precedent><IconeTabler nom="chevron-left" /></button>
    {ouvert.animation && <button type="button" aria-pressed={lecture} aria-label={lecture ? "Arrêter l'animation" : "Animer les pas"} title={lecture ? "Arrêter l'animation" : "Animer les pas"} onClick={() => { if (!lecture && etat.instantHorsPas !== null) etat.choisirPas(pas); etat.setLecture(!lecture); }} data-gd-champ-animation>
      <IconeTabler nom={lecture ? "player-pause" : "player-play"} /></button>}
    <button type="button" aria-label="Pas suivant" title="Pas suivant" onClick={() => etat.choisirPas((pas + 1) % n)} data-gd-champ-suivant><IconeTabler nom="chevron-right" /></button>
    <span className="gd-discret" translate="no">{`${pas + 1} / ${n}`}</span>
    {!ouvert.animation && <span className="gd-discret" data-gd-champ-sans-animation>Ce résultat ne s'anime pas.</span>}
  </div>;
}

export function ChampCarte({ etat, decalee, couverte }: { etat: EtatChampCarte; /** Panneau de gauche ouvert. */ decalee: boolean; /** Au téléphone, un panneau ou un volet ouvert prend la place. */ couverte: boolean }) {
  const { ouvert, pas } = etat;
  // Au téléphone, la légende commence en une ligne : la carte reste visible.
  const [repliee, setRepliee] = useState(() => window.matchMedia("(max-width: 700px)").matches);
  if (!ouvert || !projetableSurCarte(ouvert.crs)) return null;
  const courant = ouvert.couche.pas[pas], origine = ouvert.origines[0];
  if (!courant) return null;
  return <section className={`gd-champ-carte${decalee ? " gd-champ-carte-decalee" : ""}${couverte ? " gd-champ-carte-couverte" : ""}`} aria-label="Champ sur la carte" data-gd-champ-sur-carte={ouvert.id} data-gd-champ-repliee={repliee ? "" : undefined}>
    {repliee && <button type="button" className="gd-champ-ligne" aria-expanded={false} title="Déplier la légende du champ" onClick={() => setRepliee(false)} data-gd-champ-deplier>
      <IconeTabler nom="chevron-right" /><strong><Periode pas={courant} /></strong> <Mention champ={ouvert} /> <PointTouche etat={etat} bref />
    </button>}
    {!repliee && <><div className="gd-champ-carte-titre">
      <button type="button" aria-expanded aria-label="Replier la légende du champ" title="Replier la légende du champ" onClick={() => setRepliee(true)} data-gd-champ-replier><IconeTabler nom="chevron-down" /></button>
      <h3><Grandeur champ={ouvert} /></h3>
      <button type="button" aria-label="Retirer le champ de la carte" title="Retirer le champ de la carte" onClick={() => etat.montrer(null)} data-gd-champ-retirer><IconeTabler nom="x" /></button>
    </div>
    <p className="gd-champ-periode">
      {etat.instantHorsPas === null ? <strong data-gd-champ-periode><Periode pas={courant} /></strong> : <span>Instant entre deux pas : aucune image.</span>}
      {" "}<Mention champ={ouvert} />
    </p>
    <DegradeChamp etat={etat} />
    <PointTouche etat={etat} />
    <CommandesChamp etat={etat} />
    <details className="gd-champ-pli">
      <summary><IconeTabler nom="chevron-right" /><span>Source et lecture</span></summary>
      {origine && <p translate="no">{origine.attribution}</p>}
      {origine && <p className="gd-discret" translate="no">{origine.licence}</p>}
      {ouvert.couche.pas.length > 1 && <p>Même échelle de couleur pour tous les pas.</p>}
      <p>Zone transparente : non évaluée, jamais zéro.</p>
    </details></>}
  </section>;
}
