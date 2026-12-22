/**
 * Panneau « Architecture » (A.4) : paramètres saisis des outils Mur et Ouverture (création au pointeur ou au clavier),
 * puis, pour le mur ou l'ouverture sélectionné(e) — dans la planche 2D comme dans la vue 3D, même identifiant —, ses
 * valeurs telles que saisies, leur modification (`studio.architecture.modifier`), son métré (volume brut, déduction des
 * ouvertures déclarées, volume net) et sa suppression (une cascade explicite pour un mur qui porte des ouvertures).
 * Aucune valeur n'est proposée ; un refus du modèle est affiché tel quel par l'espace de travail.
 */
import { useEffect, useRef, useState, type FormEvent } from "react";
import { studioQuantitesArchitecture, type StudioCommand, type StudioDocument, type StudioOpeningKind, type StudioWallJustification } from "@parcours/atelier-model";
import { Icon } from "../../../../components/Icon";
import { LOCALE } from "../../../../lib/i18n";
import { nomsObjets } from "../../noms-objets";
import { lireSommets } from "../geometrie-2d";
import type { StudioToolId } from "../raccourcis";
import {
  commandeEchelle, commandeModifierArchitecture, commandeRattacherNiveau, commandeMur, commandeOuverture, editionDe, elementArchitectural, LIBELLES_CHARNIERE, LIBELLES_COTE_VANTAUX, LIBELLES_JUSTIFICATION, LIBELLES_STRUCTURE, LIBELLES_TYPE_OUVERTURE, mursDu, VANTAUX_NON_DECLARES,
  type ContexteArchitecture, type EditionArchitecture, type ParametresArchitecture, type ResultatArchitecture, type SaisieVantaux,
} from "./architecture-ui";
import { ListeArchitecture } from "./ListeArchitecture";
import "../rendus/architecture.css";

export interface PropsPanneauArchitecture {
  doc: StudioDocument;
  outil: StudioToolId;
  /** Objet architectural sélectionné (planche 2D ou vue 3D). */
  selection: string | null;
  modifiable: boolean;
  parametres: ParametresArchitecture;
  surParametres: (p: ParametresArchitecture) => void;
  contexte: () => ContexteArchitecture;
  /** Applique un lot au brouillon ; faux si le modèle le refuse (l'espace de travail affiche le refus). */
  surCommandes: (cs: StudioCommand[]) => boolean;
  surErreur: (message: string) => void;
  surSelection: (id: string | null) => void;
  /** Montre un ouvrage en 3D, avec sa fiche. */
  surOuvrage: (id: string) => void;
  /** Nom de la feuille (variante) affichée : porte le rattachement quand le document ne définit aucun niveau. */
  feuille?: string;
}

const m3 = (v: number) => `${v.toLocaleString(LOCALE, { minimumFractionDigits: 3, maximumFractionDigits: 3 })} m³`;
const m = (v: number) => `${v.toLocaleString(LOCALE, { minimumFractionDigits: 3, maximumFractionDigits: 3 })} m`;
const m2 = (v: number) => `${v.toLocaleString(LOCALE, { minimumFractionDigits: 3, maximumFractionDigits: 3 })} m²`;

function Nombre({ nom, libelle, valeur, surValeur }: { nom: string; libelle: string; valeur: number; surValeur: (v: number) => void }) {
  return <label>{libelle}<input type="number" step="any" required name={nom} value={Number.isFinite(valeur) ? valeur : ""} onChange={(e) => surValeur(e.target.value === "" ? Number.NaN : e.target.valueAsNumber)} data-studio-champ-architecture={nom} /></label>;
}
function Justification({ valeur, surValeur, vide }: { valeur: StudioWallJustification | ""; surValeur: (v: StudioWallJustification) => void; vide: boolean }) {
  return <label>Justification<select required value={valeur} onChange={(e) => surValeur(e.target.value as StudioWallJustification)} data-studio-champ-architecture="justification">
    {vide && <option value="">Choisir…</option>}
    {(Object.keys(LIBELLES_JUSTIFICATION) as StudioWallJustification[]).map((j) => <option key={j} value={j}>{LIBELLES_JUSTIFICATION[j]}</option>)}
  </select></label>;
}
function TypeOuverture({ valeur, surValeur }: { valeur: StudioOpeningKind | ""; surValeur: (v: StudioOpeningKind | "") => void }) {
  return <label>Type déclaré<select value={valeur} onChange={(e) => surValeur(e.target.value as StudioOpeningKind | "")} data-studio-champ-architecture="type">
    <option value="">Non déclaré</option>
    {(Object.keys(LIBELLES_TYPE_OUVERTURE) as StudioOpeningKind[]).map((k) => <option key={k} value={k}>{LIBELLES_TYPE_OUVERTURE[k]}</option>)}
  </select></label>;
}
/** Vantaux d'une ouverture : dessinés en plan et portés par les exports quand ils sont déclarés. */
function Vantaux({ valeur, surValeur }: { valeur: SaisieVantaux; surValeur: (v: SaisieVantaux) => void }) {
  return <>
    <label>Vantaux<select value={valeur.nombre} onChange={(e) => surValeur(e.target.value ? { ...valeur, nombre: e.target.value as "1" | "2" } : VANTAUX_NON_DECLARES)} data-studio-champ-architecture="vantaux">
      <option value="">Non déclarés</option>
      <option value="1">Un vantail</option>
      <option value="2">Deux vantaux</option>
    </select></label>
    {valeur.nombre === "1" && <label>Charnière<select required value={valeur.charniere} onChange={(e) => surValeur({ ...valeur, charniere: e.target.value as SaisieVantaux["charniere"] })} data-studio-champ-architecture="charniere">
      {!valeur.charniere && <option value="">Choisir…</option>}
      <option value="start">{LIBELLES_CHARNIERE.start}</option>
      <option value="end">{LIBELLES_CHARNIERE.end}</option>
    </select></label>}
    {valeur.nombre && <label>S’ouvre vers<select required value={valeur.cote} onChange={(e) => surValeur({ ...valeur, cote: e.target.value as SaisieVantaux["cote"] })} data-studio-champ-architecture="cote-vantaux">
      {!valeur.cote && <option value="">Choisir…</option>}
      <option value="left">{LIBELLES_COTE_VANTAUX.left}</option>
      <option value="right">{LIBELLES_COTE_VANTAUX.right}</option>
    </select></label>}
  </>;
}

export function PanneauArchitecture({ doc, outil, selection, modifiable, parametres, surParametres, contexte, surCommandes, surErreur, surSelection, surOuvrage, feuille }: PropsPanneauArchitecture) {
  const choisi = elementArchitectural(doc, selection);
  const murs = mursDu(doc);
  const noms = nomsObjets(doc);
  const [pied, setPied] = useState("");
  const [axe, setAxe] = useState("");
  const [hote, setHote] = useState("");
  const [position, setPosition] = useState(Number.NaN);
  const [saisie, setSaisie] = useState<{ id: string; e: EditionArchitecture } | null>(null);
  // Les valeurs éditées reprennent celles de l'objet choisi (et après chaque modification acceptée ou annulée).
  // Une inversion n'applique que son champ : ce qui était tapé sans être appliqué reste dans la fiche.
  const gardee = useRef<{ id: string; e: EditionArchitecture } | null>(null);
  useEffect(() => { setSaisie(gardee.current?.id === choisi?.id ? gardee.current : null); gardee.current = null; }, [choisi]);
  const edition = choisi ? (saisie?.id === choisi.id ? saisie.e : editionDe(choisi)) : null;
  const setEdition = (e: EditionArchitecture) => { if (choisi) setSaisie({ id: choisi.id, e }); };
  const quantites = (() => { try { return studioQuantitesArchitecture(doc.architecture ?? []); } catch { return []; } })();
  const q = quantites.find((x) => x.id === selection);
  const envoyer = (r: ResultatArchitecture, apres?: () => void) => {
    if ("erreur" in r) { surErreur(r.erreur); return; }
    if (surCommandes(r.commandes)) apres?.();
  };
  const p = parametres;

  function creerMur(e: FormEvent) {
    e.preventDefault();
    const points = lireSommets(axe);
    if (!points || points.length < 2) { surErreur("Axe : saisissez deux points au moins, « x y ; x y », en mètres."); return; }
    const c = contexte();
    let id = "";
    envoyer(commandeMur({ ...c, nouvelId: () => (id = c.nouvelId()) }, points, p.mur), () => surSelection(id));
  }
  function creerOuverture(e: FormEvent) {
    e.preventDefault();
    if (!hote) { surErreur("Choisissez le mur hôte : une ouverture n’existe que dans un mur."); return; }
    const c = contexte();
    let id = "";
    envoyer(commandeOuverture({ ...c, nouvelId: () => (id = c.nouvelId()) }, hote, position, p.ouverture), () => surSelection(id));
  }
  function creerEchelle(e: FormEvent) {
    e.preventDefault();
    const points = lireSommets(pied);
    if (!points || points.length !== 1) { surErreur("Pied : saisissez un point « x y », en mètres, ou cliquez-le sur la planche."); return; }
    const c = contexte();
    let id = "";
    envoyer(commandeEchelle({ ...c, nouvelId: () => (id = c.nouvelId()) }, points[0]!, p.echelle), () => surSelection(id));
  }
  /** Un geste, un pas d'historique : la porte change aussitôt dans le plan. */
  function inverser(v: Partial<SaisieVantaux>) {
    const enregistree = choisi && editionDe(choisi);
    if (!choisi || enregistree?.type !== "opening") return;
    gardee.current = saisie?.id === choisi.id && saisie.e.type === "opening" ? { id: choisi.id, e: { ...saisie.e, vantaux: { ...saisie.e.vantaux, ...v } } } : null;
    const r = commandeModifierArchitecture(choisi, { ...enregistree, vantaux: { ...enregistree.vantaux, ...v } }, lireSommets);
    if ("erreur" in r || !surCommandes(r.commandes)) gardee.current = null;
    if ("erreur" in r) surErreur(r.erreur);
  }
  function modifier(e: FormEvent) {
    e.preventDefault();
    if (choisi && edition) envoyer(commandeModifierArchitecture(choisi, edition, lireSommets));
  }
  const supprimer = (cascade: boolean) => {
    if (!choisi) return;
    const cs: StudioCommand[] = cascade ? [{ toolId: "studio.architecture.supprimer", params: { ids: [choisi.id], cascade: true } }] : [{ toolId: "studio.dessin.supprimer", params: { ids: [choisi.id] } }];
    if (surCommandes(cs)) surSelection(null);
  };

  return <section className="studio-architecture-panneau" aria-label="Architecture" data-studio-architecture-panneau="">
    {outil === "studio.architecture.mur" && <form onSubmit={creerMur} data-studio-architecture-mur-formulaire="" aria-labelledby="studio-architecture-mur">
      <h3 id="studio-architecture-mur"><Icon name="studio-wall" size={18} /> Mur</h3>
      <p className="studio-hint">Cliquez le début puis la fin de l’axe sur la planche, ou saisissez l’axe. Aucune dimension n’est proposée.</p>
      <fieldset disabled={!modifiable}>
        <Nombre nom="mur-epaisseur" libelle="Épaisseur (m)" valeur={p.mur.epaisseur} surValeur={(epaisseur) => surParametres({ ...p, mur: { ...p.mur, epaisseur } })} />
        <Nombre nom="mur-hauteur" libelle="Hauteur (m)" valeur={p.mur.hauteur} surValeur={(hauteur) => surParametres({ ...p, mur: { ...p.mur, hauteur } })} />
        <Nombre nom="mur-base" libelle="Cote de base z (m)" valeur={p.mur.base} surValeur={(base) => surParametres({ ...p, mur: { ...p.mur, base } })} />
        <Justification valeur={p.mur.justification} vide surValeur={(justification) => surParametres({ ...p, mur: { ...p.mur, justification } })} />
        <label>Axe (x y ; …)<input type="text" value={axe} onChange={(e) => setAxe(e.target.value)} data-studio-champ-architecture="axe" /></label>
        <button type="submit" data-studio-creer-mur><Icon name="studio-wall" size={18} /> Créer le mur</button>
      </fieldset>
    </form>}

    {outil === "studio.architecture.ouverture" && <form onSubmit={creerOuverture} data-studio-architecture-ouverture-formulaire="" aria-labelledby="studio-architecture-ouverture">
      <h3 id="studio-architecture-ouverture"><Icon name="studio-opening" size={18} /> Ouverture</h3>
      <p className="studio-hint">Cliquez sur un mur (l’ouverture est centrée sur le point), ou choisissez le mur et la position de son bord de début le long de l’axe.</p>
      <fieldset disabled={!modifiable}>
        <Nombre nom="ouverture-largeur" libelle="Largeur (m)" valeur={p.ouverture.largeur} surValeur={(largeur) => surParametres({ ...p, ouverture: { ...p.ouverture, largeur } })} />
        <Nombre nom="ouverture-hauteur" libelle="Hauteur (m)" valeur={p.ouverture.hauteur} surValeur={(hauteur) => surParametres({ ...p, ouverture: { ...p.ouverture, hauteur } })} />
        <Nombre nom="ouverture-allege" libelle="Allège (m)" valeur={p.ouverture.allege} surValeur={(allege) => surParametres({ ...p, ouverture: { ...p.ouverture, allege } })} />
        <TypeOuverture valeur={p.ouverture.type} surValeur={(type) => surParametres({ ...p, ouverture: { ...p.ouverture, type } })} />
        <Vantaux valeur={p.ouverture.vantaux} surValeur={(vantaux) => surParametres({ ...p, ouverture: { ...p.ouverture, vantaux } })} />
        <label>Mur hôte<select value={hote} onChange={(e) => setHote(e.target.value)} data-studio-champ-architecture="hote">
          <option value="">Choisir un mur…</option>
          {murs.map((w, i) => <option key={w.id} value={w.id}>{`Mur ${i + 1}`}</option>)}
        </select></label>
        <Nombre nom="ouverture-position" libelle="Position le long de l’axe (m)" valeur={position} surValeur={setPosition} />
        <button type="submit" data-studio-creer-ouverture><Icon name="studio-opening" size={18} /> Créer l’ouverture</button>
      </fieldset>
    </form>}

    {outil === "studio.architecture.echelle-acces" && <form onSubmit={creerEchelle} data-studio-architecture-echelle-formulaire="" aria-labelledby="studio-architecture-echelle">
      <h3 id="studio-architecture-echelle"><Icon name="studio-ladder" size={18} /> Échelle d’accès</h3>
      <p className="studio-hint">Cliquez le milieu du pied sur la planche, ou saisissez-le. Aucune dimension n’est proposée : entre-axe, hauteur, échelons et section sont ceux que vous saisissez.</p>
      <fieldset disabled={!modifiable}>
        <Nombre nom="echelle-largeur" libelle="Entre-axe des montants (m)" valeur={p.echelle.largeur} surValeur={(largeur) => surParametres({ ...p, echelle: { ...p.echelle, largeur } })} />
        <Nombre nom="echelle-hauteur" libelle="Hauteur (m)" valeur={p.echelle.hauteur} surValeur={(hauteur) => surParametres({ ...p, echelle: { ...p.echelle, hauteur } })} />
        <Nombre nom="echelle-base" libelle="Cote du pied z (m)" valeur={p.echelle.base} surValeur={(base) => surParametres({ ...p, echelle: { ...p.echelle, base } })} />
        <Nombre nom="echelle-echelons" libelle="Nombre d’échelons" valeur={p.echelle.echelons} surValeur={(echelons) => surParametres({ ...p, echelle: { ...p.echelle, echelons } })} />
        <Nombre nom="echelle-section" libelle="Section des montants et échelons (m)" valeur={p.echelle.section} surValeur={(section) => surParametres({ ...p, echelle: { ...p.echelle, section } })} />
        <Nombre nom="echelle-orientation" libelle="Orientation (degrés)" valeur={p.echelle.orientation} surValeur={(orientation) => surParametres({ ...p, echelle: { ...p.echelle, orientation } })} />
        <label>Pied (x y)<input type="text" value={pied} onChange={(e) => setPied(e.target.value)} data-studio-champ-architecture="pied" /></label>
        <button type="submit" data-studio-creer-echelle><Icon name="studio-ladder" size={18} /> Créer l’échelle</button>
      </fieldset>
    </form>}

    <ListeArchitecture doc={doc} noms={noms} selection={selection} surSelection={surSelection} surOuvrage={surOuvrage} />

    {choisi && edition && <form onSubmit={modifier} data-studio-architecture-choisi={choisi.id} data-studio-type={choisi.type} aria-label="Objet architectural sélectionné">
      <h3><Icon name="studio-architecture-edit" size={18} /> {choisi.type === "wall" ? "Mur sélectionné" : choisi.type === "ladder" ? "Échelle d’accès sélectionnée" : choisi.type === "opening" ? "Ouverture sélectionnée" : `${LIBELLES_STRUCTURE[choisi.type]} ${choisi.type === "column" ? "sélectionné" : "sélectionnée"}`}</h3>
      {q?.type === "wall" && <dl data-studio-architecture-metre="" data-studio-volume-brut={q.volumeBrut} data-studio-volume-deduit={q.deduction} data-studio-volume-net={q.volumeNet}>
        <dt>Volume brut</dt><dd translate="no">{m3(q.volumeBrut)}</dd>
        <dt>{`Déduction des ouvertures déclarées (${q.ouvertures})`}</dt><dd translate="no">{m3(q.deduction)}</dd>
        <dt>Volume net</dt><dd translate="no">{m3(q.volumeNet)}</dd>
      </dl>}
      {q?.type === "ladder" && <dl data-studio-architecture-metre="" data-studio-echelons={q.echelons} data-studio-pas={q.pas} data-studio-volume={q.volume}>
        <dt>Échelons</dt><dd translate="no">{q.echelons}</dd>
        <dt>Pas des échelons</dt><dd translate="no">{m(q.pas)}</dd>
        <dt>Longueur des montants et des échelons</dt><dd translate="no">{m(q.longueurMontants + q.longueurEchelons)}</dd>
        <dt>Volume de matière</dt><dd translate="no">{m3(q.volume)}</dd>
      </dl>}
      {/* Dalle (LOD-S2) : vides et statut de l'épaisseur ; rien n'est déduit d'une épaisseur de représentation. */}
      {choisi.type === "slab" && <dl data-studio-dalle-fiche="" data-studio-vides={choisi.holes?.length ?? 0} data-studio-statut-epaisseur={choisi.statutEpaisseur ?? ""}>
        <dt>Contour</dt><dd>{`${choisi.contour.length} sommets`}</dd>
        <dt>Vides</dt><dd data-studio-dalle-vides="">{choisi.holes?.length ?? 0}</dd>
        {q?.type === "slab" && q.surface !== undefined && <><dt>Aire nette en plan</dt><dd translate="no">{m2(q.surface)}</dd></>}
        {choisi.statutEpaisseur === "representation" && <><dt>Épaisseur structurelle</dt><dd>Non évalué</dd></>}
        {choisi.statutEpaisseur === "representation" && <><dt>Matériau</dt><dd>Non évalué</dd></>}
      </dl>}
      {choisi.type !== "opening" && <label>Niveau de rattachement<select value={choisi.niveauId ?? ""} disabled={!modifiable} onChange={(e) => envoyer(commandeRattacherNiveau(choisi, e.target.value))} data-studio-rattacher-niveau={choisi.id}>
        <option value="">Aucun niveau</option>
        {[...(doc.niveaux ?? [])].sort((a, b) => a.cote - b.cote).map((n) => <option key={n.id} value={n.id}>{n.nom}</option>)}
      </select></label>}
      {/* Sans niveau de document, l'objet appartient à sa feuille, à sa cote absolue (exemple P.118 : une feuille par niveau). */}
      {choisi.type !== "opening" && !(doc.niveaux ?? []).length && feuille && <p data-studio-rattachement-feuille="">{"Rattachement : feuille {0}, cote absolue".replace("{0}", feuille)}</p>}
      <fieldset disabled={!modifiable}>
        {edition.type === "column" ? <>
          <label>Position (x y)<input type="text" required value={edition.position} onChange={(e) => setEdition({ ...edition, position: e.target.value })} data-studio-champ-architecture="edition-position-poteau" /></label>
          <Nombre nom="edition-orientation" libelle="Orientation (degrés)" valeur={edition.orientation} surValeur={(orientation) => setEdition({ ...edition, orientation })} />
          <Nombre nom="edition-largeur" libelle="Largeur de section (m)" valeur={edition.largeur} surValeur={(largeur) => setEdition({ ...edition, largeur })} />
          <Nombre nom="edition-profondeur" libelle="Profondeur de section (m)" valeur={edition.profondeur} surValeur={(profondeur) => setEdition({ ...edition, profondeur })} />
          <Nombre nom="edition-hauteur" libelle="Hauteur (m)" valeur={edition.hauteur} surValeur={(hauteur) => setEdition({ ...edition, hauteur })} />
          <Nombre nom="edition-base" libelle="Cote de base z (m)" valeur={edition.base} surValeur={(base) => setEdition({ ...edition, base })} />
        </> : edition.type === "beam" ? <>
          <label>Axe (x y ; x y)<input type="text" required value={edition.axe} onChange={(e) => setEdition({ ...edition, axe: e.target.value })} data-studio-champ-architecture="edition-axe-poutre" /></label>
          <Nombre nom="edition-largeur" libelle="Largeur de section (m)" valeur={edition.largeur} surValeur={(largeur) => setEdition({ ...edition, largeur })} />
          <Nombre nom="edition-hauteur" libelle="Hauteur de section (m)" valeur={edition.hauteur} surValeur={(hauteur) => setEdition({ ...edition, hauteur })} />
          <Nombre nom="edition-base" libelle="Cote de la sous-face z (m)" valeur={edition.base} surValeur={(base) => setEdition({ ...edition, base })} />
        </> : edition.type === "slab" ? <>
          <label>Contour (x y ; …)<input type="text" required value={edition.contour} onChange={(e) => setEdition({ ...edition, contour: e.target.value })} data-studio-champ-architecture="edition-contour" /></label>
          <Nombre nom="edition-epaisseur" libelle={choisi.type === "slab" && choisi.statutEpaisseur === "representation" ? "Épaisseur de représentation (m)" : "Épaisseur (m)"} valeur={edition.epaisseur} surValeur={(epaisseur) => setEdition({ ...edition, epaisseur })} />
          <Nombre nom="edition-base" libelle="Cote de la sous-face z (m)" valeur={edition.base} surValeur={(base) => setEdition({ ...edition, base })} />
        </> : edition.type === "ladder" ? <>
          <label>Pied (x y)<input type="text" required value={edition.pied} onChange={(e) => setEdition({ ...edition, pied: e.target.value })} data-studio-champ-architecture="edition-pied" /></label>
          <Nombre nom="edition-orientation" libelle="Orientation (degrés)" valeur={edition.orientation} surValeur={(orientation) => setEdition({ ...edition, orientation })} />
          <Nombre nom="edition-largeur" libelle="Entre-axe des montants (m)" valeur={edition.largeur} surValeur={(largeur) => setEdition({ ...edition, largeur })} />
          <Nombre nom="edition-hauteur" libelle="Hauteur (m)" valeur={edition.hauteur} surValeur={(hauteur) => setEdition({ ...edition, hauteur })} />
          <Nombre nom="edition-base" libelle="Cote du pied z (m)" valeur={edition.base} surValeur={(base) => setEdition({ ...edition, base })} />
          <Nombre nom="edition-echelons" libelle="Nombre d’échelons" valeur={edition.echelons} surValeur={(echelons) => setEdition({ ...edition, echelons })} />
          <Nombre nom="edition-section" libelle="Section des montants et échelons (m)" valeur={edition.section} surValeur={(section) => setEdition({ ...edition, section })} />
        </> : edition.type === "wall" ? <>
          <label>Axe (x y ; …)<input type="text" required value={edition.axe} onChange={(e) => setEdition({ ...edition, axe: e.target.value })} data-studio-champ-architecture="edition-axe" /></label>
          <Nombre nom="edition-epaisseur" libelle="Épaisseur (m)" valeur={edition.epaisseur} surValeur={(epaisseur) => setEdition({ ...edition, epaisseur })} />
          <Nombre nom="edition-hauteur" libelle="Hauteur (m)" valeur={edition.hauteur} surValeur={(hauteur) => setEdition({ ...edition, hauteur })} />
          <Nombre nom="edition-base" libelle="Cote de base z (m)" valeur={edition.base} surValeur={(base) => setEdition({ ...edition, base })} />
          <Justification valeur={edition.justification} vide={false} surValeur={(justification) => setEdition({ ...edition, justification })} />
        </> : <>
          <Nombre nom="edition-position" libelle="Position le long de l’axe (m)" valeur={edition.position} surValeur={(position) => setEdition({ ...edition, position })} />
          <Nombre nom="edition-largeur" libelle="Largeur (m)" valeur={edition.largeur} surValeur={(largeur) => setEdition({ ...edition, largeur })} />
          <Nombre nom="edition-hauteur" libelle="Hauteur (m)" valeur={edition.hauteur} surValeur={(hauteur) => setEdition({ ...edition, hauteur })} />
          <Nombre nom="edition-allege" libelle="Allège (m)" valeur={edition.allege} surValeur={(allege) => setEdition({ ...edition, allege })} />
          <TypeOuverture valeur={edition.genre} surValeur={(genre) => setEdition({ ...edition, genre })} />
          <Vantaux valeur={edition.vantaux} surValeur={(vantaux) => setEdition({ ...edition, vantaux })} />
          {choisi.type === "opening" && choisi.swing && <div className="studio-architecture-actions">
            {choisi.swing.leaves === 1 && <button type="button" onClick={() => inverser({ charniere: choisi.type === "opening" && choisi.swing?.leaves === 1 && choisi.swing.hinge === "start" ? "end" : "start" })} data-studio-inverser-charniere><Icon name="studio-swing-hinge" size={18} /> Inverser la charnière</button>}
            <button type="button" onClick={() => inverser({ cote: choisi.type === "opening" && choisi.swing?.side === "left" ? "right" : "left" })} data-studio-inverser-cote><Icon name="studio-swing-side" size={18} /> Inverser le côté</button>
            <p className="studio-hint">La flèche posée sur l’ouverture donne le sens de l’axe du mur : du bord de début au bord de fin.</p>
          </div>}
        </>}
        <div className="studio-architecture-actions">
          <button type="submit" data-studio-modifier-architecture><Icon name="studio-architecture-edit" size={18} /> Appliquer</button>
          <button type="button" onClick={() => supprimer(false)} data-studio-supprimer-architecture><Icon name="studio-delete" size={18} /> Supprimer</button>
          {choisi.type === "wall" && <button type="button" onClick={() => supprimer(true)} data-studio-supprimer-cascade><Icon name="studio-architecture-delete" size={18} /> Supprimer le mur et ses ouvertures</button>}
        </div>
      </fieldset>
    </form>}
  </section>;
}
