/**
 * GEO-OSM · rubrique « Contexte OpenStreetMap (lu à l'emprise) » du Catalogue et légende de la carte (maquette visée le
 * 22.12.2026, repli visé le 22.12.2026 à 6 h 53). La rubrique et chaque carte sont pliées par défaut, avec un résumé d'une
 * ligne ; déplier une carte montre son bouton de lecture, tout état « Non évaluée » et la fiche (base, zones,
 * confidentialité, budget), elle-même pliée. Les raccourcis de la carte restent actifs pliée ; le geste « Lire par emprise
 * anonymisée » attendu d'un site privé reste visible pliée, et l'attribution d'une couche lue est sous le titre de la
 * rubrique, même pliée. Attribution avec lien vers la
 * page de droits d'auteur d'OpenStreetMap, et lien pour signaler une erreur.
 */
import { ChevronPli } from "./ChevronPli";
import { useLayoutEffect, useRef, useState } from "react";
import { suivreCredits } from "./BasculeLegende";
import { COUCHES_OSM, COUCHES_OSM_EMPRISE, originalColorgramPalette, resolvePalette, type CoucheOsm, type Role } from "@parcours/geodata-model";
import { NOMS_COURTS_OSM, detailOsm, droiteLegendeOsm, ficheInactive, ligneNonEvalueeOsm, mentionOsm, nonEvaluees, resumeCourtOsm, resumeOsm, resumeRubriqueOsm, suiteEchecOsm, TEXTE_CONFIDENTIALITE_OSM, TEXTE_PARTAGE_OSM, zoomSuffisant, type ConstatOsm, type EtatCoucheOsm } from "../contexte-osm-ops";
import { IconeTabler } from "./IconeTabler";

const ICONES: Record<CoucheOsm, "road" | "building" | "tree" | "droplet"> = { voirie: "road", bati: "building", vegetation: "tree", eau: "droplet" };

/** Teintes de départ de la végétation et de l'eau, les mêmes que celles de la carte. */
const NATIF = resolvePalette(originalColorgramPalette()).roles;

/**
 * Règle d'or (revue E-27, P2-5) : chaque commande de la carte d'une couche a son icône et son raccourci. Les raccourcis
 * sont propres à la carte qui a le focus (lettre seule, sans Alt) : aucune lettre Alt de la page ni nouvelle porte.
 */
export const RACCOURCIS_CARTE_OSM = Object.freeze({ basculer: "A", "lire-bloc": "L", fiche: "F", reessayer: "R" } as const);
export type CommandeCarteOsm = keyof typeof RACCOURCIS_CARTE_OSM;

/** Commande d'une touche sur la carte d'une couche OSM qui a le focus, hors champ de saisie et sans modificateur. */
export function commandeCarteOsm(e: { key: string; altKey: boolean; ctrlKey: boolean; metaKey: boolean; saisie: boolean }): CommandeCarteOsm | null {
  if (e.altKey || e.ctrlKey || e.metaKey || e.saisie) return null;
  const k = e.key.toUpperCase();
  return (Object.keys(RACCOURCIS_CARTE_OSM) as CommandeCarteOsm[]).find((c) => RACCOURCIS_CARTE_OSM[c] === k) ?? null;
}

/**
 * Attribution et liens : ceux de la fiche de source rendus par une lecture, seulement (aucune valeur de repli dans le
 * code, revue P3-1). Sans fiche valide, rien n'est affiché : la couche est alors inactive et le dit.
 */
export function AttributionOsm(p: { attribution?: string | null; liens?: { copyright: string; correction: string } | null }) {
  if (!p.attribution || !p.liens) return null;
  return (
    <p className="gd-discret gd-attribution-osm" data-gd-attribution-osm>
      <a href={p.liens.copyright} target="_blank" rel="noreferrer">{p.attribution}</a>
      {", "}
      <a href={p.liens.correction} target="_blank" rel="noreferrer">signaler une erreur</a>
    </p>
  );
}

export function CarteCoucheOsm(p: {
  couche: CoucheOsm; etat: EtatCoucheOsm; zoom: number; sitePriveActif: boolean;
  onBasculer(): void; onLireBloc(): void; onReessayer?(): void; detailOuvert?: boolean; deplie?: boolean;
}) {
  const decl = COUCHES_OSM_EMPRISE[p.couche];
  const [deplie, setDeplie] = useState(p.deplie ?? p.detailOuvert ?? false);
  const [ouvert, setOuvert] = useState(p.detailOuvert ?? false);
  const zoomOk = zoomSuffisant(p.couche, p.zoom);
  const ne = nonEvaluees(p.etat.lecture);
  // Site privé actif : aucune lecture automatique ; seule une zone manquante appelle le geste explicite.
  const manque = !p.etat.lecture || p.etat.lecture.mailles.some((m) => m.etat !== "lue");
  const geste = p.sitePriveActif && p.etat.active && zoomOk && manque;
  const mention = mentionOsm(p.etat.lecture);
  // Visa du 22.12.2026 : le geste attendu d'un site privé reste visible sur la carte pliée.
  const lireBloc = <button type="button" onClick={p.onLireBloc} disabled={p.etat.chargement} title={TEXTE_CONFIDENTIALITE_OSM} aria-keyshortcuts={RACCOURCIS_CARTE_OSM["lire-bloc"]} data-gd-osm-lire-bloc={p.couche}><IconeTabler nom="world" /> Lire par emprise anonymisée <kbd translate="no">{RACCOURCIS_CARTE_OSM["lire-bloc"]}</kbd></button>;
  // Lecture en échec : la suite est dite et « Réessayer » reste visible, carte pliée ou non (site privé : le geste ci-dessus).
  const suite = p.etat.active && zoomOk ? suiteEchecOsm(p.etat) : null;
  const peutReessayer = suite !== null && !geste && !!p.onReessayer;
  const reprise = suite !== null && (
    <div className="gd-actions" data-gd-osm-echec={p.couche}>
      {!geste && <p className="gd-alerte" role="status">{suite}</p>}
      {peutReessayer && <button type="button" onClick={p.onReessayer} aria-keyshortcuts={RACCOURCIS_CARTE_OSM.reessayer} data-gd-osm-reessayer={p.couche}><IconeTabler nom="rotate-clockwise" /> Réessayer <kbd translate="no">{RACCOURCIS_CARTE_OSM.reessayer}</kbd></button>}
    </div>
  );
  const inactive = ficheInactive(p.etat.lecture);
  return (
    <li className={`gd-carte-couche${p.etat.active ? " gd-active" : ""}`} data-gd-osm={p.couche} tabIndex={0}
      aria-keyshortcuts={Object.values(RACCOURCIS_CARTE_OSM).join(" ")}
      onKeyDown={(ev) => {
        const cible = ev.target as HTMLElement;
        const c = commandeCarteOsm({ key: ev.key, altKey: ev.altKey, ctrlKey: ev.ctrlKey, metaKey: ev.metaKey, saisie: /^(INPUT|SELECT|TEXTAREA)$/.test(cible.tagName) || cible.isContentEditable });
        if (!c) return;
        if (c === "lire-bloc" && (!geste || p.etat.chargement)) return;
        if (c === "basculer" && geste) return;
        if (c === "reessayer" && !peutReessayer) return;
        ev.preventDefault();
        if (c === "basculer") p.onBasculer();
        else if (c === "lire-bloc") p.onLireBloc();
        else if (c === "reessayer") p.onReessayer?.();
        else { setDeplie(true); setOuvert(!ouvert); }
      }}>
      <div className="gd-ligne-titre gd-titre-osm">
        <button type="button" className="gd-plier-osm" aria-expanded={deplie} aria-controls={`gd-osm-carte-${p.couche}`} onClick={() => setDeplie(!deplie)} data-gd-osm-plier={p.couche}>
          <span className={deplie ? "gd-chevron-osm" : "gd-chevron-osm gd-chevron-plie"} aria-hidden="true"><IconeTabler nom="chevron-down" /></span>
          <IconeTabler nom={ICONES[p.couche]} />
          <strong>{decl.titre}</strong>
        </button>
        {p.etat.active && <span className="gd-badge">Sur la carte</span>}
      </div>
      {!deplie && <p className="gd-discret" role="status" data-gd-osm-resume-court>{resumeCourtOsm(p.couche, p.etat, p.zoom, p.sitePriveActif)}</p>}
      {reprise}
      {!deplie && geste && <div className="gd-actions">{lireBloc}</div>}
      {deplie && <div id={`gd-osm-carte-${p.couche}`} data-gd-osm-deplie>
      <AttributionOsm attribution={p.etat.lecture?.attribution} liens={p.etat.lecture?.liens} />
      <p className="gd-discret" role="status" data-gd-osm-resume>{resumeOsm(p.couche, p.etat, p.zoom)}</p>
      {mention && <p className="gd-discret" data-gd-osm-mention><span>{/[.!?]$/.test(mention.mention) ? mention.mention : `${mention.mention}.`}</span>{" "}<span>{mention.base}</span></p>}
      {inactive && <p className="gd-alerte" data-gd-osm-fiche-inactive><IconeTabler nom="alert-triangle" /> {`Couche inactive : ${inactive}`}</p>}
      {p.sitePriveActif && p.etat.active && (
        <div className="gd-alerte" data-gd-osm-site-prive>
          <p><IconeTabler nom="shield-lock" /> <strong>Site privé actif : aucune lecture automatique.</strong></p>
          <p>{TEXTE_CONFIDENTIALITE_OSM}</p>
        </div>
      )}
      {ne.map((x) => (
        <p key={x.motif} className="gd-alerte" data-gd-osm-non-evaluee>
          <IconeTabler nom="alert-triangle" /> {ligneNonEvalueeOsm(x)}
        </p>
      ))}
      <div className="gd-actions">
        {geste
          ? lireBloc
          : <button type="button" onClick={p.onBasculer} aria-keyshortcuts={RACCOURCIS_CARTE_OSM.basculer} data-gd-osm-basculer={p.couche}><IconeTabler nom={p.etat.active ? "eye-off" : "plus"} /> {p.etat.active ? "Retirer de la carte" : "Ajouter à la carte"} <kbd translate="no">{RACCOURCIS_CARTE_OSM.basculer}</kbd></button>}
        <button type="button" aria-expanded={ouvert} onClick={() => setOuvert(!ouvert)} aria-keyshortcuts={RACCOURCIS_CARTE_OSM.fiche} data-gd-osm-detail={p.couche}><IconeTabler nom="file-description" /> Fiche de la couche <kbd translate="no">{RACCOURCIS_CARTE_OSM.fiche}</kbd></button>
      </div>
      {ouvert && (
        <ul className="gd-discret gd-osm-detail" data-gd-osm-detail-ouvert>
          {detailOsm(p.etat.lecture).map((l) => <li key={l}>{l}</li>)}
          <li>{TEXTE_CONFIDENTIALITE_OSM}</li>
          <li data-gd-osm-partage>{TEXTE_PARTAGE_OSM}</li>
          <li>{`Visible à partir du zoom ${decl.zoomMin}. Données collaboratives, exhaustivité non garantie.`}</li>
        </ul>
      )}
      </div>}
    </li>
  );
}

export function RubriqueContexteOsm(p: {
  etats: Readonly<Record<CoucheOsm, EtatCoucheOsm>>; zoom: number; sitePriveActif: boolean;
  onBasculer(c: CoucheOsm): void; onLireBloc(c: CoucheOsm): void; onReessayer?(c: CoucheOsm): void; ouverte?: boolean;
}) {
  const [ouverte, setOuverte] = useState(p.ouverte ?? false);
  const resume = resumeRubriqueOsm(p.etats, p.zoom, p.sitePriveActif);
  const actives = COUCHES_OSM.filter((c) => p.etats[c].active).length;
  // Visa du 22.12.2026 : dès qu'une couche OSM affichée a été lue, son attribution (celle de la fiche) est visible sous
  // le titre de la rubrique, même pliée : au téléphone, panneau ouvert, la légende de la carte est cachée.
  const lue = COUCHES_OSM.map((c) => p.etats[c]).find((e) => e.active && e.lecture?.attribution && e.lecture.liens)?.lecture;
  return (
    <li className="gd-categorie" data-gd-categorie="contexte-osm">
      <button type="button" className="gd-entete-categorie" aria-expanded={ouverte} aria-controls="gd-categorie-contexte-osm" onClick={() => setOuverte(!ouverte)} data-gd-entete-categorie="contexte-osm">
        <ChevronPli ouvert={ouverte} />
        <span className="gd-nom-categorie">Contexte OpenStreetMap (lu à l'emprise)</span>
        <span className={`gd-compte${actives ? " gd-compte-actif" : ""}`}>{actives ? `${actives}/${COUCHES_OSM.length}` : COUCHES_OSM.length}</span>
      </button>
      {lue && <div data-gd-osm-attribution-rubrique><AttributionOsm attribution={lue.attribution} liens={lue.liens} /></div>}
      {!ouverte && <p className="gd-discret gd-resume-rubrique-osm" role="status" data-gd-osm-resume-rubrique>{resume ?? "Aucune couche affichée."}</p>}
      {ouverte && (
        <div id="gd-categorie-contexte-osm">
          <p className="gd-discret">Données collaboratives, exhaustivité non garantie.</p>
          <ul className="gd-liste">
            {COUCHES_OSM.map((c) => <CarteCoucheOsm key={c} couche={c} etat={p.etats[c]} zoom={p.zoom} sitePriveActif={p.sitePriveActif} onBasculer={() => p.onBasculer(c)} onLireBloc={() => p.onLireBloc(c)} onReessayer={p.onReessayer && (() => p.onReessayer!(c))} />)}
          </ul>
        </div>
      )}
    </li>
  );
}

/**
 * Légende de la carte quand une couche OSM est affichée : voirie par classe (dont « Classe non évaluée »), bâti, zones.
 * T12-3 r1 (maquette v2) : aussi le bornage du jeu de contexte en préparation et ses zones non lues ; l'attribution
 * OpenStreetMap n'y figure que si une couche OSM est affichée ou retenue dans le jeu, et seulement celle de la fiche de
 * source rendue par une lecture (GEO-OSM P3-1 : aucune valeur de repli dans le code). Visa du 22.12.2026 : la légende et
 * son attribution restent lisibles en entier, à gauche des barres d'outils de la carte, même déplacées.
 * E34 : chaque signe prend la couleur que la carte donne à son rôle ; une couche affichée sans objet dit « non lu » ou
 * « aucun objet lu », jamais une absence ; en 3D, les bâtiments sans hauteur dans la source restent à plat et sont comptés.
 */
export interface ConstatsLegende { readonly voirie?: ConstatOsm | null; readonly bati?: ConstatOsm | null; readonly vegetation?: ConstatOsm | null; readonly eau?: ConstatOsm | null }
export function LegendeOsm(p: { voirie: boolean; bati: boolean; vegetation?: boolean; eau?: boolean; nonEvaluees: boolean;
  /** Constat de lecture des couches affichées ; absent : aucun avis. */
  constats?: ConstatsLegende;
  /** Couleurs peintes par la palette Colorgram appliquée ; la zone d'étude n'est légendée que si elle est peinte. */
  couleurs?: Partial<Readonly<Record<Role, string>>>;
  /** Signes présents sur la carte (`signesOsm`) : seuls ceux-là sont listés ; absent : tous. */
  signes?: ReadonlySet<string>;
  /** Vue 3D : bâtiments en volume, et bâtiments laissés à plat faute de hauteur. */
  vue3D?: { readonly volumes: number; readonly aPlat: number } | null; bornage?: { zonesNonLues: boolean; osm: boolean } | null;
  attribution?: string | null; liens?: { copyright: string; correction: string } | null }) {
  const osm = p.voirie || p.bati || !!p.vegetation || !!p.eau;
  const k = p.couleurs ?? {};
  // Au téléphone, la légende s'ouvre repliée sur une ligne (GWS-472).
  const [pliee, setPliee] = useState(() => typeof window !== "undefined" && !!window.matchMedia?.("(max-width:700px)").matches);
  const signe = (s: string) => !p.signes || p.signes.has(s);
  const visible = osm || !!p.bornage || !!p.vue3D || !!k.studyBoundary;
  const trait = (c?: string) => (c ? { borderTopColor: c } : undefined);
  const aplat = (c?: string) => (c ? { background: c } : undefined);
  const avis = (["voirie", "bati", "vegetation", "eau"] as const).flatMap((c) => (p[c] && (p.constats?.[c] ?? "lu") !== "lu" ? [{ c, constat: p.constats![c]! }] : []));
  const vu = (c: "voirie" | "bati" | "vegetation" | "eau") => p[c] && (p.constats?.[c] ?? "lu") === "lu";
  const boite = useRef<HTMLElement | null>(null);
  const [droite, setDroite] = useState<number | null>(null);
  useLayoutEffect(() => {
    const carte = boite.current?.parentElement;
    if (!visible || !carte) return;
    const oublierCredits = suivreCredits(carte);
    const barres = () => [...carte.querySelectorAll<HTMLElement>("[data-gd-barre-outils], [data-gd-barre-recherche]")];
    const placer = () => {
      setDroite(droiteLegendeOsm(carte.getBoundingClientRect(), barres().filter((b) => b.offsetParent !== null).map((b) => b.getBoundingClientRect())));
      // Au téléphone, la légende de l'indicateur se pose au-dessus de celle-ci.
      carte.style.setProperty("--gd-legende-osm", `${(boite.current?.offsetHeight ?? 0) + 6}px`);
    };
    placer();
    const taille = new ResizeObserver(placer);
    taille.observe(carte);
    taille.observe(boite.current!);
    const deplacement = new MutationObserver(placer);
    for (const b of barres()) { taille.observe(b); deplacement.observe(b, { attributes: true, attributeFilter: ["style"] }); }
    return () => { oublierCredits(); taille.disconnect(); deplacement.disconnect(); carte.style.removeProperty("--gd-legende-osm"); };
  }, [visible]);
  const resume = [p.voirie && p.bati ? "Voirie et bâti" : p.voirie ? "Voirie" : p.bati ? "Bâti voisin" : null, p.vegetation ? "Végétation" : null, p.eau ? "Eau" : null, !osm && p.bornage ? "Bornage du jeu" : null].filter((x) => x !== null);
  if (!visible) return null;
  return (
    <section ref={boite} className={`gd-legende-osm${pliee ? " gd-legende-pliee" : ""}`} style={droite === null ? undefined : { right: droite }} aria-label={osm ? "Légende du contexte OpenStreetMap" : p.bornage ? "Légende du bornage" : "Légende"} data-gd-legende-osm>
      <button type="button" className="gd-plier-legende" aria-expanded={!pliee} aria-controls="gd-legende-osm-liste" onClick={() => setPliee(!pliee)} data-gd-legende-plier>
        <span className={pliee ? "gd-chevron-osm gd-chevron-plie" : "gd-chevron-osm"} aria-hidden="true"><IconeTabler nom="chevron-down" /></span><strong>Légende</strong>
        {pliee && <span className="gd-discret gd-legende-resume">{resume.map((x, n) => <span key={x}>{n > 0 && ", "}<span>{x}</span></span>)}</span>}
      </button>
      <ul id="gd-legende-osm-liste" hidden={pliee}>
        {vu("voirie") && <>
          {signe("voirie:principale") && <li data-gd-legende-voirie="principale"><span className="gd-trait-osm gd-trait-principale" style={trait(k.roads)} aria-hidden="true" />Voie principale</li>}
          {signe("voirie:secondaire") && <li data-gd-legende-voirie="secondaire"><span className="gd-trait-osm gd-trait-secondaire" style={trait(k.roads)} aria-hidden="true" />Voie secondaire</li>}
          {signe("voirie:desserte") && <li data-gd-legende-voirie="desserte"><span className="gd-trait-osm gd-trait-desserte" style={trait(k.roads)} aria-hidden="true" />Desserte</li>}
          {signe("voirie:non-evaluee") && <li data-gd-legende-voirie="non-evaluee"><span className="gd-trait-osm gd-trait-non-evaluee" style={trait(k.roads)} aria-hidden="true" />Classe non évaluée</li>}
        </>}
        {vu("bati") && <li data-gd-legende-bati><span className="gd-aplat-osm" style={aplat(k.buildings)} aria-hidden="true" />Bâti voisin</li>}
        {vu("vegetation") && <li data-gd-legende-vegetation><span className="gd-aplat-osm" style={aplat(k.vegetation ?? NATIF.vegetation)} aria-hidden="true" />Végétation, parcs et jardins</li>}
        {vu("eau") && <>
          {signe("eau:surface") && <li data-gd-legende-eau="surface"><span className="gd-aplat-osm" style={aplat(k.water ?? NATIF.water)} aria-hidden="true" />Plan d'eau</li>}
          {signe("eau:cours") && <li data-gd-legende-eau="cours"><span className="gd-trait-osm" style={trait(k.water ?? NATIF.water)} aria-hidden="true" />Cours d'eau</li>}
          {signe("eau:cours-intermittent") && <li data-gd-legende-eau="cours-intermittent"><span className="gd-trait-osm gd-trait-eau-intermittente" style={trait(k.water ?? NATIF.water)} aria-hidden="true" />Cours d'eau intermittent ou couvert</li>}
        </>}
        {k.studyBoundary && <li data-gd-legende-zone-etude><span className="gd-trait-osm" style={trait(k.studyBoundary)} aria-hidden="true" />Zone d'étude</li>}
        {avis.map(({ c, constat }) => <li key={c} data-gd-legende-constat={c} data-constat={constat}>{constat === "non-lu" ? `${NOMS_COURTS_OSM[c]} : non lu` : `${NOMS_COURTS_OSM[c]} : aucun objet lu`}</li>)}
        {p.vue3D && <li data-gd-legende-3d>{!vu("bati") ? "Volumes : bâti voisin non lu" : p.vue3D.aPlat === 0 ? "Volumes : hauteur de la source"
          : p.vue3D.aPlat > 1 ? `${p.vue3D.aPlat} bâtiments à plat : hauteur non évaluée` : `${p.vue3D.aPlat} bâtiment à plat : hauteur non évaluée`}</li>}
        {p.nonEvaluees && <li data-gd-legende-maille><span className="gd-hachure-osm" aria-hidden="true" />Zone non évaluée</li>}
        {p.bornage && <li data-gd-legende-bornage><span className="gd-trait-osm gd-trait-bornage" aria-hidden="true" />Bornage du jeu</li>}
        {p.bornage?.zonesNonLues && <li data-gd-legende-zone-non-lue><span className="gd-hachure-osm" aria-hidden="true" />Zone non lue · Non évalué</li>}
      </ul>
      {(osm || p.bornage?.osm) && <AttributionOsm attribution={p.attribution} liens={p.liens} />}
    </section>
  );
}
