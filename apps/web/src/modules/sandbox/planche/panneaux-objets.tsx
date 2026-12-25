import { citer } from "../../../lib/i18n";
import { cleCibleRangement, DELAI_RANGEMENT_TACTILE_MS, depotRangementValide, mouvementPremature } from "./glisser-rangement";
import { ChampDecimal, nombreIllisible } from "../../../lib/saisie-decimale";
import { appliquer, type ChoixRangement, contexteDuChemin } from "@parcours/sandbox-planche-model";
/**
 * Lot 5 — interface des objets (cahier-planche §5.6, §5.8, §6) : menu contextuel de Sélection, boîte « Créer un
 * composant », panneaux Info entité, Composants, Styles, Ombres, Scènes, Affichage, Adoucir / lisser, Info modèle et
 * Navigateur. Composants React purs : ils reçoivent le modèle et des rappels, n'appellent jamais le noyau en écriture
 * eux-mêmes (la Planche applique les opérations, un pas d'historique chacune).
 */
import { texteSource } from "./sections-planche";
import { Fragment, type ComponentProps, type DragEvent as EvenementGlisse, type PointerEvent as EvenementPointeur, type ReactNode, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { analyserSaisie, lireTransformationObjet, type RepereObjet } from "@parcours/sandbox-planche-model";
import { type Emplacement, type ZeroProjet, dateDuRang, positionSoleil, rangDuJour, type Pictogramme as DescriptionPictogramme, type FormatCote, REGLAGES_DEFAUT, chainesDeCotes, controlerCotes, aire, altitudeNGF, contexte, texteCoordonnee, versProjete, type CoordonneesProjetees, dist, estSolide, genreAnnotation, motifNonSolide, nombreOccurrences, niveauxTries, texteAltitude, murDeOccurrence, murIntact, typesMursTries, epaisseurType, type Mur, dalleDeOccurrence, dalleIntacte, surfaceDalle, USAGES_DALLE, type UsageDalle, toitureDeOccurrence, toitureIntacte, escalierDeOccurrence, escalierIntact, courbeLibreDeLaSelection, infoCourbeLibre, calculEscalier, dalleDArrivee, tremiePercee, altitudeFaitage, surfaceRampante, TYPES_TOITURE, type TypeToiture, jonctionsDuMur, longueurAxe, baseDesBaies, lireNombreSaisi, GENRES_BAIE, type BaieMur, type SaisieBaie, volume, type Id, type MetadonneesDefinition, type Modele, type OrigineObjet, type ReglagesPlanche, type Vec3, provenanceArete, COTES_PANNEAU, panneauRedimensionnable, ajoutDebitBois, coteDebit, formuleDebit, type CotePanneau, altitudeEgout } from "@parcours/sandbox-planche-model";
import { type CleMessage, majuscule, t, tn } from "../messages";
import { motifMurVerrouille } from "./murs-verrouilles";
import { IconeSandbox, Pictogramme } from "../pictogrammes/Pictogramme";
import { ListeMesScenes, type ActionsListeScenes, type EditionListe } from "./liste-scenes";
import { resumeAltitudes, SectionAltitudes } from "./panneaux-l5";
import { nomDateCompleteF17 } from "./panneaux-f17";
import { PliableInfo, SectionInfo, SectionsInfo } from "./section-info";
import { SectionPliable } from "./section-pliable";
import { resumeNombreScenes } from "./resumes-sections";
import type { OptionsAffichage, VueStandard } from "./vue-planche";
import { afficherRaccourci } from "./outils-planche";
import { type ActionsInfoCote, PanneauInfoCote } from "./panneau-info-cote";
import { fondVignette } from "./section-texture";
import { ALIGNEMENTS_TEXTE, CLASSES_IFC_CHOISIES, CLASSES_IFC_CIRCULATION, choixClasseIfc, classeAuChoix, selectionAClasser, type ChangementStyle, HAUTEURS_ISO_3098 as HAUTEURS_TEXTE, POLICES_TEXTE, rubriqueBim, styleCommun, GENRES_PROPRIETE_IFC, lireValeurPropriete, type ClassificationObjet, type GenreProprieteIfc, type ProprieteIfc, type RubriqueBim } from "@parcours/sandbox-planche-model";
import type { RechercheClassification } from "./classifications-client";
import { COMMANDE_CLASSER_IFC, COMMANDES_LIGNE_NAVIGATEUR, COMMANDES_NAVIGATEUR, disponibiliteRemonteeNavigateur } from "./commandes-objets";
import { PREMIERES_LIGNES, limiteSuivante, requisesHorsLimite } from "./affichage-progressif";
import { cleCheminNavigateur, deplierAncetresNavigateur, FILTRES_VIDES, parcoursNavigateur, SANS_BALISE_NAVIGATEUR, type FiltresNavigateur } from "./navigateur-objets";
import { SectionAccrochageObjet, SectionAreteSommets } from "./panneau-accrochage";
import { PanneauRemplacementComposants } from "./panneau-remplacement-composants";
/** F05.2 : icône de « Remonter » (registre), la même dans le menu de ligne et dans la barre du Navigateur. */
const PICTO_REMONTER = COMMANDES_NAVIGATEUR.find((c) => c.id === "remonter-navigateur")!.picto;

const virgule = (n: number, d = 2) => n.toFixed(d).replace(".", ",");

// ---------------------------------------------------------------------------------------------------------------
// Menu contextuel

export interface EntreeMenu {
  readonly id: string;
  readonly libelle: string;
  readonly action?: () => void;
  readonly sous?: readonly EntreeMenu[];
  readonly grise?: boolean;
  readonly separateurAvant?: boolean;
}

export function MenuContextuel({ x, y, entrees, onFermer }: { x: number; y: number; entrees: readonly EntreeMenu[]; onFermer: () => void }) {
  const [ouvert, setOuvert] = useState<string | null>(null);
  const ref = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const fermer = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onFermer();
    };
    const clavier = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        onFermer();
      }
    };
    // Fenêtre où vit le menu (page ou Planche détachée).
    const w = ref.current?.ownerDocument.defaultView ?? window;
    w.addEventListener("pointerdown", fermer, true);
    w.addEventListener("keydown", clavier, true);
    ref.current?.querySelector<HTMLButtonElement>("button:not([disabled])")?.focus();
    return () => {
      w.removeEventListener("pointerdown", fermer, true);
      w.removeEventListener("keydown", clavier, true);
    };
  }, [onFermer]);
  // Le menu reste dans SA fenêtre (page ou Planche détachée, souvent plus petite).
  const [fenetre, setFenetre] = useState<Window>(window);
  useLayoutEffect(() => {
    const v = ref.current?.ownerDocument.defaultView;
    if (v && v !== fenetre) setFenetre(v);
  }, [fenetre]);
  const style = { left: Math.min(x, fenetre.innerWidth - 260), top: Math.max(8, Math.min(y, fenetre.innerHeight - Math.min(fenetre.innerHeight - 16, 36 * entrees.length + 16))) };
  const rendre = (e: EntreeMenu) => (
    <li key={e.id} role="none" className={e.separateurAvant ? "avec-separateur" : undefined}>
      <button
        type="button"
        role="menuitem"
        disabled={e.grise}
        aria-haspopup={e.sous ? "menu" : undefined}
        aria-expanded={e.sous ? ouvert === e.id : undefined}
        data-planche-menu={e.id}
        onClick={() => {
          // Un clic ouvre toujours le sous-menu : le survol qui précède le clic l'a souvent déjà ouvert, et une bascule le
          // refermait aussitôt (Objets O-1). Échap ou le survol d'une autre entrée le referment.
          if (e.sous) setOuvert(e.id);
          else if (e.action) {
            e.action();
            onFermer();
          }
        }}
        onPointerEnter={() => e.sous && setOuvert(e.id)}
      >
        {e.libelle}
        {e.sous && <> <IconeSandbox nom="sousMenu" /></>}
      </button>
      {e.sous && ouvert === e.id && (
        <ul role="menu" className="planche-menu-sous">
          {e.sous.map(rendre)}
        </ul>
      )}
    </li>
  );
  return (
    <div ref={ref} className="planche-menu" style={style} role="menu" aria-label={t("planche.menu.selectionner")} data-planche-menu-contextuel>
      <ul role="menu">{entrees.map(rendre)}</ul>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------------------------
// Boîte « Créer un composant »

export interface ParametresComposant extends MetadonneesDefinition {
  readonly nom: string;
  /** Objets O-6 : origine des axes du composant (coin de la boîte englobante par défaut). */
  readonly origine?: OrigineObjet;
}

export function DialogueComposant({ nomDefaut, onCreer, onAnnuler }: { nomDefaut: string; onCreer: (p: ParametresComposant) => void; onAnnuler: () => void }) {
  const [nom, setNom] = useState(nomDefaut);
  const [description, setDescription] = useState("");
  const [options, setOptions] = useState(false);
  const [collerA, setCollerA] = useState<NonNullable<MetadonneesDefinition["collerA"]>>("aucun");
  const [origine, setOrigine] = useState<OrigineObjet>("coin");
  const [decouper, setDecouper] = useState(false);
  const [faceCamera, setFaceCamera] = useState(false);
  const idAideFace = useId();
  const champ = useRef<HTMLInputElement | null>(null);
  useEffect(() => {
    champ.current?.focus();
    champ.current?.select();
  }, []);
  return (
    <div className="planche-recherche-fond" onPointerDown={(e) => e.target === e.currentTarget && onAnnuler()}>
      <form
        className="planche-recherche planche-dialogue"
        role="dialog"
        aria-modal="true"
        aria-label={t("planche.composant.titre")}
        data-planche-composant
        onSubmit={(e) => {
          e.preventDefault();
          onCreer({ nom: nom.trim() || nomDefaut, origine, ...(description.trim() ? { description: description.trim() } : {}), collerA, ...(decouper ? { decouperOuverture: true } : {}), ...(faceCamera ? { faceCamera: true } : {}) });
        }}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.preventDefault();
            e.stopPropagation();
            onAnnuler();
          }
        }}
      >
        <h3>{t("planche.composant.titre")}</h3>
        <label>
          {t("planche.composant.nom")}
          <span className="planche-champ-effacable">
            <input ref={champ} value={nom} onChange={(e) => setNom(e.target.value)} autoComplete="off" data-planche-composant-nom />
            <button type="button" aria-label={t("planche.composant.effacer-nom")} onClick={() => setNom("")}><IconeSandbox nom="fermer" /></button>
          </span>
        </label>
        {/* Le chevron n'a qu'un effet : déplier les options (le défaut de SketchUp qui créait le composant n'est pas reproduit). */}
        <button type="button" className="lien planche-chevron" aria-expanded={options} onClick={() => setOptions(!options)} data-planche-composant-options>
          {options ? <IconeSandbox nom="menu" /> : <IconeSandbox nom="sousMenu" />} {t("planche.composant.options")}
        </button>
        {options && (
          <div className="planche-dialogue-options">
            <label>
              {t("planche.composant.description")}
              <input value={description} onChange={(e) => setDescription(e.target.value)} autoComplete="off" data-planche-composant-description />
            </label>
            <label>
              {t("planche.composant.origine")}
              <select value={origine} onChange={(e) => setOrigine(e.target.value as OrigineObjet)} data-planche-composant-origine>
                <option value="coin">{t("planche.composant.origine.coin")}</option>
                <option value="contexte">{t("planche.composant.origine.contexte")}</option>
              </select>
            </label>
            <label>
              {t("planche.composant.coller")}
              <select value={collerA} onChange={(e) => setCollerA(e.target.value as typeof collerA)} data-planche-composant-coller>
                {(["aucun", "tout", "horizontal", "vertical", "incline"] as const).map((v) => (
                  <option key={v} value={v}>{t(`planche.composant.coller.${v}`)}</option>
                ))}
              </select>
            </label>
            <label>
              <input type="checkbox" checked={decouper} onChange={(e) => setDecouper(e.target.checked)} /> {t("planche.composant.decouper")}
            </label>
            <label>
              <input type="checkbox" checked={faceCamera} onChange={(e) => setFaceCamera(e.target.checked)} aria-describedby={idAideFace} data-planche-composant-face /> {t("planche.composant.face-camera")}
            </label>
            <p id={idAideFace} className="inspecteur-aide">{t("planche.composant.face-camera.aide")}</p>
            <label>
              <input type="checkbox" disabled /> {t("planche.composant.ombres-soleil")}
            </label>
          </div>
        )}
        <div className="barre-groupe">
          <button type="submit" data-planche-composant-creer>{t("planche.composant.creer")}</button>
          <button type="button" onClick={onAnnuler} data-planche-composant-annuler>{t("planche.composant.annuler")}</button>
        </div>
      </form>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------------------------
// Info entité

export interface ActionsInfoEntite extends ActionsInfoCote {
  poserPositionObjet?(id: Id, repere: RepereObjet, position: Vec3): boolean;
  /** (Cas 2, lot 2, n° 34) Longueur d'une arête du contexte ouvert ; coordonnées d'un sommet, dans le repère du dessin. */
  longueurArete?(id: Id, longueur: number): void;
  placerSommet?(id: Id, position: Vec3): void;
  /** (Cas 2, lot 2, n° 49) Objet ou balise exclu de l'accrochage, sans être masqué. */
  exclureAccrochage?(id: Id, exclu: boolean): void;
  exclureBalise?(id: Id, exclue: boolean): void;
  renommerOccurrence(id: Id, nom: string): void;
  modifierDefinition(def: Id, meta: MetadonneesDefinition & { nom?: string }): void;
  verrouiller(id: Id, verrou: boolean): void;
  masquer(ids: Id[], masquee: boolean): void;
  materiauFace(id: Id, cote: "recto" | "verso", materiau: Id | null): void;
  materiauObjet(id: Id, materiau: Id | null): void;
  balise(id: Id, balise: Id | null): void;
  /** (Cas 4, niveaux d'étage) Rattache l'objet de la racine à un niveau, ou l'en détache (`null`). */
  niveau(id: Id, niveau: Id | null): void;
  renommerPlan(id: Id, nom: string): void;
  /** (C2, D4b) Nom de file de trame d'un guide (droite ou segment) ; vide : retiré. */
  nommerGuide?(id: Id, nom: string): void;
  /** (C2, D4b) Police, hauteur ou alignement des textes et cotes choisis, en un pas. */
  styliserTextes?(ids: readonly Id[], c: ChangementStyle): void;
  /** (Cas 4, lot C1, étape 7) Change les couches d'un mur (texte saisi ; vide : retirées) : reconstruit en un pas. */
  murCouches?(mur: Id, texte: string): void;
  /** (Cas 4, suite C1, point 2 : D4-F5-123) Remplace le type d'un ou plusieurs murs, en un pas ; `false` si refusé. */
  murType?(murs: readonly Id[], type: Id): boolean;
  /** (Suite C1, point 3 : D4-F5-073) Ouvre « Scinder le mur » sur ce mur. */
  murScinder?(mur: Id): void;
  /** (Cas 4, lot C1, étape 2) Modifie une baie d'un mur, ou la retire (`null`) : le mur est reconstruit en un pas. */
  baie?(mur: Id, baie: Id, changement: Partial<SaisieBaie> | null): void;
  /** (Cas 4, lot C1, étape 4a) Modifie une dalle (épaisseur, usage) ou retire une de ses trémies : reconstruite en un pas. */
  dalle?(dalle: Id, changement: { readonly epaisseur?: string; readonly usage?: UsageDalle | null; readonly retirerTremie?: number }): void;
  /** (F08, lot 0) Modifie un panneau (cotes en mm, sens du fil, chants) : un pas d'historique par changement. */
  panneau?(definition: Id, changement: ChangementPanneauSaisi): void;
  /** (F08, lot 0) Épaisseur (mm) et source de la matière d'un panneau ; vide : effacée. */
  matierePanneau?(materiau: Id, valeurs: { readonly epaisseur?: string; readonly source?: string }): void;
  /** (Cas 4, lot C1, étape 4b) Modifie une toiture (type, pente, épaisseur) : reconstruite en un pas. */
  toiture?(toiture: Id, changement: { readonly type?: TypeToiture; readonly pente?: string; readonly epaisseur?: string; readonly debord?: string }): void;
  /** (F16, lot 1) Classe l'objet (classe de la liste fermée, type libre), posé sur sa définition, en un pas. */
  classerIfc?(occurrence: Id, classe: string, type: string): void;
  /** (IP-4c) Classe de plusieurs objets choisis ensemble, en un pas ; chacun garde son nom de type. */
  classerPlusieursIfc?(occurrences: readonly Id[], classe: string): void;
  /** (F16, lot 2) Ajoute ou remplace une propriété IFC (sur la définition), en un pas. */
  proprieteIfc?(occurrence: Id, saisie: { readonly jeu: string; readonly nom: string; readonly valeur: string; readonly genre: GenreProprieteIfc }): void;
  /** (F16, lot 2) Retire une propriété IFC, en un pas. */
  retirerProprieteIfc?(occurrence: Id, jeu: string, nom: string): void;
  /** (F16, lot 4) Cherche un code ou un libellé dans les tables rangées en base (`null` : lecture impossible). */
  chercherClassification?(texte: string): Promise<RechercheClassification | null>;
  /** (F16, lot 4) Pose un code sur la définition (un par table), en un pas. */
  classerCode?(occurrence: Id, code: ClassificationObjet): void;
  /** (F16, lot 4) Retire le code d'une table, en un pas. */
  retirerCode?(occurrence: Id, table: string): void;
  /** (Cas 4, lot C1, étape 4c) Modifie un escalier droit (largeur, contremarches, paillasse) ou perce sa trémie sur accord. */
  escalier?(escalier: Id, changement: { readonly largeur?: string; readonly contremarches?: string; readonly paillasse?: string; readonly percer?: true; readonly signatureAttendue?: string }): void;
  /** (F03, lot 0) Segments d'une courbe libre (texte saisi) : retracée en un pas. */
  segmentsCourbe?(courbe: Id, texte: string): void;
}

/** (Cas 4, niveaux d'étage) Niveau d'un objet de la racine et son altitude (NGF quand le niveau de référence est déclaré). */
const texteProjete = (c: CoordonneesProjetees, sep: "." | ","): string => `E ${texteCoordonnee(c.e, sep)} · N ${texteCoordonnee(c.n, sep)}${c.h === null ? "" : ` · H ${c.h.toFixed(2).replace(".", sep)}`}`;

function InfoNiveau({ modele, occ, lecture, separateur, reference, systemeVertical, onNiveau }: { modele: Modele; occ: { readonly niveau?: Id; readonly transformation: readonly number[] }; lecture: boolean; separateur: "." | ","; reference: number | null; systemeVertical?: string; onNiveau: (v: Id | null) => void }) {
  const niveaux = niveauxTries(modele);
  const n = occ.niveau ? modele.annotations?.niveaux?.[occ.niveau] : undefined;
  const ngf = n ? altitudeNGF(n.altitude, reference) : null;
  const pb = modele.annotations?.reglages?.pointDeBase;
  return (
    <>
      <dt>{t("planche.info.niveau")}</dt>
      <dd>
        <select value={n?.id ?? ""} disabled={lecture} aria-label={t("planche.info.niveau")} onChange={(e) => onNiveau(e.target.value || null)} data-planche-info-niveau>
          <option value="">{t("planche.info.sans-niveau")}</option>
          {niveaux.map((x) => (
            <option key={x.id} value={x.id}>{`${x.nom} (${texteAltitude(x.altitude, separateur)} m)`}</option>
          ))}
        </select>
      </dd>
      {n && (
        <>
          <dt>{t("planche.info.altitude-niveau")}</dt>
          <dd data-planche-info-niveau-altitude>{`${texteAltitude(n.altitude, separateur)} m${ngf === null ? "" : ` · ${ngf.toFixed(2).replace(".", separateur)} m ${systemeVertical || t("planche.l5.systeme-non-evalue")}`}`}</dd>
        </>
      )}
      {/* Cas 4, étape 2 : position projetée de l'origine de l'objet (point de base déclaré ; H avec le niveau de référence). */}
      <dt>{t("planche.info.position")}</dt>
      <dd data-planche-info-position={pb ? "projetee" : "non-evaluee"}>{pb ? texteProjete(versProjete(pb, { x: occ.transformation[3] ?? 0, y: occ.transformation[7] ?? 0, z: occ.transformation[11] ?? 0 }, reference), separateur) : t("planche.info.position.non-evaluee")}</dd>
    </>
  );
}

/** (C2, D4b) Repère de menuiserie d'une baie : texte saisi, envoyé à la sortie du champ ou sur Entrée ; vide = retiré. */
function ChampRepereBaie({ valeur, lecture, libelle, onValeur }: { valeur: string; lecture: boolean; libelle: string; onValeur: (v: string) => void }) {
  const [saisie, setSaisie] = useState(valeur);
  useEffect(() => setSaisie(valeur), [valeur]);
  const valider = () => {
    if (saisie.trim() === valeur) setSaisie(valeur);
    else onValeur(saisie.trim());
  };
  return <input value={saisie} maxLength={16} disabled={lecture} aria-label={libelle} placeholder="?" onChange={(e) => setSaisie(e.target.value)} onBlur={valider} onKeyDown={(e) => { e.stopPropagation(); if (e.key === "Enter") valider(); }} data-planche-baie-cellule="repere" />;
}

/** Champ numérique d'une baie : la valeur est envoyée à la sortie du champ ou sur Entrée, si elle a changé. */
function ChampBaie({ valeur, separateur, lecture, libelle, onValeur, cle }: { valeur: number; separateur: "." | ","; lecture: boolean; libelle: string; onValeur: (v: number) => void; cle: string }) {
  const texte = valeur.toFixed(2).replace(".", separateur);
  const [saisie, setSaisie] = useState(texte);
  useEffect(() => setSaisie(texte), [texte]);
  const valider = () => {
    const v = lireNombreSaisi(saisie);
    if (v === null || Math.abs(v - valeur) < 1e-9) setSaisie(texte);
    else onValeur(v);
  };
  return <input value={saisie} inputMode="decimal" disabled={lecture} aria-label={libelle} onChange={(e) => setSaisie(e.target.value)} onBlur={valider} onKeyDown={(e) => { e.stopPropagation(); if (e.key === "Enter") valider(); }} data-planche-baie-cellule={cle} />;
}

/** Ouvertures possibles d'une baie : main et côté de poussée (gauche de l'axe = intérieur, comme le nu intérieur du Mur). */
const OUVERTURES: readonly { readonly main: BaieMur["main"]; readonly cote: BaieMur["cote"] }[] = [
  { main: "gauche", cote: "gauche" },
  { main: "droite", cote: "gauche" },
  { main: "gauche", cote: "droite" },
  { main: "droite", cote: "droite" },
];

/** (Cas 4, lot C1, étape 2) Baies d'un mur : tableau modifiable (maquette c1-etape-2b-baie-plan.png). */
function TableauBaies({ w, separateur, lecture, actions }: { w: NonNullable<ReturnType<typeof murDeOccurrence>>; separateur: "." | ","; lecture: boolean; actions: ActionsInfoEntite }) {
  const baies = [...(w.baies ?? [])].sort((a, b) => a.distance - b.distance);
  if (!baies.length || !actions.baie) return null;
  const changer = (b: BaieMur, c: Partial<SaisieBaie> | null) => actions.baie!(w.id, b.id, c);
  const cote = (c: BaieMur["cote"]) => t(c === "gauche" ? "planche.baie.ouverture.interieur" : "planche.baie.ouverture.exterieur");
  return (
    <table className="planche-baies" data-planche-baies>
      <thead>
        <tr>
          <th>{t("planche.baie.colonne.baie")}</th>
          <th>{t("planche.baie.colonne.repere")}</th>
          <th>{t("planche.baie.genre")}</th>
          <th>{t("planche.baie.colonne.distance")}</th>
          <th>{t("planche.baie.largeur")}</th>
          <th>{t("planche.baie.hauteur")}</th>
          <th>{t("planche.baie.allege")}</th>
          <th>{t("planche.baie.vantaux")}</th>
          <th>{t("planche.baie.colonne.ouverture")}</th>
          <th />
        </tr>
      </thead>
      <tbody>
        {baies.map((b) => (
          <tr key={b.id} data-planche-baie={b.id}>
            <td translate="no">{b.id}</td>
            <td>
              <ChampRepereBaie valeur={b.repere ?? ""} lecture={lecture} libelle={`${b.id} · ${t("planche.baie.colonne.repere")}`} onValeur={(v) => changer(b, { repere: v })} />
            </td>
            <td>
              <select value={b.genre} disabled={lecture} aria-label={t("planche.baie.genre")} onChange={(e) => changer(b, { genre: e.target.value as BaieMur["genre"] })} data-planche-baie-cellule="genre">
                {GENRES_BAIE.map((g) => (
                  <option key={g} value={g}>{t(`planche.baie.genre.${g}`)}</option>
                ))}
              </select>
            </td>
            {(["distance", "largeur", "hauteur", "allege"] as const).map((k) => (
              <td key={k}>
                <ChampBaie valeur={b[k]} separateur={separateur} lecture={lecture} libelle={`${b.id} · ${t(k === "distance" ? "planche.baie.colonne.distance" : `planche.baie.${k}`)}`} onValeur={(v) => changer(b, { [k]: v })} cle={k} />
              </td>
            ))}
            <td>
              {b.genre === "ouverture" ? "—" : (
                <select value={b.vantaux} disabled={lecture} aria-label={t("planche.baie.vantaux")} onChange={(e) => changer(b, { vantaux: e.target.value === "2" ? 2 : 1 })} data-planche-baie-cellule="vantaux">
                  <option value="1">1</option>
                  <option value="2">2</option>
                </select>
              )}
            </td>
            <td>
              {b.genre === "ouverture" ? "—" : b.vantaux === 2 ? (
                <select value={b.cote} disabled={lecture} aria-label={t("planche.baie.colonne.ouverture")} onChange={(e) => changer(b, { cote: e.target.value === "droite" ? "droite" : "gauche" })} data-planche-baie-cellule="ouverture">
                  {(["gauche", "droite"] as const).map((c) => (
                    <option key={c} value={c}>{cote(c)}</option>
                  ))}
                </select>
              ) : (
                <select value={`${b.main}:${b.cote}`} disabled={lecture} aria-label={t("planche.baie.colonne.ouverture")} onChange={(e) => { const [main, c] = e.target.value.split(":") as [BaieMur["main"], BaieMur["cote"]]; changer(b, { main, cote: c }); }} data-planche-baie-cellule="ouverture">
                  {OUVERTURES.map((o) => (
                    <option key={`${o.main}:${o.cote}`} value={`${o.main}:${o.cote}`}>{`${t(`planche.baie.main.${o.main}`)}, ${cote(o.cote)}`}</option>
                  ))}
                </select>
              )}
            </td>
            <td>
              <button type="button" disabled={lecture} aria-label={t("planche.baie.retirer", { baie: b.id })} title={t("planche.baie.retirer", { baie: b.id })} onClick={() => changer(b, null)} data-planche-baie-retirer={b.id}>
                <IconeSandbox nom="fermer" />
              </button>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Texte des couches d'un mur, tel qu'il se saisit (« enduit 0,02 ; brique 0,20 »). */
const texteCouches = (couches: readonly { readonly nom: string | null; readonly epaisseur: number }[] | undefined, separateur: "." | ","): string =>
  (couches ?? []).map((c) => `${c.nom ? `${c.nom} ` : ""}${String(Math.round(c.epaisseur * 1e5) / 1e5).replace(".", separateur)}`).join(" ; ");

/** Niveau, puis altitudes : « Étage 1 · de +3,00 à +5,80 ». */
function ResumeNiveau({ nom, altitudes }: { nom: string | undefined; altitudes: string | null }) {
  return <>{nom ? nomSaisi(nom) : <span>{t("planche.info.sans-niveau")}</span>}{altitudes && <span>{` · ${altitudes}`}</span>}</>;
}

/** Nom saisi par la personne, cité dans un résumé : jamais traduit. */
const nomSaisi = (nom: string) => <span className="est-abregeable" translate="no">{nom}</span>;

/** Nom du type commun aux murs, « Sans type » ou « Multiple ». */
function typeDesMurs(modele: Modele, murs: readonly Mur[]): ReactNode {
  const noms = new Set(murs.map((w) => (w.type ? modele.annotations?.typesMurs?.[w.type]?.nom : undefined) ?? ""));
  const [nom] = noms;
  return noms.size > 1 ? t("planche.info.multiple") : nom ? nomSaisi(nom) : majuscule(t("planche.types-murs.sans-type"));
}

/**
 * (Cas 4, suite C1, point 2 : D4-F5-123, maquette `c1-suite-2b-remplacer-type.png`) Type d'un ou plusieurs murs et
 * « Remplacer le type… » : nouveau type choisi, ce qui est gardé, épaisseur avant → après, puis Remplacer en un pas.
 */
export function TypeDesMurs({ modele, murs, separateur, lecture, actions }: { modele: Modele; murs: readonly Mur[]; separateur: "." | ","; lecture: boolean; actions: ActionsInfoEntite }) {
  const types = typesMursTries(modele);
  const [ouvert, setOuvert] = useState(false);
  const [choix, setChoix] = useState("");
  if (murs.length === 0) return null;
  const m = (v: number) => v.toFixed(2).replace(".", separateur);
  const actuel = typeDesMurs(modele, murs);
  const cible = types.find((x) => x.id === choix) ?? types.find((x) => murs.some((w) => w.type !== x.id)) ?? null;
  const baies = murs.flatMap((w) => (w.baies ?? []).map((b) => b.id));
  const references = new Set(murs.map((w) => w.reference));
  const fige = lecture || !actions.murType || types.length === 0;
  const remplacer = () => {
    if (!cible || !actions.murType) return;
    if (actions.murType(murs.map((w) => w.id), cible.id)) setOuvert(false);
  };
  const epaisseursAvant = [...new Set(murs.map((w) => m(w.epaisseur)))].join(" / ");
  return (
    <>
      <dt>{t("planche.types-murs.type")}</dt>
      <dd className="planche-info-large">
        <span className="planche-type-mur-actuel" data-planche-info-mur-type={murs.length === 1 ? (murs[0]!.type ?? "") : ""}>{actuel}</span>{" "}
        <button type="button" disabled={fige} title={types.length === 0 ? t("planche.types-murs.motif.aucun") : undefined} aria-expanded={ouvert} onClick={() => setOuvert(!ouvert)} data-planche-info-mur-remplacer>
          {t("planche.types-murs.remplacer")}
        </button>
        {ouvert && cible && (
          <div className="planche-remplacer-type" data-planche-remplacer-type={murs.length}>
            <b>{murs.length === 1 ? t("planche.types-murs.remplacer.titre.un") : t("planche.types-murs.remplacer.titre", { nombre: String(murs.length) })}</b>
            <label className="planche-elevations-ligne">
              <span>{t("planche.types-murs.nouveau-type")}</span>
              <select value={cible.id} disabled={lecture} onChange={(e) => setChoix(e.target.value)} data-planche-remplacer-type-choix>
                {types.map((x) => (
                  <option key={x.id} value={x.id} translate="no">{t("planche.types-murs.option", { nom: x.nom, epaisseur: m(epaisseurType(x)), couches: String(x.couches.length) })}</option>
                ))}
              </select>
            </label>
            <table className="planche-info-tableau">
              <thead><tr><th>{t("planche.types-murs.garde")}</th><th /></tr></thead>
              <tbody>
                <tr><td>{t("planche.types-murs.garde.axe", { reference: references.size === 1 ? t(`planche.option.mur.reference.${[...references][0]!}`) : t("planche.info.multiple") })}</td><td className="planche-remplacer-oui">{t("planche.types-murs.oui")}</td></tr>
                <tr><td>{baies.length ? t("planche.types-murs.garde.baies", { baies: baies.join(", ") }) : t("planche.types-murs.garde.baies.aucune")}</td><td className="planche-remplacer-oui">{t("planche.types-murs.oui")}</td></tr>
                <tr><td>{t("planche.types-murs.garde.raccords")}</td><td className="planche-remplacer-oui">{t("planche.types-murs.recalcules")}</td></tr>
                <tr><td>{t("planche.types-murs.garde.niveau")}</td><td className="planche-remplacer-oui">{t("planche.types-murs.oui")}</td></tr>
              </tbody>
            </table>
            <p data-planche-remplacer-type-epaisseur={epaisseurType(cible)}>{t("planche.types-murs.apercu", { avant: epaisseursAvant, apres: m(epaisseurType(cible)) })}</p>
            <button type="button" className="est-principal" disabled={lecture} onClick={remplacer} data-planche-remplacer-type-valider>{t("planche.types-murs.remplacer.valider")}</button>{" "}
            <button type="button" onClick={() => setOuvert(false)} data-planche-remplacer-type-annuler>{t("planche.types-murs.annuler")}</button>
            <p className="planche-info-note">{t("planche.types-murs.remplacer.note")}</p>
          </div>
        )}
      </dd>
    </>
  );
}

/**
 * (Cas 4, étape 4 ; lot C1, étape 7 : D4-F5-027, maquette `c1-etape-7b-couches.png`) Mur à épaisseur : paramètres, couches
 * (modifiables), longueur d'axe, jonctions recalculées et jonctions non résolues avec leur lieu.
 */
function InfoMur({ modele, occurrence, separateur, lecture, actions }: { modele: Modele; occurrence: Id; separateur: "." | ","; lecture: boolean; actions: ActionsInfoEntite }) {
  const w = murDeOccurrence(modele, occurrence);
  const [couches, setCouches] = useState(texteCouches(w?.couches, separateur));
  useEffect(() => setCouches(texteCouches(w?.couches, separateur)), [w?.id, w?.couches, separateur]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!w) return null;
  const m = (v: number) => `${v.toFixed(2).replace(".", separateur)} m`;
  const j = jonctionsDuMur(modele, w);
  // Verrouillé n'est pas « modifié à la main » : la fiche dit ce qui le retient.
  const verrou = motifMurVerrouille(modele, w.id);
  const intact = murIntact(modele, w) && !verrou;
  const fige = lecture || !intact || !actions.murCouches;
  const validerCouches = () => {
    if (couches !== texteCouches(w.couches, separateur)) actions.murCouches?.(w.id, couches);
  };
  const xy = (v: number) => v.toFixed(2).replace(".", separateur);
  const base = baseDesBaies(modele, w);
  return (
    <SectionInfo nom="mur" titre={t("planche.info.mur")} alerte={!intact || j.nonResolues.length > 0} resume={<>{typeDesMurs(modele, [w])}<span>{` · ${m(w.epaisseur)} · ${tn("planche.info.resume.baies", w.baies?.length ?? 0)}`}</span></>}>
      <dd data-planche-info-mur={intact ? "intact" : verrou ? "verrouille" : "modifie"}>{intact ? "" : verrou ?? t("planche.info.mur.modifie")}</dd>
      <TypeDesMurs modele={modele} murs={[w]} separateur={separateur} lecture={lecture} actions={actions} />
      <dt>{t("planche.mur.epaisseur")}</dt>
      <dd data-planche-info-mur-epaisseur={w.epaisseur}>{w.couches?.length ? t("planche.info.mur.epaisseur.lue", { epaisseur: m(w.epaisseur) }) : m(w.epaisseur)}</dd>
      <dt>{t("planche.mur.couches")}</dt>
      <dd className="planche-info-large">
        {(w.couches?.length ?? 0) > 0 && (
          <table className="planche-info-tableau" data-planche-info-mur-couches={w.couches!.length}>
            <thead><tr><th>{t("planche.info.mur.couche")}</th><th>{t("planche.mur.epaisseur")}</th><th>{t("planche.types-murs.matiere")}</th></tr></thead>
            <tbody>
              {w.couches!.map((c, k) => {
                // (F12, lot 1d) Matière de la couche, montrée ici ; elle se choisit dans Types de murs.
                const mat = c.materiau ? modele.annotations?.materiaux[c.materiau] : undefined;
                return (
                  <tr key={k}>
                    <td>{c.nom ?? t("planche.info.mur.couche.n", { n: String(k + 1) })}</td>
                    <td>{m(c.epaisseur)}</td>
                    <td data-planche-info-mur-couche-matiere={c.materiau ?? ""}>
                      {mat ? (
                        <>
                          <span className={mat.texture ? "planche-pastille est-texturee" : "planche-pastille"} style={fondVignette(modele, mat)} aria-hidden="true" /> <span translate="no">{mat.nom}</span>
                        </>
                      ) : (
                        t("planche.types-murs.matiere.aucune")
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
        <input value={couches} disabled={fige} placeholder={t("planche.mur.couches.aide")} aria-label={t("planche.mur.couches")} onChange={(e) => setCouches(e.target.value)} onBlur={validerCouches} onKeyDown={(e) => { e.stopPropagation(); if (e.key === "Enter") validerCouches(); }} data-planche-info-mur-couches-saisie />
        <p className="planche-info-note">{t("planche.info.mur.couches.note")}</p>
      </dd>
      <dt>{t("planche.mur.hauteur")}</dt>
      <dd>{m(w.hauteur)}</dd>
      <dt>{t("planche.mur.reference")}</dt>
      <dd>{t(`planche.option.mur.reference.${w.reference}`)}</dd>
      <dt>{t("planche.info.mur.longueur")}</dt>
      <dd>
        {/* La valeur seule porte la marque : le bouton Scinder ne se lit pas avec la longueur. */}
        <span data-planche-info-mur-longueur={longueurAxe(w)}>{m(longueurAxe(w))}</span>{" "}
        {actions.murScinder && !w.ferme && (
          <button type="button" disabled={lecture} onClick={() => actions.murScinder?.(w.id)} data-planche-info-mur-scinder>
            {t("planche.scinder-mur.info")}
          </button>
        )}
      </dd>
      <dt>{t("planche.info.mur.jonctions")}</dt>
      <dd data-planche-info-mur-jonctions={`${j.angle}/${j.te}/${j.croix}`}>{t("planche.info.mur.jonctions.valeur", { angle: String(j.angle), te: String(j.te), croix: String(j.croix) })}</dd>
      {j.nonResolues.length > 0 && (
        <>
          <dt>{t("planche.info.mur.non-resolues")}</dt>
          <dd className="planche-info-alerte" data-planche-info-mur-non-resolues={j.nonResolues.length}>
            {j.nonResolues.map((l, k) => (
              <span key={k} data-planche-info-mur-non-resolue={l.jonction}>{t(`planche.info.mur.non-resolue.${l.jonction === "noeud" ? "noeud" : "couches"}`, { x: xy(l.x), y: xy(l.y) })}</span>
            ))}
          </dd>
        </>
      )}
      <dt>{t("planche.info.mur.baies")}</dt>
      <dd data-planche-info-mur-baies={w.baies?.length ?? 0}>{String(w.baies?.length ?? 0)}</dd>
      <dt>{t("planche.info.mur.allege")}</dt>
      <dd data-planche-info-mur-allege={base.depuis}>{base.depuis === "fini" ? t("planche.info.mur.allege.fini", { altitude: texteAltitude(base.z, separateur) }) : t("planche.info.mur.allege.pied")}</dd>
      {(w.baies?.length ?? 0) > 0 && (
        <dd className="planche-info-large">
          <TableauBaies w={w} separateur={separateur} lecture={lecture} actions={actions} />
          <p className="planche-info-note">{t("planche.baie.note")}</p>
        </dd>
      )}
    </SectionInfo>
  );
}

/** Liste fermée des classes (IP-4c : volée, palier et rampe en un groupe, leur code IFC sous le champ). `null` : plusieurs classes. */
function ChoixClasseIfc({ choix, fige, choisir }: { choix: string | null; fige: boolean; choisir: (classe: string) => void }) {
  const circulation = CLASSES_IFC_CIRCULATION as readonly string[];
  const option = (c: string) => <option key={c} value={c}>{t(`planche.bim.classe.${c}` as CleMessage)}</option>;
  return (
    <>
      <select value={choix ?? "plusieurs"} disabled={fige} aria-label={t("planche.bim.classe")} onChange={(e) => choisir(e.target.value)} onKeyDown={(e) => e.stopPropagation()} data-planche-info-bim-choix>
        {choix === null && <option disabled value="plusieurs">{t("planche.info.multiple")}</option>}
        {choix !== null && !(CLASSES_IFC_CHOISIES as readonly string[]).includes(choix) && <option disabled value={choix}>{choix}</option>}
        {CLASSES_IFC_CHOISIES.filter((c) => !circulation.includes(c)).map(option)}
        <optgroup label={t("planche.bim.classe.circulation")}>{circulation.map(option)}</optgroup>
      </select>
      {choix !== null && circulation.includes(choix) && <small className="planche-info-note" translate="no" data-planche-info-bim-code>{choix.replace(".", ", ")}</small>}
      <p className="planche-info-note" data-planche-info-bim-outils>{t("planche.bim.classe.outils")}</p>
    </>
  );
}

/** Rubrique BIM pliée par défaut ; la commande « Classer » la déplie et va à la liste des classes. */
function BlocBim({ origine, modifiable, resume, children }: { origine: string; modifiable: boolean; resume: ReactNode; children: ReactNode }) {
  return (
    <SectionInfo nom="bim" titre={t("planche.bim.titre")} icone={<IconeSandbox nom="classerIfc" />} raccourci={modifiable && COMMANDE_CLASSER_IFC ? afficherRaccourci(COMMANDE_CLASSER_IFC) : undefined} resume={resume} donnees={{ "data-planche-info-bim": origine }}>
      {children}
    </SectionInfo>
  );
}

/** Nom affiché d'une extension installée, posé par la Planche ; null si elle n'est pas installée. */
export type NomExtension = (id: string) => string | null;

/** Nom de la classe en clair, son code entre parenthèses ; le code seul pour une classe importée, qui est une donnée. */
function NomClasseBim({ r }: { r: Pick<RubriqueBim, "classe" | "predefini" | "origine"> }) {
  const code = r.predefini ? `${r.classe}, ${r.predefini}` : r.classe;
  const cle: CleMessage | null = classeAuChoix(r.origine) ? (`planche.bim.classe.${choixClasseIfc(r)}` as CleMessage)
    : r.origine === "mur" || r.origine === "dalle" || r.origine === "toiture" || r.origine === "escalier" ? `planche.metre-classe.genre.${r.origine}` : null;
  if (!cle) return <span translate="no">{code}</span>;
  const nom = t(cle);
  return nom.includes(r.classe) ? <>{nom}</> : <>{nom} (<span translate="no">{code}</span>)</>;
}

/** Une ligne : classe, codes de classification, nombre de propriétés ; ce qui manque n'est pas écrit. */
function ResumeBim({ r }: { r: RubriqueBim }) {
  const nombre = r.proprietes.reduce((s, j) => s + j.proprietes.length, 0);
  return (
    <span className="est-abregeable">
      <NomClasseBim r={r} />
      {r.classifications.map((c) => <Fragment key={c.table}> · <span translate="no">{c.code}</span></Fragment>)}
      {nombre > 0 && ` · ${tn("planche.bim.nombre-proprietes", nombre)}`}
    </span>
  );
}

/** (IP-4c) Rubrique BIM de plusieurs objets : une classe pour tous, en un pas ; ceux à classe fixe sont comptés, pas touchés. */
function InfoBimPlusieurs({ modele, ids, lecture, actions }: { modele: Modele; ids: readonly Id[]; lecture: boolean; actions: ActionsInfoEntite }) {
  const s = useMemo(() => selectionAClasser(modele, ids), [modele, ids]);
  if (s.modifiables.length + s.fixes < 2) return null;
  return (
    <BlocBim origine="plusieurs" modifiable={s.modifiables.length > 0} resume={s.classes.length > 2 ? t("planche.bim.classes-differentes", { nombre: String(s.classes.length) }) : s.classes.map((x, i) => <span key={choixClasseIfc(x)}><NomClasseBim r={x} />{s.classes.length > 1 && t("planche.bim.classe-compte", { nombre: String(x.nombre) })}{i < s.classes.length - 1 && " · "}</span>)}>
      {s.modifiables.length > 0 && (
        <>
          <dt>{t("planche.bim.classe")}</dt>
          <dd><ChoixClasseIfc choix={s.choix} fige={lecture || !actions.classerPlusieursIfc} choisir={(c) => actions.classerPlusieursIfc?.(ids, c)} /></dd>
          <dd className="planche-info-large planche-info-note" data-planche-info-bim-ensemble={s.modifiables.length}>{t("planche.bim.ensemble", { nombre: String(s.modifiables.length) })}</dd>
          {s.liees > 0 && <dd className="planche-info-large planche-info-note" data-planche-info-bim-liees={s.liees}>{tn("planche.bim.ensemble.liees", s.liees)}</dd>}
        </>
      )}
      {s.fixes > 0 && <dd className="planche-info-large planche-info-note" data-planche-info-bim-fixes={s.fixes}>{tn("planche.bim.ensemble.fixes", s.fixes)}</dd>}
    </BlocBim>
  );
}

/**
 * (F16, lot 1) Rubrique BIM d'Info entité (maquette f16-lot-1-rubrique-bim) : classe IFC (fixe pour un objet d'architecture
 * ou importé, choisie dans une liste fermée sinon, posée sur la définition), type, GlobalId, puis propriétés, données
 * attachées et baies du mur repliables, en lecture.
 */
function InfoBim({ modele, occurrence, separateur, lecture, actions, nomExtension }: { modele: Modele; occurrence: Id; separateur: "." | ","; lecture: boolean; actions: ActionsInfoEntite; nomExtension?: NomExtension }) {
  const r = rubriqueBim(modele, occurrence);
  const [type, setType] = useState(r?.type ?? "");
  useEffect(() => setType(r?.type ?? ""), [occurrence, r?.type]);
  if (!r) return null;
  const m = (v: number) => v.toFixed(2).replace(".", separateur);
  const fige = lecture || !actions.classerIfc;
  const validerType = () => {
    if (type.trim() !== (r.type ?? "")) actions.classerIfc?.(occurrence, r.modifiable ? choixClasseIfc(r) : "IfcBuildingElementProxy", type);
  };
  return (
    <BlocBim origine={r.origine} modifiable={r.modifiable} resume={<ResumeBim r={r} />}>
      <dt>{t("planche.bim.classe")}</dt>
      <dd data-planche-info-bim-classe={r.classe}>
        {r.modifiable ? (
          <ChoixClasseIfc choix={choixClasseIfc(r)} fige={fige} choisir={(c) => actions.classerIfc?.(occurrence, c, type)} />
        ) : (
          <>
            <span translate="no">{r.predefini ? `${r.classe}, ${r.predefini}` : r.classe}</span> <span className="planche-info-note">{t(`planche.bim.fixe.${r.origine as "mur" | "dalle" | "toiture" | "escalier" | "importee"}`)}</span>
          </>
        )}
      </dd>
      {r.origine === "choisie" && r.classe === "IfcStairFlight" && (
        <>
          <dd className="planche-info-large planche-info-note" data-planche-info-bim-volee>{t("planche.bim.volee.note")}</dd>
          <dt>{t("planche.bim.volee.contremarches")}</dt>
          <dd>{t("planche.bim.volee.non-evalue")}</dd>
          <dt>{t("planche.bim.volee.giron")}</dt>
          <dd>{t("planche.bim.volee.non-evalue")}</dd>
        </>
      )}
      {r.modifiable ? (
        <>
          <dt>{t("planche.bim.type")}</dt>
          <dd>
            <input value={type} disabled={fige} placeholder={t("planche.bim.type.aide")} aria-label={t("planche.bim.type")} maxLength={64} onChange={(e) => setType(e.target.value)} onBlur={validerType} onKeyDown={(e) => { e.stopPropagation(); if (e.key === "Enter") validerType(); }} data-planche-info-bim-type />
          </dd>
        </>
      ) : r.type ? (
        <>
          <dt>{t("planche.bim.type")}</dt>
          <dd translate="no" data-planche-info-bim-type-lu>{r.type}</dd>
        </>
      ) : (
        r.typeMur && (
          <>
            <dt>{t("planche.bim.type-ifc")}</dt>
            <dd data-planche-info-bim-type-mur>{t("planche.bim.type-mur", { nom: r.typeMur })}</dd>
          </>
        )
      )}
      <ClassificationBim r={r} occurrence={occurrence} fige={lecture || !actions.classerCode} actions={actions} />
      <dt>{t("planche.bim.global-id")}</dt>
      <dd>
        <code translate="no" data-planche-info-bim-global-id>{r.globalId}</code>
      </dd>
      {r.videsNonPerces > 0 && <dd className="planche-info-large planche-info-avis" data-planche-info-bim-vides={r.videsNonPerces}><IconeSandbox nom="constatAttention" /> {t("planche.bim.vides", { nombre: String(r.videsNonPerces) })}</dd>}
      {r.enPartie && <dd className="planche-info-large planche-info-avis" data-planche-info-bim-en-partie><IconeSandbox nom="constatAttention" /> {t("planche.bim.en-partie")}</dd>}
      {r.modifiable && r.occurrences > 1 && <dd className="planche-info-large planche-info-note" data-planche-info-bim-composant={r.occurrences}>{t("planche.bim.composant", { nombre: String(r.occurrences) })}</dd>}
      <dd className="planche-info-large">
        <ProprietesBim r={r} occurrence={occurrence} separateur={separateur} fige={lecture || !actions.proprieteIfc} actions={actions} />
        <DonneesBim r={r} separateur={separateur} nomExtension={nomExtension} />
        {r.baies.length > 0 && (
          <div data-planche-info-bim-baies={r.baies.length}>
            <PliableInfo nom="bim-baies" titre={t("planche.bim.baies")} resume={<span className="est-abregeable" translate="no">{r.baies.map((b) => b.repere).join(", ")}</span>}>
            <table className="planche-info-tableau">
              <tbody>
                {r.baies.map((b) => (
                  <tr key={b.repere}><td translate="no">{b.repere}</td><td>{t("planche.bim.baie", { classe: b.classe, largeur: m(b.largeur), hauteur: m(b.hauteur) })}</td></tr>
                ))}
              </tbody>
            </table>
            </PliableInfo>
          </div>
        )}
      </dd>
    </BlocBim>
  );
}

/** (F16, lot 2) Valeur affichée d'une propriété : non évaluée, Oui / Non, longueur en mètres, nombre au séparateur choisi. */
function texteProprieteBim(p: ProprieteIfc, separateur: "." | ","): string {
  if (p.valeur === null) return t("planche.bim.non-evaluee");
  if (typeof p.valeur === "boolean") return t(p.valeur ? "planche.bim.oui" : "planche.bim.non");
  if (typeof p.valeur === "number") return p.genre === "longueur" ? `${p.valeur.toFixed(3).replace(".", separateur)} m` : String(p.valeur).replace(".", separateur);
  return p.valeur;
}

/** Valeur d'une donnée d'extension, en lecture. */
const texteDonneeBim = (v: unknown, separateur: "." | ","): string => (v === null ? t("planche.bim.non-evaluee") : typeof v === "number" ? String(v).replace(".", separateur) : typeof v === "boolean" ? t(v ? "planche.bim.oui" : "planche.bim.non") : typeof v === "string" ? v : JSON.stringify(v));

/**
 * (F16, lot 2) Propriétés de la rubrique BIM (maquette f16-lot-2-proprietes) : jeux saisis ou lus à l'import, ligne
 * d'ajout (jeu choisi ou tapé, nom, valeur, genre), croix de retrait ; les jeux vont sur le composant.
 */
/**
 * (F16, lot 4, maquette f16-lot-4b-classer) Ligne Classification : codes posés (un par table, retrait) et recherche par
 * code ou libellé dans les tables rangées en base. Le code choisi est copié sur le composant (table, édition, source,
 * code, libellé). Sans table : renvoi à la page d'administration.
 */
function ClassificationBim({ r, occurrence, fige, actions }: { r: RubriqueBim; occurrence: Id; fige: boolean; actions: ActionsInfoEntite }) {
  const [texte, setTexte] = useState("");
  const [trouve, setTrouve] = useState<RechercheClassification | null | "erreur">(null);
  useEffect(() => {
    setTexte("");
    setTrouve(null);
  }, [occurrence]);
  // Fonction stable (module du client) : la recherche ne repart qu'au changement du texte.
  const chercher = actions.chercherClassification;
  useEffect(() => {
    if (fige || !chercher) return;
    let vivant = true;
    const minuterie = setTimeout(() => {
      void chercher(texte).then((x) => {
        if (vivant) setTrouve(x ?? "erreur");
      });
    }, texte.trim() ? 250 : 0);
    return () => {
      vivant = false;
      clearTimeout(minuterie);
    };
  }, [texte, fige, chercher]);
  const resultats = trouve && trouve !== "erreur" ? trouve.resultats : [];
  const groupes = new Map<string, typeof resultats>();
  for (const c of resultats) {
    const cle = `${c.table} ${c.edition}`;
    groupes.set(cle, [...(groupes.get(cle) ?? []), c]);
  }
  const choisir = (c: ClassificationObjet) => {
    actions.classerCode?.(occurrence, { table: c.table, edition: c.edition, source: c.source, code: c.code, libelle: c.libelle });
    setTexte("");
  };
  return (
    <>
      <dt>{t("planche.bim.classification")}</dt>
      <dd data-planche-info-bim-classification={r.classifications.length}>
        {r.classifications.length === 0 && fige && <span className="planche-info-note">{t("planche.bim.aucune")}</span>}
        {r.classifications.map((c) => (
          <span key={`${c.table}|${c.edition}`} className="planche-info-code" data-planche-info-bim-code={c.code}>
            <span translate="no">{c.table} {c.edition} · <b>{c.code}</b> {c.libelle}</span>
            {!fige && (
              <button type="button" className="planche-info-retirer" aria-label={t("planche.bim.classification.retirer", { code: c.code })} title={t("planche.bim.classification.retirer", { code: c.code })} onClick={() => actions.retirerCode?.(occurrence, c.table)} data-planche-info-bim-code-retirer={c.code}>
                <IconeSandbox nom="fermer" />
              </button>
            )}
          </span>
        ))}
        {!fige && (
          <>
            <input type="search" value={texte} maxLength={100} placeholder={t("planche.bim.classification.chercher")} aria-label={t("planche.bim.classification.chercher")} onChange={(e) => setTexte(e.target.value)} onKeyDown={(e) => e.stopPropagation()} data-planche-info-bim-classification-chercher />
            {trouve === "erreur" && <span className="planche-info-note" role="alert">{t("planche.bim.classification.erreur")}</span>}
            {trouve && trouve !== "erreur" && trouve.tables === 0 && <span className="planche-info-note" data-planche-info-bim-classification-sans-table>{t("planche.bim.classification.sans-table")}</span>}
            {trouve && trouve !== "erreur" && trouve.tables > 0 && texte.trim() !== "" && resultats.length === 0 && <span className="planche-info-note">{t("planche.bim.classification.aucun")}</span>}
            {texte.trim() !== "" && groupes.size > 0 && (
              <div className="planche-info-codes" role="listbox" aria-label={t("planche.bim.classification")} data-planche-info-bim-classification-resultats={resultats.length}>
                {[...groupes].map(([cle, cs]) => {
                  const profond = Math.max(...cs.map((c) => c.niveau));
                  return (
                    <div key={cle} role="group" aria-label={cle}>
                      <div className="planche-info-codes-tete">{tn("planche.bim.classification.resultats", cs.length, { table: cle })}</div>
                      {cs.map((c) => (
                        <button key={c.code} type="button" role="option" aria-selected={false} className="planche-info-codes-choix" onClick={() => choisir(c)} data-planche-info-bim-classification-choix={c.code}>
                          <span translate="no">{c.code} · {c.libelle}</span>
                          {c.niveau < profond && <> {t("planche.bim.classification.niveau", { niveau: String(c.niveau) })}</>}
                        </button>
                      ))}
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}
      </dd>
      {!fige && <dd className="planche-info-large planche-info-note" data-planche-info-bim-classification-note>{tn("planche.bim.classification.note", r.occurrences)}</dd>}
    </>
  );
}

function ProprietesBim({ r, occurrence, separateur, fige, actions }: { r: RubriqueBim; occurrence: Id; separateur: "." | ","; fige: boolean; actions: ActionsInfoEntite }) {
  const [jeu, setJeu] = useState(r.proprietes[0]?.nom ?? "");
  const [nom, setNom] = useState("");
  const [valeur, setValeur] = useState("");
  const [genre, setGenre] = useState<GenreProprieteIfc>("texte");
  useEffect(() => {
    setJeu(r.proprietes[0]?.nom ?? "");
    setNom("");
    setValeur("");
  }, [occurrence]);
  const nombre = r.proprietes.reduce((s, j) => s + j.proprietes.length, 0);
  const valeurLue = lireValeurPropriete(valeur, genre).ok;
  const possible = !fige && jeu.trim() !== "" && nom.trim() !== "" && valeurLue;
  const ajouter = () => {
    if (!possible) return;
    actions.proprieteIfc?.(occurrence, { jeu, nom, valeur, genre });
    setNom("");
    setValeur("");
  };
  const arreter = (e: { stopPropagation(): void; key?: string }) => {
    e.stopPropagation();
    if (e.key === "Enter") ajouter();
  };
  const liste = `planche-info-bim-jeux-${occurrence}`;
  return (
    <div data-planche-info-bim-proprietes={r.proprietes.length}>
      <PliableInfo nom="bim-proprietes" titre={t("planche.bim.proprietes")} resume={<span className="est-abregeable">{r.proprietes.length === 0 ? majuscule(t("planche.bim.aucune")) : `${tn("planche.bim.nombre-jeux", r.proprietes.length)}, ${tn("planche.bim.nombre-proprietes", nombre)}`}</span>}>
      {r.proprietes.map((j) => (
        <table key={j.nom} className="planche-info-tableau planche-info-bim-jeu" data-planche-info-bim-jeu={j.nom}>
          <thead>
            <tr>
              <th colSpan={3} translate="no">{j.nom}</th>
              <th className="planche-info-bim-origine">
                <small data-planche-info-bim-origine={j.importe ? "importe" : "saisi"}>{t(j.importe ? "planche.bim.importe" : "planche.bim.saisi")}</small>
              </th>
            </tr>
            <tr>
              <th>{t("planche.bim.nom")}</th>
              <th>{t("planche.bim.valeur")}</th>
              <th>{t("planche.bim.genre")}</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {j.proprietes.map((p) => (
              <tr key={p.nom} data-planche-info-bim-propriete={p.nom}>
                <td translate="no">{p.nom}</td>
                <td translate="no" className={p.valeur === null ? "planche-info-bim-non-evaluee" : undefined} data-planche-info-bim-valeur={p.valeur === null ? "" : String(p.valeur)}>
                  {texteProprieteBim(p, separateur)}
                </td>
                <td>{t(`planche.bim.genre.${p.genre}` as CleMessage)}</td>
                <td>
                  {!fige && (
                    <button type="button" className="planche-info-retirer" aria-label={t("planche.bim.retirer", { nom: p.nom })} title={t("planche.bim.retirer", { nom: p.nom })} onClick={() => actions.retirerProprieteIfc?.(occurrence, j.nom, p.nom)} data-planche-info-bim-retirer={p.nom}>
                      <IconeSandbox nom="fermer" />
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ))}
      {!fige && (
        <>
          <div className="planche-info-bim-ajout" data-planche-info-bim-ajout="">
            <input list={liste} value={jeu} maxLength={64} placeholder={t("planche.bim.jeu")} aria-label={t("planche.bim.jeu")} onChange={(e) => setJeu(e.target.value)} onKeyDown={arreter} data-planche-info-bim-ajout-jeu />
            <datalist id={liste}>
              {r.proprietes.map((j) => (
                <option key={j.nom} value={j.nom} />
              ))}
            </datalist>
            <input value={nom} maxLength={64} placeholder={t("planche.bim.nom")} aria-label={t("planche.bim.nom")} onChange={(e) => setNom(e.target.value)} onKeyDown={arreter} data-planche-info-bim-ajout-nom />
            <input value={valeur} placeholder={t("planche.bim.valeur.aide")} aria-label={t("planche.bim.valeur")} aria-invalid={!valeurLue} onChange={(e) => setValeur(e.target.value)} onKeyDown={arreter} data-planche-info-bim-ajout-valeur />
            <select value={genre} aria-label={t("planche.bim.genre")} onChange={(e) => setGenre(e.target.value as GenreProprieteIfc)} onKeyDown={(e) => e.stopPropagation()} data-planche-info-bim-ajout-genre>
              {GENRES_PROPRIETE_IFC.map((g) => (
                <option key={g} value={g}>{t(`planche.bim.genre-choix.${g}` as CleMessage)}</option>
              ))}
            </select>
            <button type="button" className="bouton-principal" disabled={!possible} onClick={ajouter} data-planche-info-bim-ajouter>
              {t("planche.bim.ajouter")}
            </button>
          </div>
          <p className="planche-info-note" data-planche-info-bim-ajout-note="">{r.occurrences > 1 ? t("planche.bim.note-composant", { nombre: String(r.occurrences) }) : t("planche.bim.note-jeu")}</p>
        </>
      )}
      </PliableInfo>
    </div>
  );
}

/** (F16, lot 2) Données attachées par les extensions : en lecture, écrites dans l'IFC en jeu « Fadi_<extension> ». */
function DonneesBim({ r, separateur, nomExtension }: { r: RubriqueBim; separateur: "." | ","; nomExtension?: NomExtension }) {
  return (
    <div data-planche-info-bim-donnees={r.donnees.length}>
      <PliableInfo nom="bim-donnees" titre={t("planche.bim.donnees")} resume={<span className="est-abregeable">{r.donnees.length === 0 ? majuscule(t("planche.bim.aucune")) : tn("planche.bim.jeux", r.donnees.length, { liste: r.donnees.map((d) => `${nomExtension?.(d.extension) ?? t("planche.bim.donnees.absente", { extension: d.extension })} (${d.valeurs.length})`).join(", ") })}</span>}>
      {r.donnees.map((d) => (
        <div key={d.extension} data-planche-info-bim-extension={d.extension}>
          <table className="planche-info-tableau planche-info-bim-donnees">
            <tbody>
              {d.valeurs.map(([k, v]) => (
                <tr key={k}>
                  <td translate="no">{k}</td>
                  <td translate="no">{texteDonneeBim(v, separateur)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="planche-info-note">{t("planche.bim.donnees.note", { extension: d.extension })}</p>
        </div>
      ))}
      </PliableInfo>
    </div>
  );
}

/** (Cas 4, lot C1, étape 4a) Dalle reprise de l'Atelier : épaisseur, usage, dessus, surface, trémies (maquette c1-etape-4a). */
function InfoDalle({ modele, occurrence, separateur, lecture, actions }: { modele: Modele; occurrence: Id; separateur: "." | ","; lecture: boolean; actions: ActionsInfoEntite }) {
  const d = dalleDeOccurrence(modele, occurrence);
  const [epaisseur, setEpaisseur] = useState(d ? d.epaisseur.toFixed(2).replace(".", separateur) : "");
  useEffect(() => setEpaisseur(d ? d.epaisseur.toFixed(2).replace(".", separateur) : ""), [d?.epaisseur, separateur]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!d) return null;
  const intacte = dalleIntacte(modele, d);
  const fige = lecture || !intacte || !actions.dalle;
  const valider = () => {
    if (epaisseur !== d.epaisseur.toFixed(2).replace(".", separateur)) actions.dalle?.(d.id, { epaisseur });
  };
  return (
    <SectionInfo nom="dalle" titre={t("planche.info.dalle")} alerte={!intacte} resume={[`${d.epaisseur.toFixed(2).replace(".", separateur)} m`, t(`planche.dalle.usage.${d.usage ?? "aucun"}`), tn("planche.info.resume.tremies", d.tremies.length)].join(" · ")}>
      <dd data-planche-info-dalle={intacte ? "intacte" : "modifiee"}>{intacte ? "" : t("planche.info.dalle.modifiee")}</dd>
      <dt>{t("planche.dalle.epaisseur")}</dt>
      <dd>
        <input value={epaisseur} inputMode="decimal" disabled={fige} aria-label={t("planche.dalle.epaisseur")} onChange={(e) => setEpaisseur(e.target.value)} onBlur={valider} onKeyDown={(e) => { e.stopPropagation(); if (e.key === "Enter") valider(); }} data-planche-info-dalle-epaisseur={d.epaisseur} /> m
      </dd>
      <dt>{t("planche.dalle.usage")}</dt>
      <dd>
        <select value={d.usage ?? ""} disabled={fige} aria-label={t("planche.dalle.usage")} onChange={(e) => actions.dalle?.(d.id, { usage: e.target.value === "" ? null : (e.target.value as UsageDalle) })} data-planche-info-dalle-usage>
          {USAGES_DALLE.map((u) => (
            <option key={u} value={u}>{t(`planche.dalle.usage.${u}`)}</option>
          ))}
          {d.usage === null && <option value="">{t("planche.dalle.usage.aucun")}</option>}
        </select>
      </dd>
      <dt>{t("planche.info.dalle.dessus")}</dt>
      <dd data-planche-info-dalle-decalage={d.decalage}>{d.decalage === 0 ? t("planche.info.dalle.dessus.brut") : t("planche.info.dalle.dessus.decale", { decalage: `${d.decalage > 0 ? "+" : ""}${d.decalage.toFixed(2).replace(".", separateur)}` })}</dd>
      <dt>{t("planche.info.dalle.surface")}</dt>
      <dd data-planche-info-dalle-surface={surfaceDalle(d)}>{`${surfaceDalle(d).toFixed(2).replace(".", separateur)} m²`}</dd>
      <dt>{t("planche.info.dalle.tremies")}</dt>
      <dd data-planche-info-dalle-tremies={d.tremies.length}>
        {d.tremies.length}
        {d.tremies.map((_, k) => (
          <button key={k} type="button" className="planche-info-retirer" disabled={fige} aria-label={t("planche.info.dalle.retirer-tremie", { numero: String(k + 1) })} title={t("planche.info.dalle.retirer-tremie", { numero: String(k + 1) })} onClick={() => actions.dalle?.(d.id, { retirerTremie: k })} data-planche-info-dalle-retirer={k}>
            <IconeSandbox nom="fermer" />
          </button>
        ))}
      </dd>
      <dd className="planche-info-large">
        <p className="planche-info-note">{t("planche.dalle.note")}</p>
        <p className="planche-info-note">{t("planche.dalle.note.niveau")}</p>
      </dd>
    </SectionInfo>
  );
}

/** (F08, lot 0) Changement d'un panneau tel que saisi dans l'Info entité (textes en mm, relus par l'action). */
export type ChangementPanneauSaisi =
  | { readonly genre: "cotes"; readonly cote: "longueur" | "largeur" | "epaisseur"; readonly valeur: string }
  | { readonly genre: "tourner-fil" }
  | { readonly genre: "verrouiller-fil"; readonly verrouille: boolean }
  | { readonly genre: "chant"; readonly cote: CotePanneau; readonly epaisseur: string; readonly matiere?: string };

/** Champ texte validé à la sortie ou par Entrée (valeur de départ resynchronisée quand le modèle change). */
function ChampValide({ valeur, fige, libelle, onValider, ...data }: { valeur: string; fige: boolean; libelle: string; onValider: (v: string) => void; [k: `data-${string}`]: unknown }) {
  const [texte, setTexte] = useState(valeur);
  useEffect(() => setTexte(valeur), [valeur]);
  const valider = () => {
    if (texte !== valeur) onValider(texte);
  };
  return <input value={texte} disabled={fige} aria-label={libelle} onChange={(e) => setTexte(e.target.value)} onBlur={valider} onKeyDown={(e) => { e.stopPropagation(); if (e.key === "Enter") valider(); }} {...data} />;
}

/**
 * (F08, lot 0 ; maquette f08-lot0b) Pièce panneau : dimensions propres en mm, matière et sa source, sens du fil (tourner
 * de 90°, verrouiller), chants par côté, cote finie et cote de débit avec la formule affichée.
 */
function InfoPanneau({ modele, definition, materiau, separateur, lecture, actions }: { modele: Modele; definition: Id; materiau: Id | undefined; separateur: "." | ","; lecture: boolean; actions: ActionsInfoEntite }) {
  const p = modele.definitions[definition]?.panneau;
  if (!p) return null;
  const fige = lecture || !actions.panneau;
  const cotesPilotables = panneauRedimensionnable(modele, definition);
  const mm = (x: number) => (x * 1000).toFixed(1).replace(".", separateur);
  const mat = materiau ? modele.annotations?.materiaux[materiau] : undefined;
  const ajout = ajoutDebitBois(modele.definitions[definition]);
  const debit = { longueur: coteDebit(p).longueur + ajout.longueur, largeur: coteDebit(p).largeur + ajout.largeur };
  const formule = formuleDebit(p, separateur, ajout);
  const changer = (c: ChangementPanneauSaisi) => actions.panneau?.(definition, c);
  const cote = (cle: "longueur" | "largeur" | "epaisseur", libelle: string) => (
    <>
      <dt>{libelle}</dt>
      <dd>
        <ChampValide valeur={mm(p[cle])} fige={fige || !cotesPilotables} libelle={libelle} onValider={(v) => changer({ genre: "cotes", cote: cle, valeur: v })} data-planche-info-panneau-cote={cle} /> mm
      </dd>
    </>
  );
  return (
    <SectionInfo nom="panneau" titre={t("planche.info.panneau")} resume={`${mm(p.longueur)} × ${mm(p.largeur)} × ${mm(p.epaisseur)} mm`}>
      <dd data-planche-info-panneau={definition}>{t("planche.info.panneau.note")}</dd>
      <dt className="planche-info-titre planche-info-large">{t("planche.panneau.dimensions")}</dt>
      {!cotesPilotables && <dd className="planche-info-large">{t("planche.panneau.erreur.geometrie-modifiee")}</dd>}
      {cote("longueur", p.fil === "longueur" ? t("planche.panneau.longueur.fil") : t("planche.panneau.longueur"))}
      {cote("largeur", p.fil === "largeur" ? t("planche.panneau.largeur.fil") : t("planche.panneau.largeur"))}
      {cote("epaisseur", t("planche.panneau.epaisseur"))}
      <dt>{t("planche.panneau.matiere")}</dt>
      <dd data-planche-info-panneau-matiere={materiau ?? ""}>
        {mat ? (
          <>
            <span translate="no">{mat.nom}</span> · {t("planche.panneau.matiere.epaisseur")}{" "}
            <ChampValide valeur={mat.epaisseur !== undefined ? mm(mat.epaisseur) : ""} fige={lecture || !actions.matierePanneau} libelle={t("planche.panneau.matiere.epaisseur")} onValider={(v) => actions.matierePanneau?.(mat.id, { epaisseur: v })} data-planche-info-panneau-matiere-epaisseur /> mm · {t("planche.panneau.source")}{" "}
            <ChampValide valeur={mat.source ?? ""} fige={lecture || !actions.matierePanneau} libelle={t("planche.panneau.source")} onValider={(v) => actions.matierePanneau?.(mat.id, { source: v })} data-planche-info-panneau-source />
          </>
        ) : (
          t("planche.panneau.matiere.aucune")
        )}
      </dd>
      <dt>{t("planche.panneau.fil")}</dt>
      <dd data-planche-info-panneau-fil={p.fil} data-planche-info-panneau-fil-verrouille={p.filVerrouille}>
        {p.fil === "longueur" ? t("planche.panneau.fil.longueur") : t("planche.panneau.fil.largeur")}{" "}
        <button type="button" disabled={fige} onClick={() => changer({ genre: "tourner-fil" })} data-planche-info-panneau-tourner>
          {t("planche.panneau.fil.tourner")}
        </button>{" "}
        <button type="button" disabled={fige} aria-pressed={p.filVerrouille} onClick={() => changer({ genre: "verrouiller-fil", verrouille: !p.filVerrouille })} data-planche-info-panneau-verrou>
          {p.filVerrouille && <IconeSandbox nom="verrou" />} {p.filVerrouille ? t("planche.panneau.fil.verrouille") : t("planche.panneau.fil.deverrouille")}
        </button>
      </dd>
      <dd className="planche-info-large">
        <table className="planche-info-table" data-planche-info-panneau-chants>
          <thead>
            <tr>
              <th>{t("planche.panneau.chants")}</th>
              <th>{t("planche.panneau.chants.epaisseur")}</th>
              <th>{t("planche.panneau.chants.matiere")}</th>
            </tr>
          </thead>
          <tbody>
            {COTES_PANNEAU.map((c) => {
              const ch = p.chants[c];
              const libelle = t(`planche.panneau.chant.${c}` as Parameters<typeof t>[0]);
              return (
                <tr key={c} data-planche-info-panneau-chant={c}>
                  <td>{libelle}</td>
                  <td>
                    <ChampValide valeur={ch ? mm(ch.epaisseur) : ""} fige={fige} libelle={`${libelle} · ${t("planche.panneau.chants.epaisseur")}`} onValider={(v) => changer({ genre: "chant", cote: c, epaisseur: v, ...(ch?.matiere ? { matiere: ch.matiere } : {}) })} data-planche-info-panneau-chant-epaisseur={c} /> {ch ? "mm" : t("planche.panneau.chant.aucun")}
                  </td>
                  <td>{ch ? <ChampValide valeur={ch.matiere ?? ""} fige={fige} libelle={`${libelle} · ${t("planche.panneau.chants.matiere")}`} onValider={(v) => changer({ genre: "chant", cote: c, epaisseur: mm(ch.epaisseur), matiere: v })} data-planche-info-panneau-chant-matiere={c} /> : null}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <table className="planche-info-table" data-planche-info-panneau-cotes>
          <thead>
            <tr>
              <th>{t("planche.panneau.cotes")}</th>
              <th>{t("planche.panneau.cote.longueur")}</th>
              <th>{t("planche.panneau.cote.largeur")}</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>{t("planche.panneau.cote.finie")}</td>
              <td>{mm(p.longueur)}</td>
              <td>{mm(p.largeur)}</td>
            </tr>
            <tr>
              <td>{t("planche.panneau.cote.debit")}</td>
              <td><strong data-planche-info-panneau-debit-longueur={debit.longueur}>{mm(debit.longueur)}</strong></td>
              <td><strong data-planche-info-panneau-debit-largeur={debit.largeur}>{mm(debit.largeur)}</strong></td>
            </tr>
          </tbody>
        </table>
        <p className="planche-info-encart" data-planche-info-panneau-formule>{t("planche.panneau.formule", { longueur: formule.longueur, largeur: formule.largeur })}</p>
        <p className="planche-info-note">{t("planche.panneau.note")}</p>
      </dd>
    </SectionInfo>
  );
}

/** (Cas 4, lot C1, étape 4b) Toiture reprise de l'Atelier : type, pente, épaisseur, faîtage et surface rampante calculés (maquette c1-etape-4b). */
function InfoToiture({ modele, occurrence, separateur, lecture, actions }: { modele: Modele; occurrence: Id; separateur: "." | ","; lecture: boolean; actions: ActionsInfoEntite }) {
  const tt = toitureDeOccurrence(modele, occurrence);
  const ecrire = (v: number, n: number) => v.toFixed(n).replace(".", separateur);
  const angle = (v: number) => String(Math.round(v * 100) / 100).replace(".", separateur);
  const [pente, setPente] = useState(tt?.pente !== null && tt?.pente !== undefined ? angle(tt.pente) : "");
  const [epaisseur, setEpaisseur] = useState(tt ? ecrire(tt.epaisseur, 2) : "");
  const [debord, setDebord] = useState(tt ? ecrire(tt.debord ?? 0, 2) : "");
  useEffect(() => setDebord(tt ? ecrire(tt.debord ?? 0, 2) : ""), [tt?.debord, separateur]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => setPente(tt?.pente !== null && tt?.pente !== undefined ? angle(tt.pente) : ""), [tt?.pente, separateur]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => setEpaisseur(tt ? ecrire(tt.epaisseur, 2) : ""), [tt?.epaisseur, separateur]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!tt) return null;
  const intacte = toitureIntacte(modele, tt);
  const fige = lecture || !intacte || !actions.toiture;
  const egout = altitudeEgout(tt);
  const faitage = altitudeFaitage(tt);
  const rampante = surfaceRampante(tt);
  const touche = (valider: () => void) => (e: { key: string; stopPropagation(): void }) => {
    e.stopPropagation();
    if (e.key === "Enter") valider();
  };
  const validerPente = () => {
    if (tt.pente === null || pente !== angle(tt.pente)) actions.toiture?.(tt.id, { pente });
  };
  const validerEpaisseur = () => {
    if (epaisseur !== ecrire(tt.epaisseur, 2)) actions.toiture?.(tt.id, { epaisseur });
  };
  const validerDebord = () => {
    if (debord !== ecrire(tt.debord ?? 0, 2)) actions.toiture?.(tt.id, { debord });
  };
  return (
    <SectionInfo nom="toiture" titre={t("planche.info.toiture")} alerte={!intacte} resume={[t(`planche.toiture.type.${tt.type}`), ...(tt.type !== "plate" && tt.pente !== null ? [`${angle(tt.pente)}°`] : []), `${ecrire(tt.epaisseur, 2)} m`].join(" · ")}>
      <dd data-planche-info-toiture={intacte ? "intacte" : "modifiee"}>{intacte ? "" : t("planche.info.toiture.modifiee")}</dd>
      <dt>{t("planche.toiture.type")}</dt>
      <dd>
        <select value={tt.type} disabled={fige} aria-label={t("planche.toiture.type")} onChange={(e) => actions.toiture?.(tt.id, { type: e.target.value as TypeToiture })} data-planche-info-toiture-type>
          {TYPES_TOITURE.map((g) => (
            <option key={g} value={g}>{t(`planche.toiture.type.${g}`)}</option>
          ))}
        </select>
      </dd>
      {tt.type !== "plate" && (
        <>
          <dt>{t("planche.toiture.pente")}</dt>
          <dd>
            <input value={pente} inputMode="decimal" disabled={fige} aria-label={t("planche.toiture.pente")} onChange={(e) => setPente(e.target.value)} onBlur={validerPente} onKeyDown={touche(validerPente)} data-planche-info-toiture-pente={tt.pente ?? ""} /> °
          </dd>
        </>
      )}
      <dt>{t("planche.toiture.epaisseur")}</dt>
      <dd>
        <input value={epaisseur} inputMode="decimal" disabled={fige} aria-label={t("planche.toiture.epaisseur")} onChange={(e) => setEpaisseur(e.target.value)} onBlur={validerEpaisseur} onKeyDown={touche(validerEpaisseur)} data-planche-info-toiture-epaisseur={tt.epaisseur} /> m
      </dd>
      <dt>{t("planche.toiture.debord")}</dt>
      <dd>
        <input value={debord} inputMode="decimal" disabled={fige} aria-label={t("planche.toiture.debord")} onChange={(e) => setDebord(e.target.value)} onBlur={validerDebord} onKeyDown={touche(validerDebord)} data-planche-info-toiture-debord={tt.debord ?? 0} /> m
      </dd>
      <dt>{t("planche.info.toiture.egout")}</dt>
      <dd data-planche-info-toiture-egout={egout ?? ""}>{egout === null ? t("planche.info.toiture.non-evaluee") : t("planche.info.toiture.calcule", { valeur: `${egout >= 0 ? "+" : ""}${ecrire(egout, 2)}` })}</dd>
      <dt>{t("planche.info.toiture.faitage")}</dt>
      <dd data-planche-info-toiture-faitage={faitage ?? ""}>{faitage === null ? t("planche.info.toiture.non-evaluee") : t("planche.info.toiture.calcule", { valeur: `${faitage >= 0 ? "+" : ""}${ecrire(faitage, 2)}` })}</dd>
      <dt>{t("planche.info.toiture.surface")}</dt>
      <dd data-planche-info-toiture-surface={rampante ?? ""}>{rampante === null ? t("planche.info.toiture.non-evaluee") : `${ecrire(rampante, 2)} m²`}</dd>
      <dd className="planche-info-large">
        <p className="planche-info-note">{t("planche.toiture.note")}</p>
      </dd>
    </SectionInfo>
  );
}

/** (Cas 4, lot C1, étape 4c) Escalier droit entre deux niveaux finis : hauteur et giron calculés, trémie proposée (maquette c1-etape-4c). */
function InfoEscalier({ modele, occurrence, separateur, lecture, actions }: { modele: Modele; occurrence: Id; separateur: "." | ","; lecture: boolean; actions: ActionsInfoEntite }) {
  const es = escalierDeOccurrence(modele, occurrence);
  const ecrire = (v: number, n: number) => v.toFixed(n).replace(".", separateur);
  type Champ = "largeur" | "contremarches" | "paillasse";
  const saisies = useRef<Partial<Record<Champ, { texte: string; id: Id; signature: string }>>>({});
  const [largeur, setLargeur] = useState(es ? ecrire(es.largeur, 2) : "");
  const [contremarches, setContremarches] = useState(es ? String(es.contremarches) : "");
  const [paillasse, setPaillasse] = useState(es ? ecrire(es.paillasse, 2) : "");
  useLayoutEffect(() => {
    saisies.current = {};
    setLargeur(es ? ecrire(es.largeur, 2) : "");
    setContremarches(es ? String(es.contremarches) : "");
    setPaillasse(es ? ecrire(es.paillasse, 2) : "");
  }, [es?.id, es?.signature, es?.largeur, es?.contremarches, es?.paillasse, separateur]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!es) return null;
  const intact = escalierIntact(modele, es);
  const fige = lecture || !intact || !actions.escalier;
  const calcul = calculEscalier(modele, es);
  const niveaux = modele.annotations?.niveaux ?? {};
  const nomNiveau = (id: Id) => niveaux[id]?.nom ?? id;
  const dalle = dalleDArrivee(modele, es);
  const percee = dalle !== null && tremiePercee(dalle, es);
  // Consommer le brouillon AVANT l’action : Entrée puis blur, ou Échap puis blur, ne rejouent pas la saisie.
  const champEscalier = (champ: Champ, actuelle: string, afficher: (texte: string) => void) => {
    const valider = () => {
      const saisie = saisies.current[champ];
      delete saisies.current[champ];
      if (!saisie) return;
      if (fige || saisie.id !== es.id || saisie.signature !== es.signature) {
        afficher(actuelle);
        return;
      }
      if (saisie.texte === actuelle || lireNombreSaisi(saisie.texte) === es[champ]) {
        afficher(actuelle);
        return;
      }
      // La Planche vérifie une seconde fois le contexte, la sélection et l’empreinte dans son opération.
      actions.escalier?.(saisie.id, { [champ]: saisie.texte, signatureAttendue: saisie.signature });
    };
    return {
      onChange: (e: { target: { value: string } }) => {
        const texte = e.target.value;
        const origine = saisies.current[champ] ?? { id: es.id, signature: es.signature };
        saisies.current[champ] = { ...origine, texte };
        afficher(texte);
      },
      onBlur: valider,
      onKeyDown: (e: { key: string; stopPropagation(): void }) => {
        e.stopPropagation();
        if (e.key === "Enter") valider();
        if (e.key === "Escape") {
          delete saisies.current[champ];
          afficher(actuelle);
        }
      },
    };
  };
  return (
    <SectionInfo nom="escalier" titre={t("planche.info.escalier")} alerte={!intact} resume={<>{nomSaisi(`${nomNiveau(es.depart)} – ${nomNiveau(es.arrivee)}`)}<span>{` · ${tn("planche.info.resume.contremarches", es.contremarches)}`}</span></>}>
      <dd data-planche-info-escalier={intact ? "intact" : "modifie"}>{intact ? "" : t("planche.info.escalier.modifie")}</dd>
      <dt>{t("planche.info.escalier.niveaux")}</dt>
      <dd data-planche-info-escalier-niveaux translate="no">{`${nomNiveau(es.depart)} – ${nomNiveau(es.arrivee)}`}</dd>
      <dt>{t("planche.info.escalier.hauteur")}</dt>
      <dd data-planche-info-escalier-hauteur={calcul?.hauteur ?? ""}>{calcul === null ? t("planche.info.escalier.non-evaluee") : t("planche.info.escalier.hauteur.valeur", { valeur: ecrire(calcul.hauteur, 2) })}</dd>
      <dt>{t("planche.info.escalier.contremarches")}</dt>
      <dd>
        <input value={contremarches} inputMode="numeric" disabled={fige} aria-label={t("planche.info.escalier.contremarches")} {...champEscalier("contremarches", String(es.contremarches), setContremarches)} data-planche-info-escalier-contremarches={es.contremarches} />
        {calcul !== null && <span data-planche-info-escalier-contremarche={calcul.contremarche}>{` · ${ecrire(calcul.contremarche, 3)} m`}</span>}
      </dd>
      <dt>{t("planche.info.escalier.giron")}</dt>
      <dd data-planche-info-escalier-giron={calcul?.giron ?? ""}>{calcul === null ? t("planche.info.escalier.non-evaluee") : t("planche.info.escalier.giron.valeur", { valeur: ecrire(calcul.giron, 3) })}</dd>
      <dt>{t("planche.escalier.largeur")}</dt>
      <dd>
        <input value={largeur} inputMode="decimal" disabled={fige} aria-label={t("planche.escalier.largeur")} {...champEscalier("largeur", ecrire(es.largeur, 2), setLargeur)} data-planche-info-escalier-largeur={es.largeur} /> m
      </dd>
      <dt>{t("planche.escalier.paillasse")}</dt>
      <dd>
        <input value={paillasse} inputMode="decimal" disabled={fige} aria-label={t("planche.escalier.paillasse")} {...champEscalier("paillasse", ecrire(es.paillasse, 2), setPaillasse)} data-planche-info-escalier-paillasse={es.paillasse} /> m
      </dd>
      {dalle === null ? (
        <dd className="planche-info-large" data-planche-info-escalier-tremie="sans-dalle">{t("planche.info.escalier.tremie.sans-dalle")}</dd>
      ) : (
        <>
          <dt>{t("planche.info.escalier.tremie", { niveau: nomNiveau(es.arrivee) })}</dt>
          <dd data-planche-info-escalier-tremie={percee ? "percee" : "proposee"}>
            {percee ? t("planche.info.escalier.tremie.percee") : t("planche.info.escalier.tremie.proposee")}
            {!percee && (
              <button type="button" disabled={fige} onClick={() => actions.escalier?.(es.id, { percer: true })} data-planche-info-escalier-percer>
                {t("planche.escalier.percer")}
              </button>
            )}
          </dd>
        </>
      )}
      <dd className="planche-info-large">
        <p className="planche-info-note">{t("planche.escalier.note")}</p>
        <p className="planche-info-note">{t("planche.escalier.note.tremie")}</p>
      </dd>
    </SectionInfo>
  );
}

/** (C2, D4b) Nom de file de trame d'un guide : validé à la sortie du champ ou par Entrée. */
function ChampNomFile({ nom, lecture, onValider }: { nom: string; lecture: boolean; onValider: (v: string) => void }) {
  const [saisie, setSaisie] = useState(nom);
  useEffect(() => setSaisie(nom), [nom]);
  const valider = () => saisie.trim() !== nom && onValider(saisie.trim());
  return <input value={saisie} maxLength={8} disabled={lecture} aria-label={t("planche.info.file")} placeholder="A, 1" onChange={(e) => setSaisie(e.target.value)} onBlur={valider} onKeyDown={(e) => { e.stopPropagation(); if (e.key === "Enter") valider(); }} data-planche-info-file />;
}

/**
 * (C2, D4b) Police, hauteur et alignement des textes et cotes choisis (réglages, sans raccourci) : une valeur mixte
 * s'affiche « — » ; un changement vaut pour toute la sélection, en un pas. Polices de l'application seulement.
 */
function SectionStyleTexte({ modele, ids, lecture, separateur, actions }: { modele: Modele; ids: readonly Id[]; lecture: boolean; separateur: "." | ","; actions: ActionsInfoEntite }) {
  const s = styleCommun(modele, ids);
  if (s.nombre === 0 || !actions.styliserTextes) return null;
  const mixte = "\u2014";
  const valeur = <T extends string | number>(v: T | undefined | "mixte") => (v === "mixte" ? "mixte" : v === undefined ? "" : String(v));
  const changer = (c: ChangementStyle) => actions.styliserTextes!(ids, c);
  const nombre = (h: number) => (separateur === "," ? String(h).replace(".", ",") : String(h));
  return (
    <>
      <dt>{t("planche.info.style-texte", { nombre: String(s.nombre) })}</dt>
      <dd className="planche-info-style" data-planche-info-style={s.nombre}>
        <label>
          {t("planche.info.police")}
          <select value={valeur(s.police)} disabled={lecture} onChange={(e) => e.target.value !== "mixte" && changer({ police: e.target.value ? (e.target.value as (typeof POLICES_TEXTE)[number]) : null })} data-planche-info-police>
            {s.police === "mixte" && <option value="mixte">{mixte}</option>}
            <option value="">{t("planche.info.defaut")}</option>
            {POLICES_TEXTE.map((p) => <option key={p} value={p}>{t(`planche.info.police.${p}`)}</option>)}
          </select>
        </label>
        <label>
          {t("planche.info.hauteur-texte")}
          <select value={valeur(s.hauteurTexte)} disabled={lecture} onChange={(e) => e.target.value !== "mixte" && changer({ hauteurTexte: e.target.value ? Number(e.target.value) : null })} data-planche-info-hauteur-texte>
            {s.hauteurTexte === "mixte" && <option value="mixte">{mixte}</option>}
            <option value="">{t("planche.info.defaut")}</option>
            {HAUTEURS_TEXTE.map((h) => <option key={h} value={String(h)}>{`${nombre(h)} mm`}</option>)}
          </select>
        </label>
        <label>
          {t("planche.info.alignement")}
          <select value={valeur(s.alignement)} disabled={lecture} onChange={(e) => e.target.value !== "mixte" && changer({ alignement: e.target.value ? (e.target.value as (typeof ALIGNEMENTS_TEXTE)[number]) : null })} data-planche-info-alignement>
            {s.alignement === "mixte" && <option value="mixte">{mixte}</option>}
            <option value="">{t("planche.info.defaut")}</option>
            {ALIGNEMENTS_TEXTE.map((a) => <option key={a} value={a}>{t(`planche.info.alignement.${a}`)}</option>)}
          </select>
        </label>
      </dd>
    </>
  );
}

/** Info entité d'une courbe libre (F03, lot 0 ; maquette `f03-lot0-info-entite.png`). */
function InfoCourbeLibre({ modele, courbe, dans, separateur, lecture, actions }: { modele: Modele; courbe: Id; dans: Id | undefined; separateur: "." | ","; lecture: boolean; actions: ActionsInfoEntite }) {
  const info = infoCourbeLibre(modele, courbe, dans !== undefined ? { dans } : {});
  const [segments, setSegments] = useState(info ? String(info.segments) : "");
  useEffect(() => setSegments(info ? String(info.segments) : ""), [info?.segments, courbe]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!info) return null;
  const ecrire = (v: number) => v.toFixed(2).replace(".", separateur);
  const fige = lecture || info.segmentsMin === null || !actions.segmentsCourbe;
  const valider = () => {
    if (segments.trim() !== String(info.segments)) actions.segmentsCourbe?.(courbe, segments.trim());
  };
  const balise = info.balise === "multiple" ? t("planche.info.multiple") : info.balise === null ? t("planche.info.sans-balise") : (modele.annotations?.balises?.[info.balise]?.nom ?? info.balise);
  return (
    <dl className="planche-info" data-planche-info="courbe-libre" data-planche-info-courbe-genre={info.genre}>
      <dt>{t("planche.info.courbe-libre.genre")}</dt>
      <dd>{t(`planche.info.courbe-libre.genre.${info.genre}`)}</dd>
      {info.points && (
        <>
          <dt>{t("planche.info.courbe-libre.points")}</dt>
          <dd data-planche-info-courbe-points={info.points.total}>{t("planche.info.courbe-libre.points.valeur", { total: String(info.points.total), angles: String(info.points.angles), lisses: String(info.points.lisses) })}</dd>
        </>
      )}
      <dt>{t("planche.info.segments")}</dt>
      <dd>
        <input
          value={segments}
          inputMode="numeric"
          size={4}
          disabled={fige}
          aria-label={t("planche.info.segments")}
          onChange={(e) => setSegments(e.target.value)}
          onBlur={valider}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === "Enter") valider();
          }}
          data-planche-info-courbe-segments={info.segments}
        />
        {info.segmentsMin !== null && <span className="planche-info-note">{` ${t("planche.info.courbe-libre.bornes", { min: String(info.segmentsMin) })}`}</span>}
      </dd>
      <dt>{t("planche.info.longueur")}</dt>
      <dd data-planche-info-courbe-longueur={info.longueur}>{`${ecrire(info.longueur)} m`}</dd>
      <dt>{t("planche.info.courbe-libre.plan")}</dt>
      <dd>{info.plan.altitude === null ? t(`planche.info.courbe-libre.plan.${info.plan.orientation}`) : t("planche.info.courbe-libre.plan.horizontal-altitude", { altitude: ecrire(info.plan.altitude) })}</dd>
      <dt>{t("planche.info.courbe-libre.fermee")}</dt>
      <dd data-planche-info-courbe-fermee={info.fermee}>{info.fermee ? t("planche.info.courbe-libre.oui") : t("planche.info.courbe-libre.non")}</dd>
      <dt>{t("planche.info.balise")}</dt>
      <dd>{balise}</dd>
    </dl>
  );
}

const AXES_TRANSFORMATION_OBJET = ["x", "y", "z"] as const;
function InfoTransformationObjet({modele,id,chemin,lecture,separateur,appliquer}: {
  modele: Modele; id: Id; chemin: readonly Id[]; lecture: boolean; separateur: "."|",";
  appliquer: ActionsInfoEntite["poserPositionObjet"];
}) {
  const [repere,setRepere]=useState<RepereObjet>("modele");
  const valeur=lireTransformationObjet(modele,id,chemin,repere);
  const nombre=(x:number)=>String(Number(x.toFixed(6))).replace(".",separateur);
  const valeurs = valeur ? AXES_TRANSFORMATION_OBJET.map(k=>nombre(valeur.position[k])) : ["","",""];
  const [x,y,z]=valeurs;
  const [saisie,setSaisie]=useState(valeurs);
  const [erreur,setErreur]=useState(false);
  useEffect(()=>{setSaisie([x??"",y??"",z??""]);setErreur(false);},[x,y,z,repere]);
  if(!valeur)return <SectionInfo nom="position" titre={t("planche.f05.4.position")} resume={t("planche.f05.4.non-lisible")}><dd role="status">{t("planche.f05.4.motif.absent")}</dd></SectionInfo>;
  const permis=!lecture&&valeur.editable&&appliquer!==undefined;
  const trois=(v:Vec3|null, suffixe: string)=>v ? AXES_TRANSFORMATION_OBJET.map(k=>`${k.toUpperCase()} ${nombre(v[k])}${suffixe}`).join(" / ") : t("planche.f05.4.non-lisible");
  const place=AXES_TRANSFORMATION_OBJET.map(k=>`${k.toUpperCase()} ${String(Number(valeur.position[k].toFixed(3))).replace(".",separateur)}`).join(" · ");
  return <SectionInfo nom="position" titre={t("planche.f05.4.position")} resume={`${place} (m)`}>
    <dd>
      <form data-planche-transformation-objet onSubmit={e=>{
        e.preventDefault();
        if(!permis)return;
        const l=saisie.map(v=>analyserSaisie(v,{attendu:"longueur",uniteModele:"m",separateurDecimal:separateur}));
        const [a,b,c]=l;
        if(a?.genre!=="longueur"||b?.genre!=="longueur"||c?.genre!=="longueur"){setErreur(true);return;}
        setErreur(false);
        // Les six décimales affichées ne doivent pas remplacer les coordonnées intactes.
        appliquer(id, repere, {
          x: saisie[0] === x ? valeur.position.x : a.valeur,
          y: saisie[1] === y ? valeur.position.y : b.valeur,
          z: saisie[2] === z ? valeur.position.z : c.valeur,
        });
      }}>
        <label>{t("planche.f05.4.repere")} <select data-planche-transformation-repere value={repere} onChange={e=>{
          // Le changement de repère recharge la saisie dans le même rendu : aucune valeur refusée ne reste affichée.
          const suivant:RepereObjet=e.currentTarget.value==="parent"?"parent":"modele";
          const lu=lireTransformationObjet(modele,id,chemin,suivant);
          setRepere(suivant);
          setSaisie(lu?AXES_TRANSFORMATION_OBJET.map(k=>nombre(lu.position[k])):["","",""]);
          setErreur(false);
        }}>
          <option value="modele">{t("planche.f05.4.modele")}</option><option value="parent">{t("planche.f05.4.parent")}</option>
        </select></label>
        {AXES_TRANSFORMATION_OBJET.map((k,i)=><label key={k}>{k.toUpperCase()} (m) <input disabled={!permis} data-planche-transformation-axe={k} maxLength={32}
          value={saisie[i]??""} onChange={e=>{const texte=e.currentTarget.value;setSaisie(ancienne=>ancienne.map((s,j)=>j===i?texte:s));setErreur(false);}} /></label>)}
        <button type="submit" data-planche-transformation-appliquer disabled={!permis||saisie.every((s,i)=>s===valeurs[i])}>{t("planche.f05.4.appliquer")}</button>
        {erreur&&<p role="status">{t("planche.f05.4.saisie-invalide")}</p>}
        {valeur.motif&&<p role="status">{t(`planche.f05.4.motif.${valeur.motif}`)}</p>}
      </form>
    </dd>
    <dt>{t("planche.f05.4.rotation")}</dt><dd data-planche-transformation-rotation>{trois(valeur.rotation,"°")}</dd>
    <dt>{t("planche.f05.4.echelle")}</dt><dd data-planche-transformation-echelle>{trois(valeur.echelle,"")}</dd>
  </SectionInfo>;
}

/** Genre d'objet dont Info entité retient les sections ouvertes. */
function genreInfo(modele: Modele, selection: readonly Id[], dans: Id | undefined): string {
  const id = selection[0];
  if (selection.length !== 1 || id === undefined) return "plusieurs";
  if (dans === undefined) {
    if (murDeOccurrence(modele, id)) return "mur";
    if (dalleDeOccurrence(modele, id)) return "dalle";
    if (toitureDeOccurrence(modele, id)) return "toiture";
    if (escalierDeOccurrence(modele, id)) return "escalier";
  }
  const c = contexte(modele, dans);
  if (c.faces[id]) return "face";
  if (c.aretes[id]) return "arete";
  const occ = c.occurrences[id];
  const d = occ && modele.definitions[occ.definition];
  return d?.panneau ? "panneau" : d?.piece ? "piece" : (d?.genre ?? "autre");
}

type ProprietesInfoEntite = { zero?: ZeroProjet; modele: Modele; selection: readonly Id[]; dans: Id | undefined; chemin?: readonly Id[]; lecture: boolean; separateur: "." | ","; precision?: number; actions: ActionsInfoEntite; referenceNiveaux?: number | null; systemeVertical?: string; /** (Cas 2, lot 2, n° 47) Remise à l'échelle d'un import, posée par la Planche. */ echelle?: ReactNode; /** (Cas 2, lot 4) Section du plan de coupe choisi, posée par la Planche. */ coupe?: (planId: Id) => ReactNode; /** (F22, lot 1) Rubrique « Découpe » d'un gabarit, posée par la Planche. */ decoupe?: (occurrence: Id) => ReactNode; nomExtension?: NomExtension };

/** `suite` : sections posées par la Planche sous l'objet (opérations du volume, calepinage, historique), pliées comme les autres. */
export function PanneauInfoEntite({ suite, ...props }: ProprietesInfoEntite & { suite?: ReactNode }) {
  return (
    <SectionsInfo genre={genreInfo(props.modele, props.selection, props.dans)}>
      <CorpsInfoEntite {...props} />
      {suite}
    </SectionsInfo>
  );
}

function CorpsInfoEntite({ modele, selection, dans, chemin = [], lecture, separateur, precision = 2, zero, actions, referenceNiveaux = null, systemeVertical, echelle, coupe, decoupe, nomExtension }: ProprietesInfoEntite) {
  const c = contexte(modele, dans);
  const materiaux = Object.values(modele.annotations?.materiaux ?? {});
  const balises = Object.values(modele.annotations?.balises ?? {});
  const ids = selection.filter((id) => c.faces[id] || c.aretes[id] || c.occurrences[id] || c.courbes[id] || genreAnnotation(id));
  const nb = (v: number) => (separateur === "," ? virgule(v) : v.toFixed(2));
  const fmtL = (v: number) => `${nb(v)} m`;
  const fmtA = (v: number) => `${nb(v)} m²`;
  const fmtV = (v: number) => `${nb(v)} m³`;
  const choixMateriau = (valeur: string | undefined, onChange: (v: Id | null) => void, nom: string) => (
    <select value={valeur ?? ""} disabled={lecture} aria-label={nom} onChange={(e) => onChange(e.target.value || null)}>
      <option value="">{t("planche.info.defaut")}</option>
      {materiaux.map((m) => (
        <option key={m.id} value={m.id} translate="no">{m.nom}</option>
      ))}
    </select>
  );
  const choixBalise = (valeur: string | undefined, onChange: (v: Id | null) => void) => (
    <select value={valeur ?? ""} disabled={lecture} aria-label={t("planche.info.balise")} onChange={(e) => onChange(e.target.value || null)}>
      <option value="">{t("planche.info.sans-balise")}</option>
      {balises.map((b) => (
        <option key={b.id} value={b.id} translate="no">{b.nom}</option>
      ))}
    </select>
  );
  if (ids.length === 0) return <p className="inspecteur-aide" data-planche-info="aucune">{t("planche.info.aucune")}</p>;
  // F03, lot 0 : une courbe libre sélectionnée (toutes ses arêtes) a sa propre Info entité.
  const courbeLibre = courbeLibreDeLaSelection(modele, ids, dans !== undefined ? { dans } : {});
  if (courbeLibre) return <InfoCourbeLibre key={courbeLibre} modele={modele} courbe={courbeLibre} dans={dans} separateur={separateur} lecture={lecture} actions={actions} />;
  if (ids.length > 1) {
    const faces = ids.filter((id) => c.faces[id]);
    const recto = new Set(faces.map((id) => c.faces[id]!.materiauRecto ?? ""));
    return (
      <dl className="planche-info" data-planche-info="entites">
        <dt>{t("planche.info.entites", { nombre: String(ids.length) })}</dt>
        {faces.length > 0 && (
          <>
            <dt>{t("planche.info.aire")}</dt>
            <dd>{fmtA(faces.reduce((s, id) => s + aire(modele, id, dans !== undefined ? { dans } : {}), 0))}</dd>
            <dt>{t("planche.info.recto")}</dt>
            <dd>{recto.size > 1 ? t("planche.info.multiple") : choixMateriau([...recto][0] || undefined, (v) => faces.forEach((id) => actions.materiauFace(id, "recto", v)), t("planche.info.recto"))}</dd>
          </>
        )}
        {dans === undefined && resumeAltitudes(modele, ids) !== null && (
          <SectionInfo nom="niveau" titre={t("planche.info.section.altitudes")} resume={majuscule(resumeAltitudes(modele, ids)!)}>
            <SectionAltitudes modele={modele} ids={ids} reference={referenceNiveaux} systemeVertical={systemeVertical} />
          </SectionInfo>
        )}
        {dans === undefined && ids.every((id) => murDeOccurrence(modele, id)) && (
          <SectionInfo nom="mur" titre={t("planche.info.section.murs")} resume={typeDesMurs(modele, ids.map((id) => murDeOccurrence(modele, id)!))}>
            <TypeDesMurs modele={modele} murs={ids.map((id) => murDeOccurrence(modele, id)!)} separateur={separateur} lecture={lecture} actions={actions} />
          </SectionInfo>
        )}
        {dans === undefined && <InfoBimPlusieurs modele={modele} ids={selection} lecture={lecture} actions={actions} />}
        <SectionStyleTexte modele={modele} ids={ids} lecture={lecture} separateur={separateur} actions={actions} />
      </dl>
    );
  }
  const id = ids[0]!;
  const f = c.faces[id];
  if (f) {
    return (
      <dl className="planche-info" data-planche-info="face">
        <dt>{t("planche.info.face")}</dt>
        <dd>{f.masquee ? t("planche.info.masque") : ""}</dd>
        <dt>{t("planche.info.aire")}</dt>
        <dd>{fmtA(aire(modele, id, dans !== undefined ? { dans } : {}))}</dd>
        <dt>{t("planche.info.recto")}</dt>
        <dd>{choixMateriau(f.materiauRecto, (v) => actions.materiauFace(id, "recto", v), t("planche.info.recto"))}</dd>
        <dt>{t("planche.info.verso")}</dt>
        <dd>{choixMateriau(f.materiauVerso, (v) => actions.materiauFace(id, "verso", v), t("planche.info.verso"))}</dd>
        <dt>{t("planche.info.ombres")}</dt>
        <dd />
        {dans === undefined && resumeAltitudes(modele, [id]) !== null && (
          <SectionInfo nom="niveau" titre={t("planche.info.section.altitudes")} resume={majuscule(resumeAltitudes(modele, [id])!)}>
            <SectionAltitudes modele={modele} ids={[id]} reference={referenceNiveaux} systemeVertical={systemeVertical} />
          </SectionInfo>
        )}
      </dl>
    );
  }
  const k = c.courbes[id];
  if (k) {
    const L = k.aretes.reduce((s, a) => {
      const ar = c.aretes[a];
      return ar ? s + dist(c.sommets[ar.a]!.position, c.sommets[ar.b]!.position) : s;
    }, 0);
    return (
      <dl className="planche-info" data-planche-info="courbe">
        <dt>{t("planche.info.courbe")}</dt>
        <dd>{k.genre}</dd>
        <dt>{t("planche.info.longueur")}</dt>
        <dd>~ {fmtL(L)}</dd>
        <dt>{t("planche.info.rayon")}</dt>
        <dd>{fmtL(k.rayon)}</dd>
        <dt>{t("planche.info.segments")}</dt>
        <dd>{k.aretes.length}</dd>
      </dl>
    );
  }
  const a = c.aretes[id];
  if (a) {
    // Dans un groupe ouvert, l'arête se lit et s'écrit dans le repère du dessin : rotation et échelle du groupe comprises.
    const M = dans === undefined ? null : contexteDuChemin(modele, chemin)?.M ?? null;
    const place = (s: Id) => (M ? appliquer(M, c.sommets[s]!.position) : c.sommets[s]!.position);
    const lisible = dans === undefined || M !== null;
    return (
      <dl className="planche-info" data-planche-info="arete">
        <dt>{t("planche.info.arete")}</dt>
        <dd>{a.masquee ? t("planche.info.masque") : a.adoucie ? t("planche.menu.adoucir") : ""}</dd>
        {lisible && actions.longueurArete && actions.placerSommet ? (
          <SectionAreteSommets debut={{ id: a.a, position: place(a.a) }} fin={{ id: a.b, position: place(a.b) }} lecture={lecture} separateur={separateur} unite={modele.annotations?.reglages?.uniteSaisie} onLongueur={(l) => actions.longueurArete!(id, l)} onSommet={(s, p) => actions.placerSommet!(s, p)} />
        ) : (
          <>
            <dt>{t("planche.info.longueur")}</dt>
            <dd>{fmtL(dist(place(a.a), place(a.b)))}</dd>
          </>
        )}
        {provenanceArete(c, id) && (
          <>
            <dt>{t("planche.info.provenance")}</dt>
            <dd data-planche-info-provenance={provenanceArete(c, id)!}>
              <b>{t(`planche.info.provenance.${provenanceArete(c, id)!}`)}</b>
            </dd>
          </>
        )}
      </dl>
    );
  }
  const occ = c.occurrences[id];
  if (occ) {
    const d = modele.definitions[occ.definition];
    const solide = estSolide(modele, id);
    const n = nombreOccurrences(modele, occ.definition);
    const motif = solide ? null : motifNonSolide(modele, id);
    const titre = d?.genre === "composant" ? (solide ? t("planche.info.composant-solide") : t("planche.info.composant")) : solide ? t("planche.info.groupe-solide") : t("planche.info.groupe");
    const vol = solide ? volume(modele, id) : null;
    return (
      <dl className="planche-info" data-planche-info={d?.genre ?? "groupe"} data-planche-info-solide={solide}>
        <dt>
          {titre} ({t("planche.info.dans-modele", { nombre: String(n) })})
        </dt>
        <dd>{motif ? t("planche.info.pas-solide", { motif }) : ""}</dd>
        {vol !== null && (
          <>
            <dt>{t("planche.info.volume")}</dt>
            <dd data-planche-info-volume>{fmtV(vol)}</dd>
          </>
        )}
        <dt>{t("planche.info.occurrence")}</dt>
        <dd>
          <input value={occ.nom ?? ""} disabled={lecture} placeholder={t("planche.info.sans-nom")} aria-label={t("planche.info.occurrence")} onChange={(e) => actions.renommerOccurrence(id, e.target.value)} data-planche-info-occurrence />
        </dd>
        <dt>{t("planche.info.definition")}</dt>
        <dd>
          <input value={d?.nom ?? ""} disabled={lecture} aria-label={t("planche.info.definition")} onChange={(e) => actions.modifierDefinition(occ.definition, { nom: e.target.value })} data-planche-info-definition />
        </dd>
        <dt>{t("planche.info.materiau")}</dt>
        <dd>{choixMateriau(occ.materiau, (v) => actions.materiauObjet(id, v), t("planche.info.materiau"))}</dd>
        <dt>{t("planche.info.balise")}</dt>
        <dd>{choixBalise(occ.balise, (v) => actions.balise(id, v))}</dd>
        {d?.piece && (
          <SectionInfo nom="piece" titre={t("planche.info.piece")} resume={<span className="est-abregeable" translate="no">{d.piece.designation}</span>}>
            {/* Lot L12 : pièce de profilé — désignation, longueur de l'axe et source de la section (saisie ou catalogue). */}
            <dt>{t("planche.info.piece")}</dt>
            <dd data-planche-info-piece translate="no">{d.piece.designation}</dd>
            <dt>{t("planche.info.piece.longueur")}</dt>
            <dd>{fmtL(d.piece.longueur)}</dd>
            <dt>{t("planche.info.piece.source")}</dt>
            <dd data-planche-info-source {...(d.piece.source.genre === "saisie" ? {} : { translate: "no" as const })}>{d.piece.source.genre === "saisie" ? t("planche.info.piece.saisie") : texteSource(d.piece.source)}</dd>
          </SectionInfo>
        )}
        {d?.panneau && <InfoPanneau modele={modele} definition={occ.definition} materiau={occ.materiau} separateur={separateur} lecture={lecture} actions={actions} />}
        {dans === undefined && <InfoMur modele={modele} occurrence={id} separateur={separateur} lecture={lecture} actions={actions} />}
        {dans === undefined && <InfoDalle modele={modele} occurrence={id} separateur={separateur} lecture={lecture} actions={actions} />}
        {dans === undefined && <InfoToiture modele={modele} occurrence={id} separateur={separateur} lecture={lecture} actions={actions} />}
        {dans === undefined && <InfoEscalier modele={modele} occurrence={id} separateur={separateur} lecture={lecture} actions={actions} />}
        {decoupe?.(id)}
        {(dans === undefined || chemin.length > 0) && <InfoTransformationObjet key={JSON.stringify([chemin,id])} modele={modele} id={id} chemin={chemin} lecture={lecture} separateur={separateur} appliquer={actions.poserPositionObjet} />}
        {dans === undefined && (
          <SectionInfo nom="niveau" titre={t("planche.info.section.niveau")} resume={<ResumeNiveau nom={occ.niveau ? modele.annotations?.niveaux?.[occ.niveau]?.nom : undefined} altitudes={resumeAltitudes(modele, [id])} />}>
            <InfoNiveau modele={modele} occ={occ} lecture={lecture} separateur={separateur} reference={referenceNiveaux} systemeVertical={systemeVertical} onNiveau={(v) => actions.niveau(id, v)} />
            <SectionAltitudes modele={modele} ids={[id]} reference={referenceNiveaux} systemeVertical={systemeVertical} />
          </SectionInfo>
        )}
        {dans === undefined && <InfoBim modele={modele} occurrence={id} separateur={separateur} lecture={lecture} actions={actions} nomExtension={nomExtension} />}
        <SectionInfo nom="affichage" titre={t("panneau.affichage")} resume={[occ.verrouille && t("planche.info.verrouille"), occ.masquee && t("planche.info.masque")].filter(Boolean).join(", ") || t("planche.info.resume.visible")}>
          <dt>{t("planche.info.ombres")}</dt>
          <dd>
            <label className="planche-info-case">
              <input type="checkbox" checked={occ.verrouille === true} disabled={lecture} onChange={(e) => actions.verrouiller(id, e.target.checked)} data-planche-info-verrou /> {t("planche.info.verrouille")}
            </label>
          </dd>
          <dd>
            <label className="planche-info-case">
              <input type="checkbox" checked={occ.masquee === true} disabled={lecture} onChange={(e) => actions.masquer([id], e.target.checked)} data-planche-info-masque /> {t("planche.info.masque")}
            </label>
          </dd>
        </SectionInfo>
        {actions.exclureAccrochage && (
          <SectionAccrochageObjet
            nom={occ.nom || d?.nom || t("planche.info.sans-nom")}
            exclu={occ.horsAccrochage === true}
            balise={occ.balise && modele.annotations?.balises[occ.balise] ? { nom: modele.annotations.balises[occ.balise]!.nom, exclue: modele.annotations.balises[occ.balise]!.horsAccrochage === true } : null}
            lecture={lecture}
            onExclure={(v) => actions.exclureAccrochage!(id, v)}
            onExclureBalise={(v) => occ.balise && actions.exclureBalise?.(occ.balise, v)}
          />
        )}
        {dans === undefined && echelle}
      </dl>
    );
  }
  const g = genreAnnotation(id);
  const an = modele.annotations;
  if (g === "plan" && an?.plansDeCoupe[id]) {
    const p = an.plansDeCoupe[id]!;
    return (
      <dl className="planche-info" data-planche-info="plan">
        <dt>{t("planche.info.plan")}</dt>
        <dd>
          <input value={p.nom} disabled={lecture} aria-label={t("planche.info.nom")} onChange={(e) => actions.renommerPlan(id, e.target.value)} />
        </dd>
        {coupe?.(id)}
      </dl>
    );
  }
  if (g === "cote" && an?.cotes[id])
    return (
      <>
        <PanneauInfoCote modele={modele} id={id} lecture={lecture} separateur={separateur} precision={precision} zero={zero} actions={actions} />
        <dl className="planche-info">
          <SectionStyleTexte modele={modele} ids={[id]} lecture={lecture} separateur={separateur} actions={actions} />
        </dl>
      </>
    );
  if (g === "cote" || g === "texte" || g === "guide") {
    const guide = g === "guide" ? an?.guides[id] : undefined;
    return (
      <dl className="planche-info" data-planche-info={g}>
        <dt>{t(g === "cote" ? "planche.info.cote" : g === "texte" ? "planche.info.texte" : "planche.info.guide")}</dt>
        <dd>{g === "texte" ? an?.textes[id]?.texte : ""}</dd>
        {guide && guide.genre !== "point" && actions.nommerGuide && (
          <>
            <dt>{t("planche.info.file")}</dt>
            <dd>
              <ChampNomFile key={id} nom={guide.nom ?? ""} lecture={lecture} onValider={(v) => actions.nommerGuide!(id, v)} />
              <p className="inspecteur-aide">{t("planche.info.file.aide")}</p>
            </dd>
          </>
        )}
        {g === "texte" ? <SectionStyleTexte modele={modele} ids={[id]} lecture={lecture} separateur={separateur} actions={actions} /> : g === "cote" ? (
          <>
            <dt>{t("planche.infomodele.police")}</dt>
            <dd />
          </>
        ) : null}
      </dl>
    );
  }
  return <p className="inspecteur-aide">{t("planche.info.aucune")}</p>;
}

// ---------------------------------------------------------------------------------------------------------------
// Composants

export function PanneauComposants({ modele, lecture, onModifier, onSelectionner, remplacement }: { modele: Modele; lecture: boolean; onModifier: (def: Id, meta: MetadonneesDefinition & { nom?: string }) => void; onSelectionner: (def: Id) => void; remplacement: Omit<ComponentProps<typeof PanneauRemplacementComposants>, "composants"> }) {
  const composants = Object.values(modele.definitions).filter((d) => d.genre === "composant");
  const [edition, setEdition] = useState<{ id: Id; nom: string; description: string } | null>(null);
  if (composants.length === 0) return <p className="inspecteur-aide" data-planche-composants-vide>{t("planche.composants.aucun")}</p>;
  return (
    <>
      <ul className="planche-liste-panneau planche-composants" data-planche-composants>
        {composants.map((d) => (
          <li key={d.id} data-planche-composant-definition={d.id}>
            {edition?.id === d.id ? (
              <form
                className="planche-creation"
                onSubmit={(e) => {
                  e.preventDefault();
                  onModifier(d.id, { nom: edition.nom, description: edition.description });
                  setEdition(null);
                }}
              >
                <label>
                  {t("planche.info.nom")}
                  <input value={edition.nom} onChange={(e) => setEdition({ ...edition, nom: e.target.value })} autoComplete="off" />
                </label>
                <label>
                  {t("planche.composant.description")}
                  <input value={edition.description} onChange={(e) => setEdition({ ...edition, description: e.target.value })} autoComplete="off" />
                </label>
                <button type="submit">{t("planche.composants.enregistrer")}</button>
              </form>
            ) : (
              <>
                <button type="button" className="planche-ligne-choix" onClick={() => onSelectionner(d.id)} title={t("planche.composants.selectionner")}>
                  <strong translate="no">{d.nom}</strong> <span className="inspecteur-aide">{t("planche.composants.occurrences", { nombre: String(nombreOccurrences(modele, d.id)) })}</span>
                  {d.description && <span className="inspecteur-aide"> — {d.description}</span>}
                </button>
                {!lecture && (
                  <button type="button" className="canevas-icone" aria-label={t("planche.composants.modifier")} title={t("planche.composants.modifier")} onClick={() => setEdition({ id: d.id, nom: d.nom, description: d.description ?? "" })}>
                    <IconeSandbox nom="actions" />
                  </button>
                )}
              </>
            )}
          </li>
        ))}
      </ul>
      {!lecture && composants.length > 1 && <PanneauRemplacementComposants composants={composants} {...remplacement} />}
    </>
  );
}

// ---------------------------------------------------------------------------------------------------------------
// Styles, Ombres, Affichage (options de la vue, R10)

function Bascule({ cle, libelle, options, onOptions }: { cle: keyof OptionsAffichage; libelle: string; options: OptionsAffichage; onOptions: (o: Partial<OptionsAffichage>) => void }) {
  return (
    <label className="planche-bascule">
      <input type="checkbox" checked={options[cle] === true} onChange={(e) => onOptions({ [cle]: e.target.checked } as Partial<OptionsAffichage>)} data-planche-option={cle} /> {libelle}
    </label>
  );
}

export function PanneauStyles({ options, onOptions }: { options: OptionsAffichage; onOptions: (o: Partial<OptionsAffichage>) => void }) {
  return (
    <div className="planche-options" data-planche-styles>
      <Bascule cle="aretes" libelle={t("planche.styles.aretes")} options={options} onOptions={onOptions} />
      <Bascule cle="aretesArriere" libelle={t("planche.styles.aretes-arriere")} options={options} onOptions={onOptions} />
      <Bascule cle="rayonsX" libelle={t("planche.styles.rayons-x")} options={options} onOptions={onOptions} />
      <Bascule cle="couleurParBalise" libelle={t("planche.styles.couleur-balise")} options={options} onOptions={onOptions} />
      <Bascule cle="sol" libelle={t("planche.styles.sol")} options={options} onOptions={onOptions} />
      <label>
        {t("planche.styles.mode")}
        <select value={options.modeFace} onChange={(e) => onOptions({ modeFace: e.target.value as OptionsAffichage["modeFace"] })} data-planche-option="modeFace">
          {(["ombre", "monochrome", "filaire", "lignes-cachees"] as const).map((m) => (
            <option key={m} value={m}>{t(`planche.styles.mode.${m}`)}</option>
          ))}
        </select>
      </label>
      <p className="inspecteur-aide">{t("planche.styles.note")}</p>
    </div>
  );
}

/**
 * Ombres (cas 2, lot 5 : n° 77, 105, 110) : date du calendrier, heure légale (fuseau de l'Emplacement, longitude,
 * équation du temps) ou heure solaire sans fuseau ; position du soleil par l'algorithme de référence ; commande
 * « Course solaire depuis un point ».
 */
export function PanneauOmbres({ options, onOptions, latitudeParcelle, emplacement = null, lecture = false, fuseaux = [], onFuseau, onNord, avisHeure = null, fuseauAmbigu = false, courseSolaire }: {
  options: OptionsAffichage;
  onOptions: (o: Partial<OptionsAffichage>) => void;
  latitudeParcelle: number | null;
  emplacement?: Emplacement | null;
  lecture?: boolean;
  fuseaux?: readonly string[];
  onFuseau?: (fuseau: string | null) => void;
  /**
   * Écart 5 (maquette validée le 28 novembre 2026) : nord vrai lu et modifié ici, même valeur que le panneau
   * Emplacement (aucune copie). Absent quand l'extension Emplacement est désactivée : la ligne disparaît.
   */
  onNord?: (nord: number) => void;
  courseSolaire?: ReactNode;
  /** (F17) Heure sautée ou répétée : avertissement placé juste sous « Date et heure ». */
  avisHeure?: ReactNode;
  fuseauAmbigu?: boolean;
}) {
  const h = Math.floor(options.heure);
  const mn = Math.round((options.heure - h) * 60);
  const annee = Number.isFinite(options.annee) ? options.annee : new Date().getFullYear();
  const date = dateDuRang(annee, options.jour);
  const iso = `${String(annee).padStart(4, "0")}-${String(date.mois).padStart(2, "0")}-${String(date.jour).padStart(2, "0")}`;
  const s = positionSoleil({ annee, ...date, heure: options.heure, decalageMinutes: options.decalage ?? null, latitude: options.latitude, longitude: options.longitude ?? null });
  const eq = Math.abs(s.equationTemps);
  const eqTexte = `${s.equationTemps < 0 ? "−" : "+"}${t("planche.l5.ombres.minutes", { m: String(Math.floor(eq)), s: String(Math.round((eq - Math.floor(eq)) * 60)).padStart(2, "0") })}`;
  const hs = Math.floor(s.heureSolaire);
  const ms = Math.round((s.heureSolaire - hs) * 60);
  const fuseau = emplacement?.fuseau ?? "";
  // (F17) Fuseau déclaré, instant non résolu par le serveur : l'heure reste légale, et rien de ce qui en dépend n'est chiffré.
  const nonEvaluee = options.heureLegaleIndisponible === true;
  const legale = s.legale || nonEvaluee;
  const valeur = (texte: string) => (nonEvaluee ? t("planche.f17.fuseau.valeur") : texte);
  return (
    <div className="planche-options" data-planche-ombres data-planche-ombres-heure={nonEvaluee ? "non-evaluee" : s.legale ? "legale" : "solaire"}>
      <Bascule cle="ombres" libelle={t("planche.ombres.activer")} options={options} onOptions={onOptions} />
      <Bascule cle="ombresSol" libelle={t("planche.ombres.sol")} options={options} onOptions={onOptions} />
      <SectionPliable nom="date-heure" titre={t("planche.section.date-heure")} alerte={nonEvaluee} resume={t(nonEvaluee ? (avisHeure || fuseauAmbigu ? "planche.section.date-heure.a-preciser" : "planche.section.date-heure.non-evaluee") : s.legale ? "planche.section.date-heure.legale" : "planche.section.date-heure.solaire", { date: nomDateCompleteF17(annee, date.mois, date.jour, "short"), heure: `${h}:${String(mn).padStart(2, "0")}` })}>
      <label>
        {t("planche.l5.ombres.date")}
        <input
          type="date"
          value={iso}
          onChange={(e) => {
            const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(e.target.value);
            if (m) onOptions({ annee: Number(m[1]), jour: rangDuJour(Number(m[1]), Number(m[2]), Number(m[3])) });
          }}
          data-planche-option="date"
        />
      </label>
      <label>
        {t(legale ? "planche.l5.ombres.heure-legale" : "planche.l5.ombres.heure-solaire")} : {h}:{String(mn).padStart(2, "0")}
        <input type="range" min={0} max={24} step={0.25} value={options.heure} onChange={(e) => onOptions({ heure: Number(e.target.value) })} data-planche-option="heure" />
      </label>
      <label>
        {t("planche.l5.ombres.fuseau")}
        <select value={fuseau} disabled={lecture || !emplacement || !onFuseau} onChange={(e) => onFuseau?.(e.target.value || null)} data-planche-ombres-fuseau>
          <option value="">{t("planche.l5.ombres.fuseau-aucun")}</option>
          {fuseau && !fuseaux.includes(fuseau) && <option value={fuseau} translate="no">{fuseau}</option>}
          {fuseaux.map((f) => (
            <option key={f} value={f} translate="no">{f}</option>
          ))}
        </select>
      </label>
      {!emplacement && <p className="inspecteur-aide" data-planche-ombres-fuseau-absent>{t("planche.l5.ombres.fuseau-sans-emplacement")}</p>}
      <dl data-planche-ombres-soleil>
        <dt>{t("planche.l5.ombres.solaire-vraie")}</dt>
        <dd data-planche-ombres-solaire={nonEvaluee ? "" : s.heureSolaire}>{valeur(`${hs % 24}:${String(ms % 60).padStart(2, "0")}`)}</dd>
        <dt>{t("planche.l5.ombres.equation")}</dt>
        <dd>{valeur(eqTexte)}</dd>
        <dt>{t("planche.l5.ombres.azimut")}</dt>
        <dd data-planche-ombres-azimut={nonEvaluee ? "" : (s.azimut ?? "")}>{s.azimut === null ? t("planche.f17.fuseau.valeur") : valeur(`${virgule(s.azimut, 1)}°`)}</dd>
        <dt>{t("planche.l5.ombres.hauteur")}</dt>
        <dd data-planche-ombres-hauteur={nonEvaluee ? "" : s.hauteur}>{valeur(`${virgule(s.hauteur, 1)}°`)}</dd>
      </dl>
      <p className="inspecteur-aide">{t("planche.l5.ombres.source")}</p>
      </SectionPliable>
      {avisHeure}
      {/* La position ne se lit que section ouverte : le résumé ne donne ni latitude, ni nord, ni place du soleil. */}
      <SectionPliable nom="position-nord" titre={t("planche.section.position-nord")} resume={t(latitudeParcelle === null ? "planche.section.position-absente" : "planche.section.position-definie")} alerte={latitudeParcelle === null}>
      <label>
        {t("planche.ombres.latitude")} : {virgule(options.latitude, 1)}°
        <input type="range" min={-66} max={66} step={0.5} value={options.latitude} disabled={latitudeParcelle !== null} onChange={(e) => onOptions({ latitude: Number(e.target.value) })} data-planche-option="latitude" />
      </label>
      {latitudeParcelle === null ? <p className="inspecteur-aide">{t("planche.ombres.non-evalue")}</p> : <p className="inspecteur-aide" data-planche-ombres-emplacement>{t("planche.ombres.latitude.emplacement")}</p>}
      {onNord && <ChampNordOmbres nord={emplacement?.nord ?? null} lecture={lecture} onNord={onNord} />}
      </SectionPliable>
      {courseSolaire}
      <p className="inspecteur-aide">{t("planche.styles.note")}</p>
    </div>
  );
}

/** Nord vrai dans Ombres : saisi en degrés (virgule ou point), validé à Entrée ou en quittant le champ, une annulation. */
function ChampNordOmbres({ nord, lecture, onNord }: { nord: number | null; lecture: boolean; onNord: (nord: number) => void }) {
  // Le champ garde la valeur exacte (un nord aligné sur une arête n'est pas arrondi en passant par le champ) ; seul le
  // libellé l'arrondit. Rien n'est validé sans modification réelle, et Entrée puis la sortie du champ ne font qu'un pas.
  const texte = nord === null ? "" : String(nord).replace(".", ",");
  const [saisie, setSaisie] = useState(texte);
  const validee = useRef<string | null>(null);
  useEffect(() => {
    validee.current = null;
    setSaisie(texte);
  }, [texte]);
  const valider = () => {
    if (saisie === texte || saisie === validee.current) return;
    const n = Number(saisie.trim().replace(",", "."));
    if (saisie.trim() === "" || !Number.isFinite(n)) return setSaisie(texte);
    // Ramené dans [0, 360) sans toucher une valeur déjà dans l'intervalle (le modulo ajouterait une erreur d'arrondi).
    const norme = n >= 0 && n < 360 ? n : ((n % 360) + 360) % 360;
    validee.current = saisie;
    if (nord === null || Math.abs(norme - nord) > 1e-9) onNord(norme);
  };
  return (
    <>
      <label data-planche-ombres-nord>
        {t("planche.ombres.nord", { angle: nord === null ? "—" : virgule(nord, 1) })}
        <input
          type="text"
          inputMode="decimal"
          value={saisie}
          disabled={lecture || nord === null}
          onChange={(e) => setSaisie(e.target.value)}
          onBlur={valider}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === "Enter") valider();
          }}
          data-planche-ombres-nord-champ
        />
      </label>
      <p className="inspecteur-aide">{t("planche.ombres.nord.aide")}</p>
    </>
  );
}

const AFFICHAGES = ["objetsMasques", "geometrieMasquee", "masquerReste", "masquerSemblables", "couleurParBalise", "plansDeCoupe", "axes", "guides"] as const;

export function PanneauAffichage({ options, onOptions, onReafficher, onSupprimerGuides, lecture }: { options: OptionsAffichage; onOptions: (o: Partial<OptionsAffichage>) => void; onReafficher: (quoi: "tout" | "selection" | "dernier") => void; onSupprimerGuides: () => void; lecture: boolean }) {
  const actifs = AFFICHAGES.filter((cle) => options[cle]).length;
  return (
    <div className="planche-options" data-planche-affichage>
      <h4>{t("planche.affichage.reafficher")}</h4>
      <div className="barre-groupe">
        <button type="button" disabled={lecture} onClick={() => onReafficher("tout")} data-planche-reafficher="tout">{t("planche.affichage.tout")}</button>
        <button type="button" disabled={lecture} onClick={() => onReafficher("selection")} data-planche-reafficher="selection">{t("planche.affichage.selection")}</button>
        <button type="button" disabled={lecture} onClick={() => onReafficher("dernier")} data-planche-reafficher="dernier">{t("planche.affichage.dernier")}</button>
      </div>
      <SectionPliable nom="voir" titre={t("planche.affichage.voir")} resume={t(actifs === 0 ? "planche.section.affichages.aucun" : actifs === 1 ? "planche.section.affichages.un" : "planche.section.affichages", { n: String(actifs) })}>
      <Bascule cle="objetsMasques" libelle={t("planche.affichage.objets-masques")} options={options} onOptions={onOptions} />
      <Bascule cle="geometrieMasquee" libelle={t("planche.affichage.geometrie-masquee")} options={options} onOptions={onOptions} />
      <Bascule cle="masquerReste" libelle={t("planche.affichage.masquer-reste")} options={options} onOptions={onOptions} />
      <Bascule cle="masquerSemblables" libelle={t("planche.affichage.masquer-semblables")} options={options} onOptions={onOptions} />
      <Bascule cle="couleurParBalise" libelle={t("planche.affichage.couleur-balise")} options={options} onOptions={onOptions} />
      <Bascule cle="plansDeCoupe" libelle={t("planche.affichage.plans")} options={options} onOptions={onOptions} />
      <Bascule cle="axes" libelle={t("planche.affichage.axes")} options={options} onOptions={onOptions} />
      <Bascule cle="guides" libelle={t("planche.affichage.guides")} options={options} onOptions={onOptions} />
      <button type="button" disabled={lecture} onClick={onSupprimerGuides} data-planche-supprimer-guides>{t("planche.affichage.supprimer-guides")}</button>
      </SectionPliable>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------------------------
// Scènes

const VUES_STANDARD = ["dessus", "sud", "est", "nord", "ouest", "dessous", "iso"] as const;

export function PanneauScenes({ modele, lecture, projection, champDeVision, onAjouter, onMettreAJour, onVueStandard, onProjection, verticales, onVerticales, incline, onChampDeVision, rappelerRepere = false, onRappelerRepere, active, edition, onEdition, actions, exclues, onCocher, serie, exportImages, scenesTypes }: {
  /** Sections « Scènes types du projet » et état mémorisé (cas 2, lot 4). */
  scenesTypes?: ReactNode;
  exportImages?: ReactNode;
  /** F17, lot 1 : scènes décochées de la série d'images (cochées par défaut) ; absent : pas de case. */
  exclues?: ReadonlySet<Id>;
  onCocher?: (id: Id, coche: boolean) => void;
  /** F17, lot 1 : section « Série d'images », sous la liste. */
  serie?: ReactNode;
  /** Chantier Axes (AX-3) : capturer le repère de travail avec la caméra (option visible, décochée par défaut). */
  rappelerRepere?: boolean;
  onRappelerRepere?: (v: boolean) => void;
  modele: Modele;
  lecture: boolean;
  projection: "perspective" | "parallele";
  champDeVision: number;
  onAjouter: () => void;
  onMettreAJour: (id: Id) => void;
  /** (F14, lot 1) Scène active, renommage en cours et opérations de la liste « Mes scènes ». */
  active: Id | null;
  edition: EditionListe;
  onEdition: (e: EditionListe) => void;
  actions: ActionsListeScenes;
  onVueStandard: (v: VueStandard) => void;
  onProjection: (p: "perspective" | "parallele") => void;
  verticales: boolean;
  onVerticales: (v: boolean) => void;
  /** Regard trop incliné : les verticales ne sont plus droites. */
  incline: boolean;
  onChampDeVision: (deg: number) => void;
}) {
  return (
    <div className="planche-options" data-planche-scenes>
      <div className="barre-groupe">
        <button type="button" disabled={lecture} onClick={onAjouter} data-planche-scene-ajouter>{t("planche.scenes.ajouter")}</button>
        <button type="button" disabled={lecture || !active} onClick={() => active && onMettreAJour(active)} data-planche-scene-maj>{t("planche.scenes.mettre-a-jour")}</button>
      </div>
      {/* Une ligne en cours de renommage (menu, raccourci) ouvre la section. */}
      <SectionPliable nom="mes-scenes" titre={t("planche.scenes.mes")} resume={resumeNombreScenes(Object.keys(modele.annotations?.scenes ?? {}).length)} resultat={edition ?? undefined}>
      {onRappelerRepere && (
        <label>
          <input type="checkbox" checked={rappelerRepere} disabled={lecture} onChange={(e) => onRappelerRepere(e.target.checked)} data-planche-scene-repere />
          {t("planche.scenes.rappeler-repere")}
        </label>
      )}
        <ListeMesScenes modele={modele} lecture={lecture} active={active} edition={edition} onEdition={onEdition} actions={actions} exclues={exclues} onCocher={onCocher} />
      </SectionPliable>
      <SectionPliable nom="camera" titre={t("planche.scenes.camera")} resume={projection === "parallele" ? t("planche.scenes.parallele") : `${t(verticales ? "planche.scenes.verticales.court" : "planche.scenes.perspective")} · ${virgule(champDeVision, 0)}°`}>
      <label>
        <input type="radio" name="planche-projection" checked={projection === "perspective" && !verticales} onChange={() => onProjection("perspective")} data-planche-projection-perspective /> {t("planche.scenes.perspective")}
      </label>
      <label>
        <input type="radio" name="planche-projection" checked={projection === "perspective" && verticales} onChange={() => onVerticales(true)} data-planche-verticales-droites /> {t("planche.scenes.verticales")}
      </label>
      {verticales && incline && <p className="inspecteur-aide" data-planche-verticales-incline>{t("planche.scenes.verticales.incline")}</p>}
      <label>
        <input type="radio" name="planche-projection" checked={projection === "parallele"} onChange={() => onProjection("parallele")} data-planche-projection-parallele /> {t("planche.scenes.parallele")}
      </label>
      <label>
        {t("planche.scenes.champ")} : {virgule(champDeVision, 0)}°
        <input type="range" min={1} max={120} step={1} value={Math.round(champDeVision)} onChange={(e) => onChampDeVision(Number(e.target.value))} data-planche-champ-vision />
      </label>
      </SectionPliable>
      <SectionPliable nom="vues-standard" titre={t("planche.scenes.vues")} resume={t("planche.section.vues", { n: String(VUES_STANDARD.length) })}>
      <div className="planche-vues-standard">
        {VUES_STANDARD.map((v) => (
          <button key={v} type="button" onClick={() => onVueStandard(v)} data-planche-vue-standard={v}>{t(`planche.scenes.vue.${v}`)}</button>
        ))}
      </div>
      <p className="inspecteur-aide">{t("planche.scenes.nord")}</p>
      </SectionPliable>
      {scenesTypes}
      {serie}
      {exportImages}
    </div>
  );
}

// ---------------------------------------------------------------------------------------------------------------
// Adoucir / lisser

export function PanneauAdoucir({ selection, lecture, onAppliquer }: { selection: readonly Id[]; lecture: boolean; onAppliquer: (angle: number, coplanaires: boolean) => void }) {
  const [angle, setAngle] = useState(30);
  const [coplanaires, setCoplanaires] = useState(false);
  const [lisser, setLisser] = useState(false);
  return (
    <div className="planche-options" data-planche-adoucir>
      <label>
        <input type="checkbox" checked={coplanaires} onChange={(e) => setCoplanaires(e.target.checked)} data-planche-adoucir-coplanaires /> {t("planche.adoucir.coplanaires")}
      </label>
      <label>
        <input type="checkbox" checked={lisser} onChange={(e) => setLisser(e.target.checked)} /> {t("planche.adoucir.lisser")}
      </label>
      <label>
        {t("planche.adoucir.angle")} : {angle}°
        <input type="range" min={0} max={180} step={1} value={angle} onChange={(e) => setAngle(Number(e.target.value))} data-planche-adoucir-angle />
      </label>
      <button type="button" disabled={lecture || selection.length === 0} onClick={() => onAppliquer(angle, coplanaires)} data-planche-adoucir-appliquer>{t("planche.adoucir.appliquer")}</button>
      {selection.length === 0 && <p className="inspecteur-aide">{t("planche.adoucir.selection")}</p>}
    </div>
  );
}

// ---------------------------------------------------------------------------------------------------------------
// Info modèle

/** Style par défaut des cotes (absent = réglages ci-dessus), sans réordonner les champs existants. */
function avecStyleParDefaut(r: ReglagesPlanche, id: Id | null): ReglagesPlanche {
  const { styleCote: _ancien, ...reste } = r;
  return id ? { ...reste, styleCote: id } : reste;
}
/** Enregistre les extrémités, l'alignement et le format courants comme style nommé (un nom déjà pris est remplacé). */
function enregistrerStyle(r: ReglagesPlanche, nom: string): ReglagesPlanche {
  const styles = { ...(r.stylesCote ?? {}) };
  const deja = Object.values(styles).find((s) => s.nom.toLocaleLowerCase("fr") === nom.toLocaleLowerCase("fr"));
  let id = deja?.id;
  if (!id) {
    let i = 1;
    while (styles[`style-cote-${i}`]) i++;
    id = `style-cote-${i}`;
  }
  styles[id] = { id, nom, extremites: r.extremitesCote, aligner: r.alignerCote, format: r.formatCote ?? "metres" };
  return { ...r, stylesCote: styles, styleCote: id };
}

export function PanneauInfoModele({ modele, lecture, precision, onPrecision, onReglages, onAppliquerStyle, unites, parametres, rappelSysteme, textures }: { modele: Modele; lecture: boolean; precision: number; onPrecision: (d: number) => void; onReglages: (r: ReglagesPlanche) => void; onAppliquerStyle?: (style: Id | null) => void; /** (Cas 2, lot 2) Unité d'affichage et de saisie, contrôle d'écart ; le résumé cite la précision d'affichage, et la section reçoit les réglages qui suivent. */ unites: (precision: string, suite: ReactNode) => ReactNode; /** (Cas 2, lot 2) Paramètres du projet. */ parametres?: ReactNode; /** (Cas 2, lot 5, n° 92) Rappel du système et du ±0,00. */ rappelSysteme?: ReactNode; /** (F12, lot 6) Section Textures : poids, réduction, textures manquantes. */ textures?: ReactNode }) {
  // Un dessin importé peut n'avoir qu'une partie des réglages : les autres sont ceux par défaut.
  const reglages = modele.annotations?.reglages;
  const r = useMemo<ReglagesPlanche>(() => ({ ...REGLAGES_DEFAUT, ...reglages }), [reglages]);
  const [brouillon, setBrouillon] = useState(r);
  const [nomStyle, setNomStyle] = useState("");
  // Accrochage tapé illisible : refusé avec son motif, la valeur précédente reste dans la Planche, le texte à l'écran.
  const [refusAccrochage, setRefusAccrochage] = useState<string | null>(null);
  const [ressautTexte, setRessautTexte] = useState(r.ressautMax ? String(r.ressautMax.valeur).replace(".", ",") : "");
  const [ressautSource, setRessautSource] = useState(r.ressautMax?.source ?? "");
  useEffect(() => {
    setBrouillon(r);
    setRessautTexte(r.ressautMax ? String(r.ressautMax.valeur).replace(".", ",") : "");
    setRessautSource(r.ressautMax?.source ?? "");
  }, [r]);
  const controle = useMemo(() => controlerCotes(modele, precision), [modele, precision]);
  const nbCotes = Object.keys(modele.annotations?.cotes ?? {}).length;
  const ext = (valeur: ReglagesPlanche["extremitesCote"], onChange: (v: ReglagesPlanche["extremitesCote"]) => void, nom: string) => (
    <select value={valeur} disabled={lecture} aria-label={nom} onChange={(e) => onChange(e.target.value as ReglagesPlanche["extremitesCote"])}>
      {(["aucune", "barre", "fleche-ouverte", "fleche-fermee", "point"] as const).map((v) => (
        <option key={v} value={v}>{t(`planche.infomodele.ext.${v}`)}</option>
      ))}
    </select>
  );
  const nbChaines = useMemo(() => chainesDeCotes(modele, precision).length, [modele, precision]);
  const ecartsCotes = controle.chaines.length + controle.orphelines.length + controle.horsPlage.length;
  const ressautSaisi = ressautTexte.trim() !== "";
  const ressautSansSource = ressautSaisi && ressautSource.trim() === "";
  // Ce qui est tapé mais pas encore dans la Planche : dit à côté d'« Enregistrer », donc visible sections pliées.
  const nonEnregistre = JSON.stringify(brouillon) !== JSON.stringify(r)
    || ressautTexte !== (r.ressautMax ? String(r.ressautMax.valeur).replace(".", ",") : "")
    || (ressautSaisi && ressautSource !== (r.ressautMax?.source ?? ""));
  const textePrecision = precision === 0 ? "0" : `0,${"0".repeat(precision)}`;
  return (
    <form
      className="planche-options planche-creation"
      data-planche-info-modele
      onSubmit={(e) => {
        e.preventDefault();
        const illisible = nombreIllisible(brouillon.accrochageLongueur) ? "planche.infomodele.accrochage-longueur" : nombreIllisible(brouillon.accrochageAngle) ? "planche.infomodele.accrochage-angle" : null;
        setRefusAccrochage(illisible === null ? null : t("planche.infomodele.illisible", { champ: t(illisible) }));
        if (illisible !== null) return;
        // Ressaut maximal : une valeur sans source est refusée (jamais de seuil sans origine) ; vide = non évalué.
        const v = Number(ressautTexte.trim().replace(",", "."));
        const { ressautMax: _r, ...sans } = brouillon;
        if (ressautTexte.trim() === "") onReglages(sans);
        else if (Number.isFinite(v) && v > 0 && ressautSource.trim() !== "") onReglages({ ...sans, ressautMax: { valeur: v, source: ressautSource.trim() } });
        else onReglages(brouillon);
      }}
    >
      {rappelSysteme}
      {unites(textePrecision, <>
      <p className="inspecteur-aide">{t("planche.infomodele.longueur", { precision: `0,${"0".repeat(precision)} m` })}</p>
      <label>
        {t("planche.infomodele.precision")}
        <select value={precision} onChange={(e) => onPrecision(Number(e.target.value))} data-planche-precision>
          {[0, 1, 2, 3].map((d) => (
            <option key={d} value={d}>{`0,${"0".repeat(d)}`}</option>
          ))}
        </select>
      </label>
      <label>
        {t("planche.infomodele.accrochage-longueur")}
        <ChampDecimal disabled={lecture} valeur={brouillon.accrochageLongueur ?? null} onValeur={(v) => setBrouillon({ ...brouillon, accrochageLongueur: v })} data-planche-accrochage-longueur />
      </label>
      <label>
        {t("planche.infomodele.accrochage-angle")}
        <ChampDecimal disabled={lecture} valeur={brouillon.accrochageAngle ?? null} onValeur={(v) => setBrouillon({ ...brouillon, accrochageAngle: v })} data-planche-accrochage-angle />
      </label>
      </>)}
      {refusAccrochage && <p className="planche-info-note" role="alert" data-planche-accrochage-refus>{refusAccrochage}</p>}
      {parametres}
      {/* Cas 2, lot 2 (n° 83) : ressaut maximal saisi avec sa source ; aucun seuil fourni par Fadi. */}
      <SectionPliable nom="ressaut" titre={t("planche.ressaut.titre")} alerte={ressautSansSource}
        resume={!ressautSaisi ? t("planche.section.ressaut.non-evalue") : ressautSansSource ? t("planche.section.ressaut.sans-source") : t("planche.section.ressaut.saisi", { valeur: ressautTexte.trim() })}>
      <label>
        {t("planche.ressaut.max")}
        <input inputMode="decimal" disabled={lecture} placeholder={t("planche.ressaut.placeholder")} value={ressautTexte} onKeyDown={(e) => e.stopPropagation()} onChange={(e) => setRessautTexte(e.target.value)} data-planche-ressaut-max />
      </label>
      {ressautTexte.trim() !== "" && (
        <label>
          {t("planche.ressaut.source")}
          <input disabled={lecture} value={ressautSource} onKeyDown={(e) => e.stopPropagation()} onChange={(e) => setRessautSource(e.target.value)} data-planche-ressaut-source />
        </label>
      )}
      <p className="inspecteur-aide" data-planche-ressaut-aide>{t(brouillon.ressautMax ? "planche.ressaut.saisi" : "planche.ressaut.aide", brouillon.ressautMax ? { valeur: String(brouillon.ressautMax.valeur).replace(".", ","), source: brouillon.ressautMax.source } : {})}</p>
      </SectionPliable>
      <SectionPliable nom="texte" titre={t("planche.infomodele.texte")} resume={`${t(`planche.infomodele.ext.${brouillon.extremitesTexte}`)} · ${t(`planche.infomodele.al.${brouillon.alignerTexte}`)}`}>
      <label>
        {t("planche.infomodele.extremites")}
        {ext(brouillon.extremitesTexte, (v) => setBrouillon({ ...brouillon, extremitesTexte: v }), t("planche.infomodele.extremites"))}
      </label>
      <label>
        {t("planche.infomodele.aligner")}
        <select value={brouillon.alignerTexte} disabled={lecture} onChange={(e) => setBrouillon({ ...brouillon, alignerTexte: e.target.value as ReglagesPlanche["alignerTexte"] })}>
          <option value="ecran">{t("planche.infomodele.al.ecran")}</option>
          <option value="epingle">{t("planche.infomodele.al.epingle")}</option>
        </select>
      </label>
      </SectionPliable>
      <SectionPliable nom="cotes" titre={t("planche.infomodele.cotes")} resume={`${t(`planche.infomodele.format.${brouillon.formatCote ?? "metres"}`)} · ${t(`planche.infomodele.ext.${brouillon.extremitesCote}`)} · ${t(`planche.infomodele.al.${brouillon.alignerCote}`)}`}>
      <label>
        {t("planche.infomodele.extremites")}
        {ext(brouillon.extremitesCote, (v) => setBrouillon({ ...brouillon, extremitesCote: v }), t("planche.infomodele.extremites"))}
      </label>
      <label>
        {t("planche.infomodele.aligner")}
        <select value={brouillon.alignerCote} disabled={lecture} onChange={(e) => setBrouillon({ ...brouillon, alignerCote: e.target.value as ReglagesPlanche["alignerCote"] })}>
          {(["dessus", "centre", "exterieur", "ecran"] as const).map((v) => (
            <option key={v} value={v}>{t(`planche.infomodele.al.${v}`)}</option>
          ))}
        </select>
      </label>
      <label>
        {t("planche.infomodele.format")}
        <select value={brouillon.formatCote ?? "metres"} disabled={lecture} onChange={(e) => setBrouillon({ ...brouillon, formatCote: e.target.value as FormatCote })} data-planche-format-cote>
          {(["metres", "metres-mm", "centimetres"] as const).map((v) => (
            <option key={v} value={v}>{t(`planche.infomodele.format.${v}`)}</option>
          ))}
        </select>
      </label>
      <label>
        {t("planche.infomodele.style-cote")}
        <select value={brouillon.styleCote ?? ""} disabled={lecture} onChange={(e) => setBrouillon(avecStyleParDefaut(brouillon, e.target.value || null))} data-planche-style-cote>
          <option value="">{t("planche.infomodele.style-cote.reglages")}</option>
          {Object.values(brouillon.stylesCote ?? {}).map((st) => (
            <option key={st.id} value={st.id} translate="no">{st.nom}</option>
          ))}
        </select>
      </label>
      <div className="planche-debit-barre">
        <input value={nomStyle} disabled={lecture} placeholder={t("planche.infomodele.style-cote.nom")} aria-label={t("planche.infomodele.style-cote.nom")} onChange={(e) => setNomStyle(e.target.value)} data-planche-style-cote-nom />
        <button type="button" disabled={lecture || nomStyle.trim() === ""} onClick={() => {
          setBrouillon(enregistrerStyle(brouillon, nomStyle.trim()));
          setNomStyle("");
        }} data-planche-style-cote-enregistrer>{t("planche.infomodele.style-cote.enregistrer")}</button>
      </div>
      {onAppliquerStyle && (
        <button type="button" disabled={lecture || nbCotes === 0} onClick={() => onAppliquerStyle(brouillon.styleCote ?? null)} data-planche-style-cote-appliquer>
          {t("planche.infomodele.style-cote.appliquer", { nombre: String(nbCotes) })}
        </button>
      )}
      </SectionPliable>
      <SectionPliable nom="controle-chaines" titre={t("planche.infomodele.controle-chaines")} alerte={ecartsCotes > 0}
        resume={ecartsCotes > 0 ? t(ecartsCotes === 1 ? "planche.section.ecarts.un" : "planche.section.ecarts", { n: String(ecartsCotes) }) : t(nbChaines === 0 ? "planche.section.chaines.aucune" : "planche.section.ecarts.aucun")}>
      {controle.chaines.length === 0 && controle.orphelines.length === 0 && controle.horsPlage.length === 0 ? (
        <p className="inspecteur-aide" data-planche-controle-chaines={nbChaines === 0 ? "aucune" : "ok"}>{t(nbChaines === 0 ? "planche.section.chaines.aucune-aide" : "planche.infomodele.controle-chaines.ok")}</p>
      ) : (
        <ul className="planche-controle-points" data-planche-controle-chaines={controle.chaines.length}>
          {controle.chaines.map((ch) => (
            <li key={ch.total} className="planche-info-cote-alerte">
              {t("planche.infomodele.controle-chaines.ecart", { partielles: String(ch.partielles.length), ecart: `${Math.abs(ch.ecart * 1000).toFixed(0)} mm` })}
            </li>
          ))}
          {controle.orphelines.length > 0 && <li className="planche-info-cote-alerte">{t("planche.cote.orphelines.nombre", { nombre: String(controle.orphelines.length) })}</li>}
          {controle.horsPlage.length > 0 && <li className="planche-info-cote-alerte">{t("planche.cote.hors-plage.nombre", { nombre: String(controle.horsPlage.length) })}</li>}
        </ul>
      )}
      <p className="inspecteur-aide">{t("planche.infomodele.arrondi")}</p>
      <p className="inspecteur-aide">{t("planche.infomodele.police")}</p>
      </SectionPliable>
      {textures && <section className="planche-textures-modele-section" data-planche-info-textures>{textures}</section>}
      <div className="planche-info-enregistrer">
        <p role="status" data-planche-reglages-etat={nonEnregistre ? "non-enregistres" : "enregistres"}>{nonEnregistre && <><IconeSandbox nom="constatAttention" /> {t("planche.section.non-enregistre")}</>}</p>
        <button type="submit" className={nonEnregistre ? "est-principal" : undefined} disabled={lecture} data-planche-reglages-enregistrer>{t("planche.composants.enregistrer")}</button>
      </div>
    </form>
  );
}

// ---------------------------------------------------------------------------------------------------------------
// Navigateur (arbre des contextes)

/** Glisser-déposer d'un objet du Navigateur (O-4) : objet glissé et contexte qui le contient. */
const TYPE_GLISSE = "application/x-fadi-planche-objet";

/** Entier écrit en français (« 3 030 ») ; la traduction de l'interface le rend « 3,030 » en anglais, comme partout dans Fadi. */
const entierFr = (n: number) => n.toLocaleString("fr-FR");

export function NavigateurPlanche({
  modele, selection, dans, cheminContexte, lecture, isolement, commandes = [], renommage = null,
  onSelectionner, onEntrer, onCibler, onMasquer, onSupprimer, onRenommer, onFinRenommage, onDeplacer,
  onDemarrerRenommage, onRemonter, onIsoler,
}: {
  modele: Modele;
  selection: readonly Id[];
  dans: Id | undefined;
  cheminContexte: readonly Id[];
  lecture: boolean;
  isolement: { readonly chemin: readonly Id[]; readonly ids: readonly Id[] } | null;
  commandes?: readonly { id: string; picto: DescriptionPictogramme; nom: string; raccourci: string; motif: string | null; executer: () => void }[];
  renommage?: readonly Id[] | null;
  onSelectionner: (id: Id, dans: Id | undefined, chemin?: readonly Id[]) => void;
  onEntrer: (id: Id | undefined, chemin?: readonly Id[]) => void;
  onCibler: (id: Id, chemin: readonly Id[]) => void;
  onMasquer: (id: Id, dans: Id | undefined, masquee: boolean) => void;
  onSupprimer: (id: Id, dans: Id | undefined) => void;
  onRenommer?: (id: Id, dans: Id | undefined, nom: string) => void;
  onFinRenommage?: () => void;
  /** F05.3 : ranger `id` (chemin `source`) dans le contexte au chemin `cible` (vide : la racine). */
  onDeplacer?: (id: Id, source: readonly Id[], cible: readonly Id[]) => void;
  onDemarrerRenommage: (chemin: readonly Id[]) => void;
  onRemonter: (chemin: readonly Id[]) => void;
  onIsoler: (id: Id, cheminParent: readonly Id[]) => void;
}) {
  const [filtres, setFiltres] = useState<FiltresNavigateur>(FILTRES_VIDES);
  const [filtresOuverts, setFiltresOuverts] = useState(false);
  const [deplies, setDeplies] = useState<Set<string>>(() => new Set());
  const [survol, setSurvol] = useState<{ cle: string; zone: "dans" | "avant" | "apres" } | null>(null);
  const [menu, setMenu] = useState<{ cle: string; x: number; y: number; alignerADroite: boolean } | null>(null);
  const refMenu = useRef<HTMLDivElement>(null);
  const boutonMenu = useRef<HTMLButtonElement | null>(null);
  const glisse = useRef<{ chemin: readonly Id[]; modele: Modele } | null>(null);
  const zoneNavigateur = useRef<HTMLDivElement | null>(null);
  const tactile = useRef<{ pointer: number; depart:{x:number;y:number}; chemin:readonly Id[]; modele: Modele; timer: ReturnType<typeof setTimeout>; actif:boolean } | null>(null);
  const [tenuTactile, setTenuTactile] = useState(false);
  useEffect(() => () => { if (tactile.current) clearTimeout(tactile.current.timer); }, []);
  const nomObjet = t("planche.navigateur.objet-sans-nom");
  const arbre = useMemo(() => parcoursNavigateur(modele, filtres, deplies, nomObjet), [modele, filtres, deplies, nomObjet]);
  const choix = new Set(selection.map((id) => cleCheminNavigateur([...cheminContexte, id])));
  const cleRenommage = renommage ? cleCheminNavigateur(renommage) : null;
  const cleContexte = cleCheminNavigateur(cheminContexte);
  const cleSuivi = JSON.stringify([cheminContexte, [...selection].sort()]);
  const ancienSuivi = useRef<string | null>(null);
  useEffect(() => {
    if (ancienSuivi.current === cleSuivi) return;
    ancienSuivi.current = cleSuivi;
    if (selection.length && cheminContexte.length) setDeplies((s) => deplierAncetresNavigateur(s, cheminContexte));
  }, [cleSuivi, cheminContexte, selection]);
  useEffect(() => {
    if (renommage && renommage.length > 1) setDeplies((s) => deplierAncetresNavigateur(s, renommage.slice(0, -1)));
  }, [renommage]);
  const nombreFiltres = Object.values(filtres).filter((v) => v.trim()).length;
  const nombreResultats = arbre.filter((n) => n.correspond).length;
  // B21 (F5-008) : un très gros arbre (import 3D) est rendu peu à peu ; recherche, filtres et compte portent sur l'arbre
  // entier, et une ligne choisie (sélection, renommage, menu) est toujours rendue, même loin dans l'arbre.
  const cleAffichage = JSON.stringify(filtres);
  const [affichage, setAffichage] = useState({ cle: cleAffichage, limite: PREMIERES_LIGNES });
  const limiteBase = affichage.cle === cleAffichage ? affichage.limite : PREMIERES_LIGNES;
  const clesRequises = new Set(choix);
  if (cleRenommage) clesRequises.add(cleRenommage);
  if (menu) clesRequises.add(menu.cle);
  const indexRequis: number[] = [];
  let aReveler: string | null = null;
  if (clesRequises.size && arbre.length > limiteBase) arbre.forEach((n, i) => {
    const cle = cleCheminNavigateur(n.chemin);
    if (!clesRequises.has(cle)) return;
    indexRequis.push(i);
    if (i >= limiteBase && aReveler === null) aReveler = cle;
  });
  const limite = Math.min(limiteBase, arbre.length);
  const horsLimite = requisesHorsLimite(limite, arbre.length, indexRequis);
  const lignes: { n: (typeof arbre)[number]; ecart: number }[] = (limite < arbre.length ? arbre.slice(0, limite) : arbre).map((n) => ({ n, ecart: 0 }));
  for (const h of horsLimite) lignes.push({ n: arbre[h.index]!, ecart: h.ecart });
  useEffect(() => {
    if (limite >= arbre.length) return;
    const pause = setTimeout(() => setAffichage({ cle: cleAffichage, limite: limiteSuivante(limite, arbre.length) }), 0);
    return () => clearTimeout(pause);
  }, [limite, arbre.length, cleAffichage]);
  useEffect(() => {
    if (!aReveler) return;
    zoneNavigateur.current?.querySelector(`[data-planche-navigateur-chemin='${CSS.escape(aReveler)}']`)?.scrollIntoView({ block: "nearest" });
  }, [aReveler]);
  // Tant que l'affichage avance, la ligne choisie loin dans l'arbre reste à sa place à l'écran : chaque tranche ajoutée
  // au-dessus d'elle est compensée par le défilement de la zone qui la contient, la dernière comprise.
  const ligneSuivie = useRef<{ cle: string; position: number; affichage: string } | null>(null);
  const cleSuivie = horsLimite[0] ? cleCheminNavigateur(arbre[horsLimite[0].index]!.chemin)
    : ligneSuivie.current && (limite < arbre.length || ligneSuivie.current.affichage === cleAffichage) && clesRequises.has(ligneSuivie.current.cle) ? ligneSuivie.current.cle : null;
  useLayoutEffect(() => {
    const el = cleSuivie ? zoneNavigateur.current?.querySelector<HTMLElement>(`[data-planche-navigateur-chemin='${CSS.escape(cleSuivie)}']`) : null;
    if (!el || !cleSuivie) { ligneSuivie.current = null; return; }
    let zone: HTMLElement | null = el.parentElement;
    while (zone && !/auto|scroll/.test(getComputedStyle(zone).overflowY)) zone = zone.parentElement;
    // Position dans le contenu défilant : ni un défilement de la personne ni le glissement du panneau qui s'ouvre ne la
    // changent, une tranche ajoutée au-dessus oui.
    const position = () => el.getBoundingClientRect().top - (zone?.getBoundingClientRect().top ?? 0) + (zone?.scrollTop ?? 0);
    // L'ancrage de défilement du navigateur compenserait une seconde fois le même décalage : il attend la fin du suivi.
    if (zone) zone.style.overflowAnchor = "none";
    if (zone && ligneSuivie.current?.cle === cleSuivie) zone.scrollTop += position() - ligneSuivie.current.position;
    // L'arbre est entier : le suivi s'arrête, un changement ultérieur ne fait plus défiler la zone.
    ligneSuivie.current = limite < arbre.length ? { cle: cleSuivie, position: position(), affichage: cleAffichage } : null;
    const suivie = zone;
    return () => { if (suivie) suivie.style.overflowAnchor = ""; };
  });
  const selectionHorsFiltres = nombreFiltres > 0 && selection.some((id) => {
    let contexteSelection = modele.racine;
    for (const parent of cheminContexte) {
      const occ = contexteSelection.occurrences[parent];
      const definition = occ && modele.definitions[occ.definition];
      if (!definition) return false;
      contexteSelection = definition.contenu;
    }
    if (!contexteSelection.occurrences[id]) return false;
    return !arbre.some((n) => n.correspond && n.id === id && cleCheminNavigateur(n.chemin.slice(0, -1)) === cleContexte);
  });
  const filtrer = <K extends keyof FiltresNavigateur>(cle: K, valeur: FiltresNavigateur[K]) => {
    setMenu(null);
    setFiltres((f) => ({ ...f, [cle]: valeur }));
  };
  const fermerMenu = (rendreFocus: boolean) => {
    setMenu(null);
    if (rendreFocus) boutonMenu.current?.focus();
  };
  const ouvrirMenu = (cle: string, declencheur: HTMLButtonElement, x?: number, y?: number) => {
    boutonMenu.current = declencheur;
    const r = declencheur.getBoundingClientRect();
    setMenu({ cle, x: x ?? r.right, y: y ?? r.bottom, alignerADroite: x === undefined });
  };
  useLayoutEffect(() => {
    const ref = refMenu.current;
    const w = ref?.ownerDocument.defaultView;
    if (!menu || !ref || !w) return;
    const placer = () => {
      const { width, height } = ref.getBoundingClientRect();
      const reserve = Number.parseFloat(w.getComputedStyle(ref).getPropertyValue("--fd-barre-bas-reelle")) || 0;
      const x = menu.alignerADroite ? menu.x - width : menu.x;
      ref.style.left = `${Math.max(8, Math.min(x, w.innerWidth - width - 8))}px`;
      ref.style.top = `${Math.max(8, Math.min(menu.y, w.innerHeight - reserve - height - 8))}px`;
    };
    placer();
    w.addEventListener("resize", placer);
    return () => w.removeEventListener("resize", placer);
  }, [menu]);
  useEffect(() => {
    if (!menu || !refMenu.current) return;
    const ref = refMenu.current;
    const doc = ref.ownerDocument;
    ref.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
    const deplacer = (e: PointerEvent) => {
      if (!ref.contains(e.target as Node) && !boutonMenu.current?.contains(e.target as Node)) setMenu(null);
    };
    doc.addEventListener("pointerdown", deplacer, true);
    return () => doc.removeEventListener("pointerdown", deplacer, true);
  }, [menu]);
  const ligneMenu = menu && arbre.find((n) => cleCheminNavigateur(n.chemin) === menu.cle);
  const isoleLigne = (id: Id, chemin: readonly Id[]) => isolement?.ids.length === 1 && isolement.ids[0] === id && cleCheminNavigateur(isolement.chemin) === cleCheminNavigateur(chemin);
  const balises = Object.values(modele.annotations?.balises ?? {}).sort((a, b) => a.nom.localeCompare(b.nom));
  /** Zone de dépôt d'une ligne : bord haut / bas = à côté (même parent), milieu = dedans. */
  const zoneDe = (e: EvenementGlisse<HTMLElement>): "dans" | "avant" | "apres" => {
    const r = e.currentTarget.getBoundingClientRect();
    const y = (e.clientY - r.top) / Math.max(1, r.height);
    return y < 0.25 ? "avant" : y > 0.75 ? "apres" : "dans";
  };
  const deposer = (vers: readonly Id[]) => {
    const g = glisse.current;
    glisse.current = null;
    setSurvol(null);
    if (!g || g.modele !== modele || !onDeplacer || !depotRangementValide(g.chemin,vers)) return;
    onDeplacer(g.chemin.at(-1)!, g.chemin.slice(0,-1), vers);
  };
  const cibleAuPoint = (x: number,y: number) => {
    const e = document.elementFromPoint(x,y)?.closest<HTMLElement>("[data-planche-navigateur-chemin], [data-planche-navigateur-racine]");
    if (!e || !zoneNavigateur.current?.contains(e)) return null;
    if (e.hasAttribute("data-planche-navigateur-racine")) return { vers: [] as readonly Id[], ligne: "racine", zone: "dans" as const };
    const ligne = e.dataset.plancheNavigateurChemin;
    const n = arbre.find((a)=>cleCibleRangement(a.chemin) === ligne);
    if (!n || !ligne) return null;
    const r=e.getBoundingClientRect();
    const ratio=(y-r.top)/Math.max(1,r.height);
    const zone=ratio<.25?"avant":ratio>.75?"apres":"dans";
    if (zone === "dans" && n.verrouille) return null;
    return { vers: zone === "dans" ? n.chemin : n.chemin.slice(0,-1), ligne, zone } as const;
  };
  const effacerTactile = () => {
    if (tactile.current) clearTimeout(tactile.current.timer);
    tactile.current=null; setTenuTactile(false); setSurvol(null);
  };
  const appuiTactile = (e: EvenementPointeur<HTMLElement>, chemin: readonly Id[]) => {
    if (e.pointerType !== "touch" || !e.isPrimary || tactile.current || lecture || !onDeplacer) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    const g = { pointer:e.pointerId, depart:{x:e.clientX,y:e.clientY}, chemin, modele, actif:false,
      timer: setTimeout(() => {
        if (tactile.current !== g) return;
        g.actif=true; setTenuTactile(true);
      }, DELAI_RANGEMENT_TACTILE_MS) };
    tactile.current=g;
  };
  const mouvementTactile = (e: EvenementPointeur<HTMLElement>) => {
    const g=tactile.current;
    if (!g || g.pointer!==e.pointerId) return;
    if (!g.actif && mouvementPremature(g.depart,{x:e.clientX,y:e.clientY})) { effacerTactile(); return; }
    if (!g.actif) return;
    const c=cibleAuPoint(e.clientX,e.clientY);
    setSurvol(c && depotRangementValide(g.chemin,c.vers) ? {cle:c.ligne,zone:c.zone} : null);
  };
  useEffect(() => {
    if (!tenuTactile) return;
    const echapper = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); effacerTactile(); }
    };
    window.addEventListener("keydown", echapper, true);
    return () => window.removeEventListener("keydown", echapper, true);
  }, [tenuTactile]);
  const relacheTactile = (e: EvenementPointeur<HTMLElement>) => {
    const g=tactile.current;
    if (!g || g.pointer!==e.pointerId) return;
    const c=g.actif ? cibleAuPoint(e.clientX,e.clientY) : null;
    effacerTactile();
    if (!c || g.modele !== modele || lecture || !depotRangementValide(g.chemin,c.vers)) return;
    onDeplacer?.(g.chemin.at(-1)!,g.chemin.slice(0,-1),c.vers);
  };
  return (
    <div className="planche-navigateur" data-planche-navigateur ref={zoneNavigateur}
      onKeyDown={(e) => { if (e.key === "Escape" && tactile.current) { e.preventDefault(); e.stopPropagation(); effacerTactile(); } }}>
      {tenuTactile && <p role="status" data-planche-rangement-tactile-actif>{t("planche.f05.rangement.tactile-actif")}</p>}
      {commandes.length > 0 && (
        <div className="planche-navigateur-barre" role="toolbar" aria-label={t("planche.navigateur.barre")} data-planche-navigateur-barre>
          {commandes.map((c) => (
            <button
              key={c.id}
              type="button"
              className="canevas-icone"
              disabled={c.motif !== null}
              aria-label={c.nom}
              title={c.motif ? `${c.nom} — ${c.motif}` : `${c.nom} (${afficherRaccourci(c.raccourci)})`}
              onClick={c.executer}
              data-planche-commande={c.id}
            >
              <Pictogramme picto={c.picto} />
            </button>
          ))}
        </div>
      )}
      <div className="planche-champ-effacable">
        <input value={filtres.texte} onChange={(e) => filtrer("texte", e.target.value)} placeholder={t("planche.navigateur.rechercher")} aria-label={t("planche.navigateur.rechercher")} autoComplete="off" />
        <button type="button" aria-expanded={filtresOuverts} onClick={() => setFiltresOuverts(!filtresOuverts)} data-planche-navigateur-filtres>{t("planche.navigateur.filtres")}{nombreFiltres > 0 && ` (${nombreFiltres})`}</button>
      </div>
      {filtresOuverts && (
        <div className="planche-navigateur-filtres">
          <label>{t("planche.navigateur.type")}<select value={filtres.genre} data-planche-navigateur-filtre="genre" onChange={(e) => filtrer("genre", e.target.value as FiltresNavigateur["genre"])}>
            <option value="">{t("planche.navigateur.tous")}</option><option value="groupe">{t("planche.navigateur.groupe")}</option><option value="composant">{t("planche.navigateur.composant")}</option>
          </select></label>
          <label>{t("planche.navigateur.balise")}<select value={filtres.balise} data-planche-navigateur-filtre="balise" onChange={(e) => filtrer("balise", e.target.value)}>
            <option value="">{t("planche.navigateur.toutes")}</option><option value={SANS_BALISE_NAVIGATEUR}>{t("planche.navigateur.sans-balise")}</option>
            {balises.map((b) => <option key={b.id} value={b.id} translate="no">{b.nom}</option>)}
          </select></label>
          <label>{t("planche.navigateur.visibilite")}<select value={filtres.visibilite} data-planche-navigateur-filtre="visibilite" onChange={(e) => filtrer("visibilite", e.target.value as FiltresNavigateur["visibilite"])}>
            <option value="">{t("planche.navigateur.tous")}</option><option value="visible">{t("planche.navigateur.visible")}</option><option value="masque">{t("planche.info.masque")}</option>
          </select></label>
          <label>{t("planche.navigateur.verrou")}<select value={filtres.verrou} data-planche-navigateur-filtre="verrou" onChange={(e) => filtrer("verrou", e.target.value as FiltresNavigateur["verrou"])}>
            <option value="">{t("planche.navigateur.tous")}</option><option value="libre">{t("planche.navigateur.libre")}</option><option value="verrouille">{t("planche.info.verrouille")}</option>
          </select></label>
          <button type="button" onClick={() => setFiltres(FILTRES_VIDES)} disabled={!nombreFiltres} data-planche-navigateur-effacer-filtres>{t("planche.navigateur.effacer-filtres")}</button>
        </div>
      )}
      {nombreFiltres > 0 && <span role="status" className="inspecteur-aide">{t("planche.navigateur.resultats", { nombre: String(nombreResultats) })}</span>}
      {selectionHorsFiltres && <p className="inspecteur-aide">{t("planche.navigateur.hors-filtres")} <button type="button" onClick={() => setFiltres(FILTRES_VIDES)}>{t("planche.navigateur.reveler-selection")}</button></p>}
      {limite < arbre.length && <p className="inspecteur-aide" data-planche-navigateur-progression>{t("planche.navigateur.affichage-progressif", { affichees: entierFr(limite), total: entierFr(arbre.length) })}</p>}
      <ul role="tree" aria-busy={limite < arbre.length || undefined}>
        <li
          role="treeitem"
          aria-selected={dans === undefined}
          className={`${dans === undefined ? "est-actif" : ""}${survol?.cle === "racine" ? " est-cible" : ""}`}
          data-planche-navigateur-racine
          onDragOver={(e) => {
            if (!glisse.current || !depotRangementValide(glisse.current.chemin, [])) return;
            e.preventDefault();
            setSurvol({ cle: "racine", zone: "dans" });
          }}
          onDragLeave={() => setSurvol(null)}
          onDrop={(e) => {
            e.preventDefault();
            deposer([]);
          }}
        >
          <button type="button" className="planche-ligne-choix" onClick={() => onEntrer(undefined)}>{t("planche.navigateur.racine")}</button>
        </li>
        {arbre.length === 0 && <li className="inspecteur-aide">{t("planche.navigateur.vide")}</li>}
        {lignes.map(({ n, ecart }) => {
          const cle = cleCheminNavigateur(n.chemin);
          const cible = survol?.cle === cle ? ` est-cible-${survol.zone}` : "";
          return (<Fragment key={cle}>
            {ecart > 0 && <li role="none" className="inspecteur-aide" data-planche-navigateur-ecart>{ecart === 1 ? t("planche.navigateur.lignes-a-venir-une") : t("planche.navigateur.lignes-a-venir", { nombre: entierFr(ecart) })}</li>}
            <li
              key={cle} role="treeitem" aria-selected={choix.has(cle)} aria-level={n.profondeur + 1}
              aria-expanded={n.enfants > 0 ? n.deployee : undefined}
              className={`${choix.has(cle) ? "est-actif" : ""}${cleContexte === cle ? " est-ouvert" : ""}${n.correspond ? "" : " est-parent-de-resultat"}${cible}`}
              style={{ paddingLeft: `${Math.min(n.profondeur, 12) * 0.9}rem` }}
              data-planche-navigateur-objet={n.id} data-planche-navigateur-chemin={cle}
              data-planche-navigateur-correspond={String(n.correspond)}
              draggable={!lecture && !n.verrouille && cleRenommage !== cle && onDeplacer !== undefined}
              onDragStart={(e) => {
                glisse.current = { chemin:n.chemin, modele };
                e.dataTransfer.setData(TYPE_GLISSE, n.id);
                e.dataTransfer.effectAllowed = "move";
              }}
              onDragEnd={() => { glisse.current = null; setSurvol(null); }}
              onDragOver={(e) => {
                const g = glisse.current;
                if (!g) return;
                const zone = zoneDe(e);
                const vers=zone === "dans" ? n.chemin : n.chemin.slice(0,-1);
                if ((zone === "dans" && n.verrouille) || !depotRangementValide(g.chemin,vers)) return;
                e.preventDefault();
                e.dataTransfer.dropEffect = "move";
                setSurvol({ cle, zone });
              }}
              onDragLeave={() => setSurvol((s) => (s?.cle === cle ? null : s))}
              onDrop={(e) => {
                e.preventDefault();
                const zone = survol?.cle === cle ? survol.zone : zoneDe(e);
                if (zone !== "dans" || !n.verrouille) deposer(zone === "dans" ? n.chemin : n.chemin.slice(0,-1));
              }}
              onContextMenu={(e) => {
                if ((e.target as HTMLElement).closest("input")) return;
                const bouton = e.currentTarget.querySelector<HTMLButtonElement>("[data-planche-navigateur-menu-bouton]");
                if (!bouton) return;
                e.preventDefault();
                e.stopPropagation();
                ouvrirMenu(cle, bouton, e.clientX, e.clientY);
              }}
            >
              {!lecture && !n.verrouille && onDeplacer && cleRenommage !== cle &&
                <span role="img" className="planche-navigateur-poignee-tactile" aria-label={t("planche.f05.rangement.tactile")}
                  data-planche-rangement-tactile onContextMenu={(e) => e.preventDefault()}
                  onPointerDown={(e) => appuiTactile(e,n.chemin)} onPointerMove={mouvementTactile} onPointerUp={relacheTactile}
                  onPointerCancel={effacerTactile} onLostPointerCapture={effacerTactile}>
                  <IconeSandbox nom="poignee" />
                </span>}
              <button type="button" className="canevas-icone planche-deplier" aria-label={t(n.deployee ? "planche.navigateur.replier" : "planche.navigateur.deplier")} disabled={n.enfants === 0 || nombreFiltres > 0} onClick={() => setDeplies((s) => {
                const prochain = new Set(s);
                if (prochain.has(cle)) prochain.delete(cle); else prochain.add(cle);
                return prochain;
              })}>
                {n.enfants === 0 ? <span aria-hidden="true" /> : n.deployee ? <IconeSandbox nom="menu" /> : <IconeSandbox nom="sousMenu" />}
              </button>
              {cleRenommage === cle ? (
                <ChampRenommer nom={n.nomPropre} onValider={(nom) => { onRenommer?.(n.id, n.parent, nom); onFinRenommage?.(); }} onAnnuler={() => onFinRenommage?.()} />
              ) : (
                <button type="button" className="planche-ligne-choix" onClick={() => onSelectionner(n.id, n.parent, n.chemin.slice(0, -1))} onDoubleClick={() => !n.verrouille && onEntrer(n.id, n.chemin)} title={n.verrouille ? t("planche.navigateur.verrouille") : `${t("planche.navigateur.entrer")} — ${t("planche.navigateur.glisser")}`}>
                  <IconeSandbox nom={n.genre === "composant" ? "typeComposant" : "typeGroupe"} /> <span translate="no">{n.nom}</span>
                  {n.balise && <span className="planche-navigateur-balise" data-planche-navigateur-balise={n.balise}>
                    {n.couleurBalise && <span aria-hidden="true" style={{ backgroundColor: n.couleurBalise }} />}
                    {n.nomBalise ?? t("planche.navigateur.balise-inconnue")}
                  </span>}
                  {n.verrouille && <span role="img" aria-label={t("planche.info.verrouille")}> <IconeSandbox nom="verrou" /></span>}
                  {n.masqueEffectif && <span className="inspecteur-aide"> ({t("planche.info.masque")})</span>}
                </button>
              )}
              <button type="button" className="canevas-icone planche-navigateur-menu-ligne" aria-label={t("planche.navigateur.menu-ligne", { nom: citer(n.nom) })} aria-haspopup="menu" aria-expanded={menu?.cle === cle} data-planche-navigateur-menu-bouton
                onClick={(e) => menu?.cle === cle ? fermerMenu(true) : ouvrirMenu(cle, e.currentTarget)}
                onKeyDown={(e) => {
                  if (e.key === "ArrowDown" || e.key === "ContextMenu" || (e.key === "F10" && e.shiftKey)) {
                    e.preventDefault(); e.stopPropagation(); ouvrirMenu(cle, e.currentTarget);
                  }
                }}><IconeSandbox nom="plusOutils" /></button>
            </li>
          </Fragment>);
        })}
      </ul>
      {menu && ligneMenu && (() => {
        const n = ligneMenu;
        const cheminParent = n.chemin.slice(0, -1);
        const dejaIsole = isoleLigne(n.id, cheminParent);
        const modifier = lecture ? "planche.objets.motif.lecture" : n.verrouille ? "planche.objets.motif.verrouille" : null;
        const remonter = disponibiliteRemonteeNavigateur(modele, n.chemin, lecture).motif;
        const executer = {
          cibler: () => onCibler(n.id, n.chemin),
          renommer: () => onDemarrerRenommage(n.chemin),
          remonter: () => onRemonter(n.chemin),
          isoler: () => onIsoler(n.id, cheminParent),
          masquer: () => onMasquer(n.id, n.parent, !n.masquee),
          supprimer: () => onSupprimer(n.id, n.parent),
        };
        return (
          <div ref={refMenu} role="menu" aria-label={t("planche.navigateur.menu-ligne", { nom: citer(n.nom) })} className="planche-menu planche-navigateur-menu" data-planche-navigateur-menu
            onBlur={(e) => { if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget) && e.relatedTarget !== boutonMenu.current) fermerMenu(false); }}
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key === "Escape") { e.preventDefault(); fermerMenu(true); return; }
              if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key)) return;
              e.preventDefault();
              const items = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>("[role=menuitem]"));
              const i = items.findIndex((item) => item === e.target);
              const suivant = e.key === "Home" ? 0 : e.key === "End" ? items.length - 1 : (i + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length;
              items[suivant]?.focus();
            }}>
            <ul role="none">
              {COMMANDES_LIGNE_NAVIGATEUR.map(({ id, libelle }) => {
                const motif = id === "remonter" ? remonter : id === "cibler" || id === "isoler" ? null : modifier;
                const action = id === "isoler" && dejaIsole ? "planche.menu.quitter-isolement" : id === "masquer" && n.masquee ? "planche.menu.afficher" : libelle;
                return <li key={id} role="none"><button type="button" tabIndex={-1} role="menuitem" aria-disabled={!!motif} data-planche-navigateur-action={id} onClick={() => {
                  if (motif) return;
                  fermerMenu(id !== "renommer");
                  executer[id]();
                }}>{id === "remonter" && <Pictogramme picto={PICTO_REMONTER} />}{t(action)}{motif && <small>{t(motif)}</small>}</button></li>;
              })}
            </ul>
          </div>
        );
      })()}
    </div>
  );
}

/** Champ de renommage en place (Entrée valide, Échap annule, la sortie du champ valide). */
function ChampRenommer({ nom, onValider, onAnnuler }: { nom: string; onValider: (nom: string) => void; onAnnuler: () => void }) {
  const [valeur, setValeur] = useState(nom);
  const champ = useRef<HTMLInputElement | null>(null);
  const fini = useRef(false);
  useEffect(() => {
    champ.current?.focus();
    champ.current?.select();
  }, []);
  const terminer = (garder: boolean) => {
    if (fini.current) return;
    fini.current = true;
    if (garder) onValider(valeur.trim());
    else onAnnuler();
  };
  return (
    <input
      ref={champ}
      className="planche-navigateur-nom"
      value={valeur}
      aria-label={t("planche.navigateur.nom")}
      autoComplete="off"
      data-planche-navigateur-nom
      onChange={(e) => setValeur(e.target.value)}
      onBlur={() => terminer(true)}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Enter") {
          e.preventDefault();
          terminer(true);
        } else if (e.key === "Escape") {
          e.preventDefault();
          terminer(false);
        }
      }}
    />
  );
}

/** « Déplacer vers un groupe… » (O-4) : liste des cibles possibles, la racine en tête ; un clic range la sélection. */
export function DialogueDeplacer({ cibles, onChoisir, onAnnuler }: { cibles: readonly { id: string | undefined; chemin: readonly string[]; nom: string; profondeur: number; apercu: { instances: number; effectif: number; libres: number } }[]; onChoisir: (chemin: readonly string[]) => void; onAnnuler: () => void }) {
  const premier = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    premier.current?.focus();
  }, []);
  return (
    <div className="planche-recherche-fond" onPointerDown={(e) => e.target === e.currentTarget && onAnnuler()}>
      <div
        className="planche-recherche planche-dialogue"
        role="dialog"
        aria-modal="true"
        aria-label={t("planche.deplacer.titre")}
        data-planche-deplacer
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.preventDefault();
            e.stopPropagation();
            onAnnuler();
          }
        }}
      >
        <h3>{t("planche.deplacer.titre")}</h3>
        <p className="inspecteur-aide">{cibles.length ? t("planche.deplacer.aide") : t("planche.deplacer.aucune")}</p>
        {cibles[0] && cibles[0].apercu.libres>0 && <p>{t("planche.f05.rangement.libres",{nombre:String(cibles[0].apercu.libres)})}</p>}
        <ul className="planche-deplacer-liste">
          {cibles.map((c, i) => (
            <li key={cleCibleRangement(c.chemin)} style={{ paddingLeft: `${c.profondeur * 0.9}rem` }}>
              <button type="button" ref={i === 0 ? premier : undefined} className="planche-ligne-choix" onClick={() => onChoisir(c.chemin)} data-planche-deplacer-cible={c.id ?? "racine"}>
                {c.id ? <span translate="no">{c.nom}</span> : c.nom} {c.apercu.instances > 1 && <span className="inspecteur-aide">({t("planche.f05.rangement.instances", { nombre: String(c.apercu.instances) })})</span>}
              </button>
            </li>
          ))}
        </ul>
        <button type="button" onClick={onAnnuler} data-planche-deplacer-annuler>{t("planche.deplacer.annuler")}</button>
      </div>
    </div>
  );
}

/** Étape de confirmation commune au clavier, glisser souris et glisser tactile. */
export function DialogueRangementPartage({ nom, effectif, instances, libres, peutToutes, peutUnique, onAnnuler, onChoisir }: {
  nom: string; effectif: number; instances: number; libres: number; peutToutes: boolean; peutUnique: boolean;
  onAnnuler: () => void; onChoisir: (mode: ChoixRangement) => void;
}) {
  const annuler=useRef<HTMLButtonElement|null>(null);
  useEffect(()=>{ annuler.current?.focus(); },[]);
  return <div className="planche-recherche-fond" onPointerDown={(e)=>e.target===e.currentTarget && onAnnuler()}>
    <div className="planche-recherche planche-dialogue" role="dialog" aria-modal="true"
      aria-label={t("planche.f05.rangement.titre-partage")} data-planche-rangement-partage onKeyDown={(e)=>{
        if (e.key==="Escape") { e.preventDefault(); e.stopPropagation(); onAnnuler(); }
      }}>
      <h3>{t("planche.f05.rangement.titre-partage")}</h3>
      <p>{t("planche.f05.rangement.apercu",{nom,objets:String(effectif),instances:String(instances)})}</p>
      {libres>0 && <p>{t("planche.f05.rangement.libres",{nombre:String(libres)})}</p>}
      {(!peutToutes || !peutUnique) && <p role="status">{t(!peutToutes ? "planche.f05.rangement.erreur.bim-partage" : "planche.f05.rangement.erreur.bim-unique")}</p>}
      <div className="barre-groupe">
        <button type="button" data-planche-rangement-mode="toutes" disabled={!peutToutes} onClick={()=>onChoisir("toutes")}>{t("planche.f05.rangement.toutes")}</button>
        <button type="button" data-planche-rangement-mode="unique" disabled={!peutUnique} onClick={()=>onChoisir("unique")}>{t("planche.f05.rangement.unique")}</button>
        <button ref={annuler} type="button" onClick={onAnnuler}>{t("planche.deplacer.annuler")}</button>
      </div>
    </div>
  </div>;
}
