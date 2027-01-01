/**
 * Panneaux de consultation de GeoData : Catalogue, Couches, Légende (les trois onglets du panneau gauche, concept § 4.1),
 * fiche d'objet et table des attributs. Les noms et valeurs des sources sont des données : affichés tels quels
 * (`translate="no"`), arabe compris. Une valeur absente est écrite « Valeur absente » avec son motif, jamais « 0 ».
 */
import { PASTILLE_ABSENTE } from "./pastille-absente";
import { ChevronPli } from "./ChevronPli";
import { libelleVersion } from "../etat/libelles-couche";
import { groupesComposition } from "../etat/groupes-composition";
import { useEffect, useMemo, useState, type ReactNode, useRef } from "react";
import { type EntreeLegende, type ReglageClasses, arbreIndicateurs, categorieDe, declinaisonParDefaut, declinaisonProche, grouperIndicateurs, indicateurPourCle, type CleIndicateur, indicateursPrincipaux, LIBELLES_MILIEU, LIBELLES_SEXE, type FamilleIndicateurs, type Milieu, type Sexe, compterParType, type RangementCatalogue, degradeCss, regrouperCatalogue, type TypeCatalogue, typeCatalogue, formatNombre, libelleAbsence, LIBELLES_METHODES, PALETTES_CLASSES, type LegendeLue, LIBELLES_USAGES, USAGES, type Composition, type StyleCouche, type ValeurIndicateur, accord, libelleNonEvalue, type DessinCouche, type StyleEnregistre } from "@parcours/geodata-model";
import { suivreCredits, useBasculeLegende } from "./BasculeLegende";
import { api, ErreurGeoData, type IndicateurRecu, type ValeurRasterRecue, type CoucheRecue, type Disponibilite, type LigneTable, type ValeurRecue, type VersionRecue } from "../client";
import { nombreEntrees, type legendesEffectives } from "../etat/legende-effective";
import type { PasClassement } from "../classement-ops";
import { ClassesCouleurs } from "./ClassesCouleurs";
import type { Color } from "./colorgram/Colorgram";
import { IconeTabler } from "./IconeTabler";
import { PaletteCouche } from "./PaletteCouche";
import { PanneauPrix } from "./PrixImmobiliers";
import { SommairePliable } from "./SommairePliable";
import { EchantillonStyle } from "./EchantillonStyle";
import { GalerieStyles, StyleDuLien, TraitHachures } from "./StyleCouche";
import { THEME_PRIX } from "./prix-ops";

/** Valeur de l'option « une couleur par entité » de la liste « Coloration ». */
const ENTITES = "__entites__";

export const formaterValeur = (v: ValeurRecue | ValeurIndicateur | undefined, unite = ""): string => {
  if (!v) return "Valeur absente — Non évaluée";
  if (v.valeur === null) return `Valeur absente — ${libelleAbsence(v.motifAbsence ?? "non-evaluee")}`;
  return `${formatNombre(v.valeur, Math.abs(v.valeur) >= 100 || Number.isInteger(v.valeur) ? 0 : 2)}${unite ? ` ${unite}` : ""}`;
};

/**
 * Niveaux administratifs du pays courant (D-GD-42), lus dans la table des niveaux en base : « Limites administratives »
 * en est généré — une entrée par niveau, dans l'ordre des rangs, avec sa couche publiée ; un niveau sans couche en base
 * le dit. Ajouter un niveau en base ajoute son entrée, sans modifier l'interface.
 */
export interface NiveauCatalogue { readonly code: string; readonly rang: number; readonly pluriel: string; readonly coucheId: string | null }

/** Catégories non chargées : toutes les couches du type en un seul groupe, par titre (aucune catégorie supposée). */
const SANS_RANGEMENT = { cle: "sans-rangement", libelle: "Couches (sans rangement)", themes: [] as readonly string[] };
function listeSansRangement<T extends CoucheRecue>(couches: readonly T[], type: TypeCatalogue, actives: ReadonlySet<string>) {
  const cs = couches.filter((c) => typeCatalogue(c.typeGeometrie) === type).sort((a, b) => a.titre.localeCompare(b.titre, "fr"));
  return cs.length ? [{ categorie: SANS_RANGEMENT, couches: cs, actives: cs.filter((c) => actives.has(c.id)).length }] : [];
}

export function PanneauCatalogue(p: { /** GEO-OSM : rubrique « Contexte OpenStreetMap (lu à l'emprise) », en tête des vecteurs. */ contexteOsm?: ReactNode; rangement?: RangementCatalogue | undefined; couches: CoucheRecue[] | null; erreur: string | null; composition: Composition; onAjouter(c: CoucheRecue): void; onRecharger(): void; indicateurs?: RubriqueIndicateurs | undefined; niveaux?: readonly NiveauCatalogue[] | undefined }) {
  const [filtre, setFiltre] = useState("");
  const [details, setDetails] = useState<string | null>(null);
  const [type, setType] = useState<TypeCatalogue>("vecteurs");
  const [ouvertes, setOuvertes] = useState<Set<string>>(new Set());
  if (p.erreur) return <div role="alert" className="gd-etat"><p>{p.erreur}</p><button type="button" onClick={p.onRecharger}>Réessayer</button></div>;
  if (!p.couches) return <p role="status" className="gd-etat">Chargement du catalogue…</p>;
  const f = filtre.trim().toLowerCase();
  const r = p.rangement;
  const liste = p.couches.filter((c) => !f || `${c.titre} ${c.version.source.titre} ${c.version.source.theme} ${r ? categorieDe(c, r).libelle : ""}`.toLowerCase().includes(f));
  const actives = new Set(p.composition.couches.map((k) => k.coucheId));
  // D-GD-29 (BD-8.7) : sans les catégories lues en base, aucun repli sur des catégories embarquées — une liste unique,
  // sans rangement, et un état qui le dit.
  const groupes = r ? regrouperCatalogue(liste, type, actives, r) : listeSansRangement(liste, type, actives);
  const nombres = compterParType(p.couches);
  const basculer = (cle: string) => setOuvertes((o) => { const n = new Set(o); if (n.has(cle)) n.delete(cle); else n.add(cle); return n; });
  // Prix immobiliers (lot P7) : panneau d'état des deux couches dans la catégorie qui range la couche des prix affichés ;
  // sans elle (aucune couche de prix publiée pour ce compte), une rubrique dédiée dit l'état des couches, jamais vide.
  const categoriePrix = groupes.find((g) => g.couches.some((c) => c.version.source.theme === THEME_PRIX))?.categorie.cle ?? null;
  const ouvertePrix = ouvertes.has("prix");
  return (
    <div className="gd-catalogue" data-gd-catalogue>
      <div className="gd-types" role="group" aria-label="Type de couches">
        {(["vecteurs", "imagerie"] as const).map((t) => <button key={t} type="button" aria-pressed={type === t} onClick={() => setType(t)} data-gd-type={t}>{`${t === "vecteurs" ? "Vecteurs" : "Imagerie"} (${nombres[t]})`}</button>)}
      </div>
      <label className="gd-champ">Filtrer le catalogue<input type="search" value={filtre} onChange={(e) => setFiltre(e.target.value)} data-gd-filtre-catalogue /></label>
      {!r && <p role="status" className="gd-etat" data-gd-categories-non-chargees>Catégories non chargées : les couches sont listées sans rangement.</p>}
      {p.couches.length === 0 && <p className="gd-etat">Catalogue vide : aucune couche n'est encore publiée ni importée pour ce compte.</p>}
      {p.couches.length > 0 && groupes.length === 0 && <p className="gd-etat">{f ? "Aucune couche de ce type ne correspond au filtre." : "Aucune couche de ce type au catalogue."}</p>}
      <ul className="gd-categories">
        {type === "vecteurs" && !f && p.contexteOsm}
        {groupes.flatMap(({ categorie, couches, actives: n }, index) => {
          // Rubrique « Indicateurs » (D-GD-31) : parmi les vecteurs, après « Géologie » (ou en dernier), jamais filtrée.
          const rubrique = p.indicateurs && type === "vecteurs" && p.indicateurs.liste.length > 0 && (categorie.cle === "geologie" || (index === groupes.length - 1 && !groupes.some((g) => g.categorie.cle === "geologie")));
          const ouverteInd = ouvertes.has("indicateurs");
          const blocIndicateurs = rubrique ? (
            <li key="indicateurs" className="gd-categorie" data-gd-categorie="indicateurs">
              <button type="button" className="gd-entete-categorie" aria-expanded={ouverteInd} aria-controls="gd-categorie-indicateurs" onClick={() => basculer("indicateurs")} data-gd-entete-categorie="indicateurs">
                <ChevronPli ouvert={ouverteInd} />
                <span className="gd-nom-categorie">Indicateurs</span>
                <span className={`gd-compte${p.indicateurs!.actif ? " gd-compte-actif" : ""}`} title={accord(p.indicateurs!.liste.length, "indicateur")}>{String(p.indicateurs!.liste.length)}</span>
              </button>
              {ouverteInd && <div id="gd-categorie-indicateurs"><RubriqueIndicateursContenu {...p.indicateurs!} /></div>}
            </li>
          ) : null;
          // Avec un filtre, les catégories qui ont un résultat s'ouvrent d'elles-mêmes.
          const ouverte = !!f || ouvertes.has(categorie.cle);
          const bloc = (
            <li key={categorie.cle} className="gd-categorie" data-gd-categorie={categorie.cle}>
              <button type="button" className="gd-entete-categorie" aria-expanded={ouverte} aria-controls={`gd-categorie-${categorie.cle}`} onClick={() => basculer(categorie.cle)} data-gd-entete-categorie={categorie.cle}>
                <ChevronPli ouvert={ouverte} />
                <span className="gd-nom-categorie">{categorie.libelle}</span>
                <span className={`gd-compte${n ? " gd-compte-actif" : ""}`} title={`${accord(n, "couche active", "couches actives")} sur ${couches.length}`}>{n ? `${n}/${couches.length}` : String(couches.length)}</span>
              </button>
              {ouverte && (
                <ul className="gd-liste" id={`gd-categorie-${categorie.cle}`}>
                  {categorie.cle === categoriePrix && <li className="gd-prix-entree" data-gd-prix-entree="categorie"><PanneauPrix catalogue={p.couches!} /></li>}
                  {couches.map((c) => {
                    const dedans = actives.has(c.id);
                    return (
                      <li key={c.id} className={`gd-carte-couche${dedans ? " gd-active" : ""}`} data-gd-couche-catalogue={c.id}>
                        {c.niveauAdministratif && <p className="gd-niveau-admin" translate="no" data-gd-niveau-admin={c.niveauAdministratif.code}>{c.niveauAdministratif.pluriel}</p>}
                        <div className="gd-ligne-titre"><strong translate="no">{c.titre}</strong>{c.version.privee && <span className="gd-badge">Privée</span>}{c.version.synthetique && <span className="gd-badge gd-badge-alerte">Jeu synthétique</span>}<BadgeProvisoire version={c.version} /></div>
                        <p className="gd-discret" translate="no">{c.version.source.producteur}</p>
                        <p className="gd-discret">{c.typeGeometrie === "raster" ? "Couche raster (grille de valeurs)" : `${accord(c.nombreObjets, "objet")} · ${accord(c.indicateurs.length, "indicateur")}`}</p>
                        <div className="gd-actions">
                          <button type="button" disabled={dedans} onClick={() => p.onAjouter(c)} data-gd-ajouter={c.id}>{dedans ? "Déjà sur la carte" : "Ajouter à la carte"}</button>
                          <button type="button" aria-expanded={details === c.id} onClick={() => setDetails(details === c.id ? null : c.id)}>Fiche de la couche</button>
                        </div>
                        {details === c.id && <FicheVersion couche={c} />}
                      </li>
                    );
                  })}
                  {/* Niveaux de la table des niveaux sans couche publiée (rangés avec les autres niveaux) : signalés, jamais inventés. */}
                  {couches.some((c) => c.niveauAdministratif) && !f && (p.niveaux ?? []).filter((n) => !p.couches!.some((c) => c.niveauAdministratif?.code === n.code)).map((n) => (
                    <li key={`niveau-${n.code}`} className="gd-carte-couche gd-niveau-sans-couche" data-gd-niveau-sans-couche={n.code}>
                      <p className="gd-niveau-admin" translate="no">{n.pluriel}</p>
                      <p className="gd-discret">Aucune couche publiée en base pour ce niveau.</p>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          );
          return blocIndicateurs ? [bloc, blocIndicateurs] : [bloc];
        })}
        {type === "vecteurs" && !f && !categoriePrix && (
          <li key="prix" className="gd-categorie" data-gd-categorie="prix">
            <button type="button" className="gd-entete-categorie" aria-expanded={ouvertePrix} aria-controls="gd-categorie-prix" onClick={() => basculer("prix")} data-gd-entete-categorie="prix">
              <ChevronPli ouvert={ouvertePrix} />
              <span className="gd-nom-categorie">Prix immobiliers</span>
            </button>
            {ouvertePrix && <div id="gd-categorie-prix" data-gd-prix-entree="rubrique"><PanneauPrix catalogue={p.couches} /></div>}
          </li>
        )}
      </ul>
    </div>
  );
}

/** Fiche obligatoire d'une version (concept § 7.2) : producteur, licence, attribution, période, système, empreinte, droits. */
/**
 * Source provisoire (D-GD-54) : badge visible partout où la couche paraît (catalogue, couches, fiche), avec son motif et
 * sa décision en infobulle ; rien pour une source qualifiée.
 */
export function BadgeProvisoire({ version: v }: { version: VersionRecue }) {
  if (v.qualification?.etat !== "provisoire") return null;
  return <span className="gd-badge gd-badge-alerte" title={`Source provisoire, non qualifiée (${v.qualification.decision ?? ""}) : ${v.qualification.motif ?? ""}`} data-gd-provisoire>Source provisoire</span>;
}

export function FicheVersion({ couche: c }: { couche: CoucheRecue }) {
  const v = c.version;
  return (
    <dl className="gd-fiche-version" data-gd-fiche-version>
      {v.qualification?.etat === "provisoire" && <><dt>Qualification</dt><dd className="gd-alerte" data-gd-qualification="provisoire"><span>Source provisoire, non qualifiée</span>{" "}<span translate="no">{`(${v.qualification.decision ?? ""}) — ${v.qualification.motif ?? ""}`}</span></dd></>}
      <dt>Source</dt><dd translate="no">{v.source.titre}</dd>
      <dt>Description</dt><dd translate="no">{v.source.description || c.description || "Non renseignée"}</dd>
      <dt>Version</dt><dd translate="no">{v.libelle}</dd>
      <dt>Période</dt><dd translate="no">{v.periode ?? "Non renseignée"}</dd>
      <dt>Couverture</dt><dd translate="no">{v.source.couverture}</dd>
      <dt>Licence</dt><dd translate="no">{v.licence}</dd>
      <dt>Attribution</dt><dd translate="no">{v.attribution}</dd>
      <dt>Système source</dt><dd translate="no">{v.crsSource}</dd>
      <dt>Précision</dt><dd translate="no">{v.precision ?? "Non renseignée"}</dd>
      <dt>Empreinte SHA-256</dt><dd><code translate="no">{v.empreinte}</code></dd>
      {v.urlSource && <><dt>Adresse source</dt><dd><a href={v.urlSource} target="_blank" rel="noreferrer noopener" translate="no">{v.urlSource}</a></dd></>}
      <dt>Transformations</dt><dd translate="no">{v.transformations.length ? v.transformations.join(" ; ") : "Aucune"}</dd>
      <dt>Droits par usage</dt>
      <dd><ul className="gd-droits">{USAGES.map((u) => <li key={u} data-droit={v.droits[u]}>{`${LIBELLES_USAGES[u]} : ${v.droits[u] === "autorise" ? "autorisé" : v.droits[u] === "refuse" ? "refusé" : "non qualifié"}`}</li>)}</ul></dd>
      {c.indicateurs.length > 24 && <><dt>Indicateurs</dt><dd><p>{`${c.indicateurs.length} indicateurs, regroupés en familles :`}</p><ul>{grouperIndicateurs(c.indicateurs).map((f) => <li key={`${f.theme}|${f.famille}`}><span translate="no">{`${f.theme} — ${f.famille}`}</span>{` (${accord(f.indicateurs.length, "déclinaison")})`}</li>)}</ul></dd></>}
      {c.indicateurs.length > 0 && c.indicateurs.length <= 24 && <><dt>Indicateurs</dt><dd><ul>{c.indicateurs.map((i) => <li key={i.id}><span translate="no">{`${i.titre} (${i.unite})`}</span>{` — ${i.nature === "calcule" ? "résultat calculé" : "valeur de la source"} ; ${accord(i.absentes, "valeur absente", "valeurs absentes")}`}<br /><span className="gd-discret" translate="no">{i.methode}</span></li>)}</ul></dd></>}
    </dl>
  );
}

/**
 * Liste « Coloration » d'une couche (D-GD-32) : les seuls modes de style, couleur unie ou une couleur par entité. Aucun
 * indicateur ne s'y choisit et aucun indicateur ne recolore la couche : la coloration reste celle choisie ici.
 */
function ChoixColoration(p: { couche: CoucheRecue; coucheId: string; style: StyleCouche; onStyle(s: StyleCouche): void }) {
  const c = p.couche;
  return (
    <label className="gd-champ"><span>Style</span>
      <span className="gd-choix-style"><select value={p.style.mode === "categories" ? ENTITES : ""} onChange={(e) => {
        if (e.target.value === ENTITES) return p.onStyle({ mode: "categories" });
        p.onStyle(c.styleDefaut.mode === "simple" ? c.styleDefaut : { mode: "simple", couleur: "#2b8cbe" });
      }} data-gd-coloration={p.coucheId}>
        <option value="">Couleur unie</option>
        <option value={ENTITES}>Une couleur par entité</option>
      </select><IconeTabler nom="chevron-down" /></span>
    </label>
  );
}

function ArbreIndicateurs(p: { liste: readonly IndicateurRecu[]; cle: string; courant: IndicateurRecu | null; onChoix(f: FamilleIndicateurs<IndicateurRecu>): void }) {
  const [recherche, setRecherche] = useState("");
  const arbre = arbreIndicateurs(p.liste, recherche);
  const familles = arbre.reduce((n, b) => n + b.familles.length, 0);
  const cherche = recherche.trim() !== "";
  return (
    <div className="gd-arbre" data-gd-arbre={p.cle}>
      <label className="gd-champ">Rechercher un indicateur
        <input type="search" value={recherche} onChange={(e) => setRecherche(e.target.value)} onKeyDown={(e) => { if (e.key === "Escape" && recherche) { e.preventDefault(); setRecherche(""); } }} placeholder="Ex. : chômage, âge, logement" data-gd-arbre-recherche />
      </label>
      <p className="gd-discret" role="status" data-gd-arbre-compte>{cherche ? (familles ? accord(familles, "famille trouvée", "familles trouvées") : "Aucun indicateur ne correspond.") : accord(arbre.length, "thème")}</p>
      <ul className="gd-arbre-themes">
        {arbre.map((b) => (
          <li key={b.theme}>
            <details open={cherche || (p.courant !== null && b.familles.some((f) => f.indicateurs.includes(p.courant!)))} data-gd-arbre-theme={b.theme}>
              <summary><span translate="no">{b.theme}</span>{` (${b.familles.length})`}</summary>
              <ul>
                {b.familles.map((f) => {
                  const actif = p.courant !== null && f.indicateurs.includes(p.courant);
                  return (
                    <li key={f.famille}>
                      <button type="button" className="gd-arbre-famille" aria-pressed={actif} onClick={() => p.onChoix(f)} data-gd-arbre-famille={f.famille}>
                        <span translate="no">{f.famille}</span>
                        <span className="gd-discret" translate="no">{f.indicateurs[0]!.unite}</span>
                        {f.indicateurs.length > 1 && <span className="gd-discret">{`${f.indicateurs.length} déclinaisons`}</span>}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </details>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Rubrique « Indicateurs » du catalogue (D-GD-31) : réunion des indicateurs des couches du catalogue, un seul actif. */
export interface RubriqueIndicateurs { readonly liste: readonly IndicateurRecu[]; readonly actif: CleIndicateur | null; onChoix(i: IndicateurRecu): void }

function RubriqueIndicateursContenu(p: RubriqueIndicateurs) {
  const familles = grouperIndicateurs(p.liste);
  const courant = p.actif ? indicateurPourCle(p.liste, p.actif) : null;
  const famille = courant ? (familles.find((f) => f.indicateurs.includes(courant)) ?? null) : null;
  const milieu = courant?.milieu ?? "ensemble";
  const sexe = courant?.sexe ?? "ensemble";
  const changer = (dim: "modalite" | "milieu" | "sexe", modalite: string | null, m: Milieu, s: Sexe) => {
    const i = famille && declinaisonProche(famille, modalite, m, s, dim);
    if (i) p.onChoix(i);
  };
  return (
    <div className="gd-rubrique-indicateurs" data-gd-rubrique-indicateurs>
      <p className="gd-discret">Un indicateur choisi ici affiche sa valeur sur chaque entité des couches chargées qui le portent ; un seul à la fois ; la coloration des couches ne change pas.</p>
      <ArbreIndicateurs liste={p.liste} cle="catalogue" courant={courant} onChoix={(f) => p.onChoix(f === famille && courant ? courant : declinaisonParDefaut(f))} />
      {famille && courant && famille.indicateurs.length > 1 && (
        <div className="gd-dimensions" data-gd-dimensions="catalogue">
          {famille.modalites.length > 1 && (
            <label className="gd-champ">Modalité
              <select data-gd-dimension="modalite" value={courant.modalite ?? ""} onChange={(e) => changer("modalite", e.target.value || null, milieu, sexe)}>
                {famille.modalites.map((m) => (m === null ? <option key="" value="">Sans modalité</option> : <option key={m} value={m} translate="no">{m}</option>))}
              </select>
            </label>
          )}
          {famille.milieux.length > 1 && (
            <label className="gd-champ">Milieu de résidence
              <select data-gd-dimension="milieu" value={milieu} onChange={(e) => changer("milieu", courant.modalite, e.target.value as Milieu, sexe)}>
                {famille.milieux.map((m) => <option key={m} value={m}>{LIBELLES_MILIEU[m]}</option>)}
              </select>
            </label>
          )}
          {famille.sexes.length > 1 && (
            <label className="gd-champ">Sexe
              <select data-gd-dimension="sexe" value={sexe} onChange={(e) => changer("sexe", courant.modalite, milieu, e.target.value as Sexe)}>
                {famille.sexes.map((x) => <option key={x} value={x}>{LIBELLES_SEXE[x]}</option>)}
              </select>
            </label>
          )}
        </div>
      )}
    </div>
  );
}

export function PanneauCouches(p: {
  composition: Composition; couches: Map<string, CoucheRecue>; disponibilite: Record<string, Disponibilite>;
  rangement?: RangementCatalogue | undefined;
  /** État d'affichage de chaque couche visible dans la vue (P3-4). */
  etats?: ReadonlyMap<string, "chargement" | "vide" | "ok">;
  /** Couches dont les tuiles sont refusées par le serveur (P2) : état « refusée », la carte reste utilisable. */
  refusees?: ReadonlyMap<string, number>;
  /** Objets distincts dessinés dans la vue, par couche (P3-4). */
  nombres?: ReadonlyMap<string, number>;
  onVisibilite(id: string): void; onOpacite(id: string, o: number): void; onEtiquettes(id: string): void; onRegrouper?(id: string): void; onDeplacer(id: string, s: 1 | -1): void; onRetirer(id: string): void;
  palette: readonly Color[];
  onPalette(id: string): void;
  onLegende(id: string): void;
  onStyle(id: string, s: StyleCouche): void; onTable(id: string): void;
  /** Indicateur actif du catalogue (D-GD-31, D-GD-32) : par couche qui le porte ; couches où ses valeurs sont masquées. */
  indicateurs?: ReadonlyMap<string, IndicateurRecu> | undefined; masques?: ReadonlySet<string> | undefined; onAfficherIndicateur?(id: string, afficher: boolean): void;
  /** Coloration selon l'indicateur actif (D-GD-55) : couches où elle est coupée. */
  colorationsCoupees?: ReadonlySet<string>; onColorerIndicateur?(id: string, colorer: boolean): void;
  /** Classes et couleurs (D-GD-62) : valeurs lues des couches colorées, réglages à ramener. */
  classements?: ReadonlyMap<string, readonly ValeurIndicateur[]>; pasClassement?: ReadonlyMap<string, readonly PasClassement[]>;
  onClassement?(id: string, r: ReglageClasses | undefined, geste?: string): void; onAnnulerClassement?(id: string): void;
  /** Trait, hachures et styles gardés (GEO-048, GEO-050) ; style ouvert par un lien (GEO-051). */
  onDessin(id: string, d: DessinCouche | undefined): void; onStyleGarde(id: string, s: StyleEnregistre): void; onAnnonce(m: string): void;
  styleLien?: string | null; onFermerLien?(): void;
}) {
  const [groupeActif, choisirGroupe] = useState("");
  const lien = p.styleLien ? <StyleDuLien key={p.styleLien} id={p.styleLien} onAppliquer={p.onStyleGarde} onAnnonce={p.onAnnonce} onFermer={() => p.onFermerLien?.()}
    couches={[...p.composition.couches].reverse().filter((k) => p.couches.get(k.coucheId) && !p.couches.get(k.coucheId)!.raster).map((k) => ({ id: k.coucheId, titre: p.couches.get(k.coucheId)!.titre }))} /> : null;
  if (!p.composition.couches.length) return <>{lien}<p className="gd-etat">Aucune couche active : ajoutez-en depuis le Catalogue.</p></>;
  const ordre = [...p.composition.couches].reverse();
  const groupes = groupesComposition(p.composition, p.couches, p.rangement);
  const courant = groupes.find((g) => g.id === groupeActif);
  const selection = courant ? new Set(courant.coucheIds) : null;
  return (
    <>
    {lien}
    {p.rangement ? (
      <label className="gd-champ">Filtrer par groupe
        <select value={courant ? `cat:${courant.id}` : ""} data-gd-groupe-composition onChange={(e) => choisirGroupe(e.target.value.slice(4))}>
          <option value="">Toutes les couches</option>
          {groupes.map((g) => <option key={g.id} value={`cat:${g.id}`} translate="no">{g.libelle} ({g.coucheIds.length})</option>)}
        </select>
      </label>
    ) : <p className="gd-discret" role="status">Rangement des couches non évalué</p>}
    {courant && <p className="gd-discret">L’ordre des couches reste celui de toute la carte.</p>}
    <ol className="gd-liste" data-gd-couches>
      {ordre.map((k, i) => {
        if (selection && !selection.has(k.coucheId)) return null;

        const c = p.couches.get(k.coucheId);
        const d = p.disponibilite[k.coucheId];
        const indispo = d && d.etat !== "disponible";
        return (
          <li key={k.coucheId} className="gd-carte-couche" data-gd-couche-active={k.coucheId}>
            <div className="gd-ligne-titre">
              <label className="gd-case"><input type="checkbox" checked={k.visible} onChange={() => p.onVisibilite(k.coucheId)} /><IconeTabler nom="eye" /><span translate="no">{c?.titre ?? k.coucheId}</span></label>{c && <BadgeProvisoire version={c.version} />}
            </div>
            <p className="gd-discret">
              <span>Version enregistrée</span>{": "} <span translate="no" data-gd-version-composition>{k.versionId}</span>
              {c?.version.source.titre && <> · <span translate="no">{c.version.source.titre}</span></>}
            </p>
            {k.filtre && <p className="gd-discret" data-gd-filtre-composition>Filtre actif</p>}
            {indispo && <p role="status" className="gd-alerte" data-gd-indisponible>{d.motif}</p>}
            {k.visible && p.refusees?.has(k.coucheId) && <p className="gd-alerte" role="status" data-gd-etat-couche="refusee">Tuiles refusées par le serveur : couche inaccessible.</p>}
            {k.visible && p.etats?.get(k.coucheId) === "chargement" && <p className="gd-discret" role="status" data-gd-etat-couche="chargement">Chargement…</p>}
            {k.visible && p.etats?.get(k.coucheId) === "ok" && p.nombres?.has(k.coucheId) && <p className="gd-discret" data-gd-etat-couche="ok"><span>{`${formatNombre(p.nombres.get(k.coucheId)!, 0)} ${p.nombres.get(k.coucheId)! < 2 ? "objet dessiné dans la vue" : "objets dessinés dans la vue"}`}</span></p>}
            {k.visible && p.etats?.get(k.coucheId) === "vide" && <p className="gd-discret" role="status" data-gd-etat-couche="vide">Aucun objet dans la vue : déplacez ou dézoomez la carte.</p>}
            {/* Limites administratives (D-GD-44) : un mélange de versions n'est jamais silencieux, les frontières d'une version
                antérieure peuvent ne pas coïncider avec celles des autres niveaux. */}
            {d?.etat === "disponible" && d.versionPlusRecente && (c?.niveau
              ? <p role="status" className="gd-alerte" data-gd-version-anterieure={k.coucheId}>Contours d'une version antérieure : leurs limites peuvent ne pas coïncider avec celles des autres niveaux administratifs. Retirez cette couche puis ajoutez-la depuis le Catalogue pour afficher la version publiée.</p>
              : <p className="gd-discret">Une version plus récente de cette source est publiée ; la carte garde la version enregistrée.</p>)}
            {c && !c.raster && <ChoixColoration couche={c} style={k.style} onStyle={(st) => p.onStyle(k.coucheId, st)} coucheId={k.coucheId} />}
            {k.style.mode === "simple" && <label className="gd-champ">Couleur<input type="color" value={k.style.couleur} onChange={(e) => p.onStyle(k.coucheId, { mode: "simple", couleur: e.target.value })} /></label>}
            {!indispo && c && <PaletteCouche couleurs={p.palette} onOuvrir={() => p.onPalette(k.coucheId)}
              {...(k.style.mode === "simple" ? { onAppliquer: (couleur: string) => p.onStyle(k.coucheId, { mode: "simple", couleur }) } : {})} />}
            <label className="gd-champ">{`Opacité : ${Math.round(k.opacite * 100)} %`}<input type="range" min={0} max={100} value={Math.round(k.opacite * 100)} onChange={(e) => p.onOpacite(k.coucheId, Number(e.target.value) / 100)} /></label>
            {c && !c.raster && !indispo && <>
              <TraitHachures couche={k} geometrie={c.typeGeometrie} coloree={!!p.indicateurs?.get(k.coucheId) && !p.colorationsCoupees?.has(k.coucheId)} onDessin={(d) => p.onDessin(k.coucheId, d)} />
              <GalerieStyles couche={k} onAppliquer={(s) => p.onStyleGarde(k.coucheId, s)} onAnnonce={p.onAnnonce} />
            </>}
            <button type="button" className="gd-action-style" data-gd-voir-legende={k.coucheId}
              disabled={!!indispo || !k.visible} onClick={() => p.onLegende(k.coucheId)}>
              <IconeTabler nom="list-details" />Voir la légende
            </button>
            {c && !c.raster && <label className="gd-case"><input type="checkbox" checked={!!k.etiquettes} onChange={() => p.onEtiquettes(k.coucheId)} data-gd-etiquettes={k.coucheId} />Libellés (nom)</label>}
            {c && (c.typeGeometrie === "point" || c.typeGeometrie === "mixte") && p.onRegrouper && (
              <label className="gd-case" title="Points réunis en grappes numérotées jusqu'au zoom 13 ; touchez une grappe pour vous en rapprocher. Sans effet sur une couche filtrée.">
                <input type="checkbox" checked={!!k.regrouper} onChange={() => p.onRegrouper?.(k.coucheId)} data-gd-regrouper={k.coucheId} />Regrouper les points
              </label>
            )}
            {c?.raster && <p className="gd-discret" data-gd-raster-info={k.coucheId}><span translate="no">{`${c.raster.grandeur}${c.raster.unite ? ` (${c.raster.unite})` : ""}`}</span> · Couche raster : symbologie de la source, touchez la carte pour lire une valeur.</p>}
            {c && p.indicateurs?.get(k.coucheId) && (
              <label className="gd-case" data-gd-indicateur-affiche={k.coucheId}>
                <input type="checkbox" checked={!p.masques?.has(k.coucheId)} onChange={(e) => p.onAfficherIndicateur?.(k.coucheId, e.target.checked)} />
                Afficher l'indicateur
                <span className="gd-discret" translate="no">{` — ${p.indicateurs.get(k.coucheId)!.titre}`}</span>
              </label>
            )}
            {c && p.indicateurs?.get(k.coucheId) && (
              <label className="gd-case" data-gd-indicateur-couleur={k.coucheId}>
                <input type="checkbox" checked={!p.colorationsCoupees?.has(k.coucheId)} onChange={(e) => p.onColorerIndicateur?.(k.coucheId, e.target.checked)} />
                Colorer selon l'indicateur
              </label>
            )}
            {c && p.onClassement && p.indicateurs?.get(k.coucheId) && p.classements?.has(k.coucheId) && (
              <ClassesCouleurs cle={k.coucheId} valeurs={p.classements.get(k.coucheId)!} indicateurId={p.indicateurs.get(k.coucheId)!.id} reglage={k.classement}
                onReglage={(r, geste) => p.onClassement!(k.coucheId, r, geste)} onAnnuler={p.pasClassement?.get(k.coucheId)?.length ? () => p.onAnnulerClassement?.(k.coucheId) : null} />
            )}
            <div className="gd-actions">
              <button type="button" onClick={() => p.onDeplacer(k.coucheId, 1)} disabled={i === 0} aria-label={`Monter ${c?.titre ?? ""}`}>Monter</button>
              <button type="button" onClick={() => p.onDeplacer(k.coucheId, -1)} disabled={i === ordre.length - 1} aria-label={`Descendre ${c?.titre ?? ""}`}>Descendre</button>
              <button type="button" onClick={() => p.onTable(k.coucheId)} disabled={!!indispo || !!c?.raster}>Table</button>
              <button type="button" onClick={() => p.onRetirer(k.coucheId)}>Retirer</button>
            </div>
          </li>
        );
      })}
    </ol>
    </>
  );
}

function Pastille({ couleur, absente = false }: { couleur: string; absente?: boolean }) {
  return (
    <span className="gd-pastille" style={{ color: absente ? "currentColor" : couleur, background: absente ? PASTILLE_ABSENTE : couleur }}>
      <IconeTabler nom={absente ? "square-half" : "square-filled"} />
    </span>
  );
}

/** « 12 entrées », écrit comme tout nombre d'interface. */
export const texteEntrees = (n: number | null) => n === null ? "Entrées non évaluées" : `${formatNombre(n, 0)} ${n > 1 ? "entrées" : "entrée"}`;

export function PanneauLegende(p: {
  legendes: ReturnType<typeof legendesEffectives<ColorationLegende>>;
  couches: ReadonlyMap<string, CoucheRecue>;
  /** Absent : l'hôte donne lui-même le retour à la couche, hors d'une légende pliée. */
  onRetour?: (id: string) => void;
  /** Au-delà de ce nombre d'entrées, un calque est replié sous son titre ; absent : tout est montré. */
  plierAuDela?: number;
}) {
  if (!p.legendes.length) return <p className="gd-etat">Aucune couche visible.</p>;
  return (
    <div data-gd-legende>
      {p.legendes.map(k => {
        const c = p.couches.get(k.coucheId);
        const r = k.mode === "raster" ? k.raster : null;
        const nombre = nombreEntrees(k), plie = p.plierAuDela !== undefined && nombre !== null && nombre > p.plierAuDela;
        const titre = <span translate="no">{c?.titre ?? k.coucheId}</span>;
        const contenu = <>
            {k.mode === "version-indisponible" || (k.mode === "raster" && !r)
              ? <p role="status">Légende non évaluée pour cette version.</p>
              : k.mode === "indicateur"
                ? <EntreesIndicateur indicateur={k.coloration.indicateur} entrees={k.entrees} lue={k.coloration.lue ?? null} couche={c ?? null} />
                : k.mode === "simple" || k.mode === "ancien"
                  ? <p className="gd-entree">{k.dessin ? <EchantillonStyle couleur={k.mode === "simple" ? k.couleur : "#2b8cbe"} opacite={k.opacite} dessin={k.dessin} largeur={40} hauteur={28} /> : <Pastille couleur={k.mode === "simple" ? k.couleur : "#2b8cbe"} />}Objets de la couche</p>
                  : null}
            {r && <>
              <p translate="no">{`${r.grandeur}${r.unite ? ` (${r.unite})` : ""}`}</p>
              {r.classes ? (
                <ul className="gd-entrees">{r.classes.map(cl => <li key={cl.valeur} className="gd-entree"><Pastille couleur={cl.couleur} /><span translate="no">{cl.libelle}</span></li>)}</ul>
              ) : (
                <div className="gd-degrade-bloc">
                  <div className="gd-degrade" style={{ background: degradeCss(r.palette) }} role="img" aria-label={`Dégradé de ${formatNombre(r.min, 2)} à ${formatNombre(r.max, 2)}`} />
                  <div className="gd-degrade-bornes"><span>{formatNombre(r.min, Math.abs(r.min) >= 100 ? 0 : 2)}</span><span>{formatNombre(r.max, Math.abs(r.max) >= 100 ? 0 : 2)}</span></div>
                </div>
              )}
              <p className="gd-discret">Cellule sans valeur : transparente (non évaluée, jamais zéro).</p>
            </>}
            {k.mode === "categories" && <>
              <p>Une couleur par entité (repère visuel, sans valeur).</p>
              {!k.entrees ? <p role="status" className="gd-discret">Chargement des couleurs…</p> : (
                <ul className="gd-entrees">{k.entrees.map(e => <li key={String(e.classe)} className="gd-entree" data-gd-entite={e.couleur ? "" : undefined}>{e.couleur && <Pastille couleur={e.couleur} />}<span translate={e.couleur ? "no" : undefined}>{e.libelle}</span></li>)}</ul>
              )}
            </>}
            {(k.mode !== "indicateur" || !k.coloration.lue) && (
              <p className="gd-discret"><span>Source et version</span>{" "}{c?.version.id === k.versionId && <span translate="no">{c.version.attribution} </span>}{c?.version.id === k.versionId && c.version.libelle?.trim() && c.version.libelle.trim() !== k.versionId
                ? <span translate="no">{c.version.libelle}</span> : <span>{libelleVersion(c?.version.id === k.versionId ? c.version.libelle : null, k.versionId)}</span>}</p>
            )}
            {p.onRetour && <button type="button" className="gd-action-style" onClick={() => p.onRetour?.(k.coucheId)}>
              <IconeTabler nom="arrow-left" />Retour à la couche
            </button>}
        </>;
        return (
          <section key={k.coucheId} className="gd-legende" tabIndex={-1} data-gd-legende-couche={k.coucheId}
            data-gd-legende-raster={r ? "" : undefined}>
            {plie ? <details className="gd-section-diagramme" data-gd-legende-pliee>
              <SommairePliable titre={titre} resume={k.mode === "categories" && c && c.nombreObjets > nombre!
                ? `${texteEntrees(nombre)} · ${formatNombre(c.nombreObjets, 0)} objets dans la source` : texteEntrees(nombre)} />
              {contenu}
            </details> : <><h3>{titre}</h3>{contenu}</>}
          </section>
        );
      })}
    </div>
  );
}

type FiltreTable = { propriete: string; operateur: "egal" | "contient"; valeur: string };

type RenduTableSource = {
  entete: ReactNode;
  rendreIndicateur(indicateur: IndicateurRecu): ReactNode;
  rendreValeur(valeur: ValeurRecue | undefined): ReactNode;
  onTable404?: (zone: string | null) => void;
};

type PropsTableAttributs = {
  couche: CoucheRecue;
  /** Zone d'étude qui filtre (D-GD-41) : seuls les objets qui la recoupent ; null = aucune. */
  zone?: { readonly id: string; readonly nom: string } | null;
} & (
  | { renduSource?: undefined; onSelection(code: string): void; onFiltre(filtre: FiltreTable | null): void; filtreActif: FiltreTable | null; onFermer(): void }
  | { renduSource: RenduTableSource; onSelection?(code: string): void; onFermer?(): void }
);

export function TableAttributs(p: PropsTableAttributs) {
  const { couche, renduSource, onSelection, onFermer } = p;
  const onTable404 = renduSource?.onTable404;
  const zoneId = p.zone?.id ?? null;
  const [pagination, setPagination] = useState({ page: 1, zoneId });
  const page = renduSource && pagination.zoneId !== zoneId ? 1 : pagination.page;
  const setPage = (numero: number) => setPagination({ page: numero, zoneId });
  const [tri, setTri] = useState<"nom" | "code">("nom");
  const [ordre, setOrdre] = useState<"asc" | "desc">("asc");
  const [filtreLocal, setFiltreLocal] = useState<FiltreTable | null>(null);
  const filtreActif = p.renduSource ? filtreLocal : p.filtreActif;
  const [propriete, setPropriete] = useState(filtreActif?.propriete ?? "nom");
  const [operateur, setOperateur] = useState<"egal" | "contient">(filtreActif?.operateur ?? "contient");
  const [valeur, setValeur] = useState(filtreActif?.valeur ?? "");
  const taille = 25;
  const versionSource = renduSource ? couche.version.id : null;
  const requete = useMemo(() => ({
    coucheId: couche.id, versionSource, parametres: { page, taille, tri, ordre, ...(filtreActif ?? {}), zone: zoneId },
  }), [couche.id, versionSource, page, tri, ordre, filtreActif, zoneId]);
  const [lecture, setLecture] = useState<{ requete: typeof requete; donnees: { total: number; lignes: LigneTable[] } } | null>(null);
  const [echec, setEchec] = useState<{ requete: typeof requete; message: string } | null>(null);
  useEffect(() => {
    let vivant = true;
    setEchec(null);
    api.table(requete.coucheId, requete.parametres)
      .then((donnees) => vivant && setLecture({ requete, donnees }))
      .catch((e: Error) => {
        // Dans Source, le constat concerne la requête lancée, même si le Tableau a été démonté depuis.
        if (e instanceof ErreurGeoData && e.statut === 404) onTable404?.(requete.parametres.zone);
        if (vivant) setEchec({ requete, message: e.message });
      });
    return () => { vivant = false; };
  }, [requete, onTable404]);
  useEffect(() => setPagination({ page: 1, zoneId }), [zoneId]);

  // Dans Source, la table n'affiche que la réponse à la lecture courante, dès le premier rendu de la transition.
  const donnees = lecture && (!renduSource || lecture.requete === requete) ? lecture.donnees : null;
  const erreur = echec && (!renduSource || echec.requete === requete) ? echec.message : null;
  const pages = donnees ? Math.max(1, Math.ceil(donnees.total / taille)) : 1;
  const colonnes = indicateursPrincipaux(couche.indicateurs);
  const trier = (t: "nom" | "code") => { if (t === tri) setOrdre(ordre === "asc" ? "desc" : "asc"); else { setTri(t); setOrdre("asc"); } setPage(1); };
  const filtrer = (filtre: FiltreTable | null) => {
    setPage(1);
    if (p.renduSource) setFiltreLocal(filtre);
    else p.onFiltre(filtre);
  };
  return (
    <section className="gd-table" aria-label="Table des attributs" data-gd-table={couche.id}>
      <div className="gd-ligne-titre"><h3 translate="no">{couche.titre}</h3>{onFermer && <button type="button" onClick={onFermer}>Fermer la table</button>}</div>
      {renduSource?.entete}
      {p.zone && <p className="gd-discret" data-gd-table-zone={p.zone.id}><span>Objets qui recoupent la zone d'étude</span> <span translate="no">{`« ${p.zone.nom} »`}</span></p>}
      <form className="gd-filtre" onSubmit={(e) => { e.preventDefault(); filtrer(valeur.trim() ? { propriete, operateur, valeur: valeur.trim() } : null); }}>
        <label className="gd-champ">Propriété<select value={propriete} onChange={(e) => setPropriete(e.target.value)}><option value="nom">nom</option><option value="code">code</option>{couche.proprietesExposees.map((x) => <option key={x} value={x} translate="no">{x}</option>)}</select></label>
        <label className="gd-champ">Condition<select value={operateur} onChange={(e) => setOperateur(e.target.value as "egal" | "contient")}><option value="contient">contient</option><option value="egal">est égal à</option></select></label>
        <label className="gd-champ">Valeur<input value={valeur} onChange={(e) => setValeur(e.target.value)} /></label>
        <button type="submit">Filtrer</button>
        {filtreActif && <button type="button" onClick={() => { setValeur(""); filtrer(null); }}>Retirer le filtre</button>}
      </form>
      {erreur && <p role="alert" className="gd-alerte">{erreur}</p>}
      {!donnees && !erreur && <p role="status">Chargement de la table…</p>}
      {donnees && (
        <>
          <p className="gd-discret" role="status">{`${accord(donnees.total, "objet")} · page ${page} sur ${pages}`}</p>
          {colonnes.length < couche.indicateurs.length && <p className="gd-discret" data-gd-colonnes-principales>
            {renduSource ? `${colonnes.length} indicateurs principaux sur ${couche.indicateurs.length}` : `${colonnes.length} indicateurs principaux sur ${couche.indicateurs.length} ; la fiche d'un objet les montre tous.`}
          </p>}
          <div className="gd-defilement">
            <table>
              <thead><tr>
                <th scope="col" aria-sort={tri === "code" ? (ordre === "asc" ? "ascending" : "descending") : "none"}><button type="button" onClick={() => trier("code")}>Code</button></th>
                <th scope="col" aria-sort={tri === "nom" ? (ordre === "asc" ? "ascending" : "descending") : "none"}><button type="button" onClick={() => trier("nom")}>Nom</button></th>
                {colonnes.map((i) => <th key={i.id} scope="col" translate={renduSource ? undefined : "no"}>{renduSource ? renduSource.rendreIndicateur(i) : `${i.titre} (${i.unite})`}</th>)}
                {onSelection && <th scope="col"><span className="sr-only">Actions</span></th>}
              </tr></thead>
              <tbody>
                {donnees.lignes.map((l) => (
                  <tr key={l.code} data-gd-ligne={l.code}>
                    <td translate="no">{l.code}</td>
                    <td translate={renduSource && l.nom === null ? undefined : "no"}>{l.nom ?? (renduSource ? "Nom non renseigné" : "—")}</td>
                    {colonnes.map((i) => {
                      const valeurLue = l.valeurs[i.id];
                      return <td key={i.id} data-absente={valeurLue?.valeur == null ? "" : undefined}>{renduSource ? renduSource.rendreValeur(valeurLue) : formaterValeur(valeurLue)}</td>;
                    })}
                    {onSelection && <td><button type="button" onClick={() => onSelection(l.code)} aria-label={`Voir la fiche de ${l.nom ?? l.code}`}>Fiche</button></td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="gd-actions">
            <button type="button" disabled={page <= 1} onClick={() => setPage(page - 1)}>Page précédente</button>
            <button type="button" disabled={page >= pages} onClick={() => setPage(page + 1)}>Page suivante</button>
          </div>
        </>
      )}
    </section>
  );
}


/** Valeur d'une couche raster au point touché (D-GD-13) : « non évaluée » hors emprise ou sans donnée, jamais zéro. */
export function FicheValeur(p: { titre: string; etat: "chargement" | "erreur" | "ok"; recue?: ValeurRasterRecue; erreur?: string; onFermer(): void }) {
  if (p.etat === "chargement") return <p role="status" className="gd-etat">Lecture de la valeur…</p>;
  if (p.etat === "erreur") return <p role="alert" className="gd-etat">{p.erreur}</p>;
  const r = p.recue!;
  return (
    <article className="gd-fiche" data-gd-valeur-raster>
      <h3 translate="no">{p.titre}</h3>
      <p className="gd-discret">{`lon ${r.lon.toFixed(5)} · lat ${r.lat.toFixed(5)}`}</p>
      <dl className="gd-valeurs"><div data-absente={r.valeur === null ? "" : undefined}><dt translate="no">{r.grandeur}</dt><dd>{r.valeur === null ? (r.motif ? libelleNonEvalue(r.motif) : "Non évaluée (hors emprise ou cellule sans donnée)") : r.classe ? <span translate="no">{r.classe}</span> : `${formatNombre(r.valeur, Math.abs(r.valeur) >= 100 ? 0 : 2)}${r.unite ? ` ${r.unite}` : ""}`}</dd></div></dl>
      <div className="gd-actions"><button type="button" onClick={p.onFermer}>Fermer</button></div>
    </article>
  );
}

/**
 * Légende de la coloration selon l'indicateur actif (D-GD-55), sur la carte : indicateur, unité, classes (bornes et nombre
 * d'entités), valeur absente en gris (jamais zéro), source de la couche et son statut provisoire le cas échéant.
 */
export function LegendeIndicateur(p: { colorations: ReadonlyMap<string, ColorationLegende>; couches: ReadonlyMap<string, CoucheRecue>; /** Panneau Données ouvert à gauche (bureau). */ decalee?: boolean }) {
  const titres = [...p.colorations.values()].map((c) => c.indicateur.titre);
  const bascule = useBasculeLegende(<span translate="no">{titres[0]}{titres.length > 1 ? ` (+${titres.length - 1})` : ""}</span>);
  const boite = useRef<HTMLElement>(null);
  useEffect(() => (boite.current?.parentElement ? suivreCredits(boite.current.parentElement) : undefined), []);
  return (
    <section ref={boite} className={`gd-legende-indicateur${p.decalee ? " gd-legende-decalee" : ""}${bascule.classe}`} aria-label="Légende de l'indicateur" data-gd-legende-indicateur>
      {bascule.bouton}
      <div id={bascule.corps} className="gd-legende-corps">
      {[...p.colorations].map(([id, c]) => {
        const couche = p.couches.get(id);
        return (
          <div key={id}>
            <EntreesIndicateur indicateur={c.indicateur} entrees={c.entrees} lue={c.lue ?? null} couche={couche ?? null} />
          </div>
        );
      })}
      </div>
    </section>
  );
}

/** Coloration d'une couche et sa légende lue (P9) ; `lue` absente tant que la version de la couche n'est pas connue. */
export type ColorationLegende = { indicateur: IndicateurRecu; entrees: readonly EntreeLegende[]; lue?: LegendeLue | null };

/**
 * Légende lue d'un indicateur coloré (D-GD-55 ; P9, carto-2 L1-L5), identique sur la carte et dans l'onglet : titre et
 * unité, période (de l'indicateur, sinon de la version, sinon « non évaluée »), classification nommée, classes, valeur
 * absente hachurée et ventilée par motif (jamais zéro), lieu sélectionné, source et version.
 */
function EntreesIndicateur({ indicateur: i, entrees, lue, couche }: { indicateur: IndicateurRecu; entrees: readonly EntreeLegende[]; lue: LegendeLue | null; couche: CoucheRecue | null }) {
  const lieu = lue?.lieu ?? null;
  return (
    <>
      <h3 translate="no">{i.titre}{i.unite ? ` (${i.unite})` : ""}</h3>
      {lue && (
        <p className="gd-discret" data-gd-legende-periode={lue.periode.origine}>
          {lue.periode.origine === "non-evaluee" ? <span>Période : non évaluée</span>
            : <><span>Période :</span> <span translate="no">{lue.periode.texte}</span>{lue.periode.origine === "version" && <> <span>(période de la version)</span></>}</>}
          {lue.nature === "calcule" && <>{" · "}<span>Résultat calculé</span></>}
        </p>
      )}
      {lue && (
        <p className="gd-discret" data-gd-legende-classification={`${lue.classification.methode}:${lue.classification.classes}:${lue.classification.palette}`}>
          <span>{LIBELLES_METHODES[lue.classification.methode]}</span>{", "}<span>{`${lue.classification.classes} classes`}</span>{" · "}
          <span>palette</span> <span>{PALETTES_CLASSES[lue.classification.palette].libelle}</span> <span>{lue.classification.natureP === "sequentielle" ? "(séquentielle)" : "(divergente)"}</span>
          {lue.classification.personnalisees && <>{" · "}<span>couleurs choisies à la main</span></>}
        </p>
      )}
      <ul className="gd-entrees" data-gd-legende-classes>
        {entrees.map((e) => {
          const courante = !!lieu && lieu.classe === e.classe;
          return [
            <li key={String(e.classe)} className={`gd-entree${courante ? " gd-entree-courante" : ""}`} aria-current={courante ? "true" : undefined} data-gd-legende-classe={String(e.classe)}>
              <Pastille couleur={e.couleur} absente={e.classe === "absente"} />
              {e.classe === "absente" ? <span>Valeur absente</span> : <span translate="no">{e.libelle}</span>}
              <span className="gd-discret" translate="no">{` (${e.effectif})`}</span>
            </li>,
            // Absences ventilées par motif (L3) : hors `.gd-entree`, un motif sans effectif n'a pas de ligne.
            e.classe === "absente" && lue && lue.absences.parMotif.length > 0 ? (
              <li key="motifs" className="gd-legende-motifs-ligne">
                <ul className="gd-legende-motifs" data-gd-legende-motifs>
                  {lue.absences.parMotif.map((m) => <li key={m.motif} data-gd-legende-motif={m.motif}><span>{libelleAbsence(m.motif)}</span><span className="gd-discret" translate="no">{` (${m.effectif})`}</span></li>)}
                </ul>
              </li>
            ) : null,
          ];
        })}
      </ul>
      {lieu && (
        <p className="gd-legende-lieu" data-gd-legende-lieu={String(lieu.classe)}>
          {lieu.classe === "absente" ? <><span>Entité sélectionnée : valeur absente</span>{" — "}<span>{libelleAbsence(lieu.motif ?? "non-evaluee")}</span></> : <span>Entité sélectionnée : dans cette classe</span>}
        </p>
      )}
      {couche && <SourceLegende couche={couche} />}
    </>
  );
}

/** Source de la légende (L4) : titre, version, attribution, statut provisoire, et la fiche de version dépliable. */
function SourceLegende({ couche: c }: { couche: CoucheRecue }) {
  const v = c.version;
  return (
    <div className="gd-legende-source" data-gd-legende-source>
      <p className="gd-discret">
        <span translate="no">{`${v.source.titre} — ${v.libelle}`}</span><br />
        <span translate="no">{v.attribution}</span>{v.qualification?.etat === "provisoire" && <>{" · "}<span>Source provisoire</span></>}
      </p>
      <details data-gd-legende-version>
        <summary>Source et version</summary>
        <FicheVersion couche={c} />
      </details>
    </div>
  );
}


