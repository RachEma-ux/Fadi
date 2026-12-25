import { Fragment, useEffect, useRef, useState } from "react";
import { canonique, NOMS_METHODES, NOMS_RUBRIQUES, type CatalogueThematiqueLu, type DefinitionDiagramme, type EntreeCatalogue, type SelectionCatalogue, type PreuveCatalogue, type ResultatAnalyse, type RubriqueAnalyse } from "@parcours/geodata-model";
import { lireCatalogueThematique } from "../client";
import { IconeTabler } from "./IconeTabler";
import { libelleTypeBien } from "./prix-ops";
import { SommairePliable } from "./SommairePliable";
import "./catalogue-thematique.css";

export interface OptionsCatalogue {
  definition: DefinitionDiagramme | null;
  selection?: SelectionCatalogue;
  lectureSeule?: boolean;
  reserver?: () => (() => void) | undefined;
  utiliser: (preuve: PreuveCatalogue, exacte: DefinitionDiagramme) => Promise<void>;
}

const normaliser = (s: string) => s.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"");

// Nombre d'interface écrit à la française ; le traducteur le convertit en anglais.
const nombres = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 2 });
/** Surfaces en m² et densités : lues à l'unité près, sauf si elles s'afficheraient zéro ; la valeur exacte est dans les références. */
const arrondie = (v: number, unite: string | null) => unite !== null && /^m²$|\/(km²|ha)$/.test(unite) && Math.abs(v) >= 0.5 ? Math.round(v) : v;
/** Au plus deux décimales, sans jamais annoncer 100 % ni 0 % pour une part qui ne l'atteint pas. Un nom reste tel quel. */
function Valeur({ v, unite, decimales }: { v: number | string; unite: string | null; decimales?: number }) {
  if (typeof v === "string") return <span translate="no">{v}</span>;
  const plancher = decimales === undefined ? 0.01 : 10 ** -decimales;
  const affichee = unite === "%" && v > 0 && v < 100 ? Math.min(100 - plancher, Math.max(plancher, v)) : v;
  const lue = decimales === undefined ? arrondie(affichee, unite) : Math.round(affichee * 10 ** decimales) / 10 ** decimales;
  return <span>{nombres.format(lue) + (unite === "°" || unite === "″" ? unite : unite ? "\u00a0" + unite : "")}</span>;
}
/** Une part lue sur N cellules ne s'écrit pas plus finement qu'une cellule ne la fait varier : à l'unité sous 1 000
 * cellules, au dixième au-delà. Le nombre de cellules reste écrit ; la valeur exacte est dans les références techniques. */
export const decimalesPart = (cellules: number) => (cellules < 1000 ? 0 : 1);
/** Marque invisible (U+2060, gluon de mots) d'un libellé de classe de la légende publiée : le dictionnaire anglais a des
 * entrées réservées à ces libellés (« Bâti⁠ » → « Built-up », nom de la classe dans la source), sans changer la traduction
 * commune du même mot (« Bâti » → « Buildings », couche de bâtiments). Sans entrée, le libellé publié s'affiche tel quel. */
export const MARQUE_CLASSE = "\u2060";
/** « sur 24 cellules de 36″, environ 1,1 km » : un seul texte, que le dictionnaire traduit par motif. */
export function texteCellules(n: number, pasSecondes: number, metres: number | undefined): string {
  const debut = `sur ${nombres.format(n)} cellules de ${nombres.format(pasSecondes)}″`;
  if (metres === undefined) return debut;
  return metres >= 1000 ? `${debut}, environ ${nombres.format(Math.round(metres / 100) / 10)} km` : `${debut}, environ ${nombres.format(Math.round(metres * 10) / 10)} m`;
}
function Portee({ portee: p }: { portee: NonNullable<ResultatAnalyse["portee"]> }) {
  switch (p.genre) {
    case "zone": return "Contour exact de la zone";
    case "point": return "Point du relevé attesté";
    case "territoire": return <><span>Territoire entier</span><br/><span translate="no">{p.nom}</span></>;
    case "territoires": return <><span>Territoires entiers, sans total</span><br/><span translate="no">{p.territoires.map(t => t.nom).join(", ")}</span></>;
  }
}

const jourSuisse = (iso: string) => new Date(iso).toLocaleDateString(document.documentElement.lang === "en" ? "en-GB" : "fr-CH",
  { timeZone: "Europe/Zurich", day: "numeric", month: "long", year: "numeric" });

/** Une section par sorte de prix : un type par ligne, les types sans prix au m² réunis en une seule. */
function SectionPrix({ rubriques, plusieurs, ouverte }: { rubriques: readonly RubriqueAnalyse[]; plusieurs: boolean; ouverte: boolean }) {
  const lieux = [...new Set(rubriques.map(r => r.lieu))];
  const n = new Set(rubriques.filter(r => r.etat === "évalué").map(r => r.bien)).size;
  return <details className="gd-terrain-details" data-gd-prix={rubriques[0]!.id} open={ouverte}>
    <SommairePliable titre={NOMS_RUBRIQUES[rubriques[0]!.id]} resume={n === 1 ? "1 type publié" : nombres.format(n) + " types publiés"} />
    <dl>{lieux.map(lieu => {
      const siennes = rubriques.filter(r => r.lieu === lieu);
      const absents = siennes.filter(r => r.etat === "non évalué" && r.bien);
      const commune = siennes.find(r => !r.bien);
      return <Fragment key={lieu}>
        {plusieurs && !commune && <dt className="gd-analyse-groupe" translate="no">{lieu}</dt>}
        {commune && <><dt translate="no">{lieu}</dt><dd>{commune.motif}</dd></>}
        {siennes.map(r => r.bien && r.etat === "évalué" && <Fragment key={r.bien}>
          <dt>{libelleTypeBien(r.bien)}</dt>
          <dd className="gd-analyse-valeur"><Valeur v={r.valeur} unite={r.unite}/>
            {r.annonces !== undefined && <small>{nombres.format(r.annonces) + (r.annonces === 1 ? " annonce" : " annonces")}</small>}
            {r.approximatif && <small>Montant arrondi par l’éditeur</small>}
          </dd>
        </Fragment>)}
        {absents.length > 0 && <><dt>Non publiés</dt><dd className="gd-analyse-liste">{absents.map((r, i) => <Fragment key={r.bien}>{i > 0 && ", "}<span>{libelleTypeBien(r.bien!)}</span></Fragment>)}</dd></>}
      </Fragment>;
    })}</dl>
  </details>;
}

/**
 * E17 · Diagramme en barres d'une rubrique répétée par lieu (parts des classes, densité par commune) : une part en % se lit
 * sur 100, toute autre grandeur sur la plus grande valeur évaluée du groupe, dans la même unité. Décoratif : la valeur écrite
 * à côté fait foi ; rien sous deux valeurs.
 */
function Barre({ r, groupe }: { r: RubriqueAnalyse; groupe: readonly RubriqueAnalyse[] }) {
  const valeurs = groupe.filter(x => x.etat === "évalué" && typeof x.valeur === "number" && x.lieu && x.unite === r.unite).map(x => x.valeur as number);
  if (typeof r.valeur !== "number" || !r.lieu || valeurs.length < 2) return null;
  const echelle = r.unite === "%" ? 100 : Math.max(...valeurs);
  if (!(echelle > 0) || r.valeur < 0) return null;
  return <span className="gd-analyse-barre" aria-hidden="true" data-gd-analyse-barre><span style={{ inlineSize: `${Math.min(100, (r.valeur / echelle) * 100)}%` }} /></span>;
}

/** Résultat relu d'une analyse : il s'affiche, il ne compose pas de plan. */
function FicheAnalyse({ ligne, analyse }: { ligne: EntreeCatalogue; analyse: ResultatAnalyse }) {
  const manques = [...new Set(analyse.rubriques.flatMap(r => r.manques))];
  const sources = [...new Map(analyse.rubriques.flatMap(r => r.sources).map(s => [s.version, s])).values()];
  const plusieurs = analyse.portee?.genre === "territoires";
  const groupes = [...new Set(analyse.rubriques.map(r => r.id))].map(id => analyse.rubriques.filter(r => r.id === id));
  const prix = groupes.filter(g => g.some(r => r.bien)), mesures = groupes.filter(g => !prix.includes(g));
  // Une commune sans prix ni à la vente ni à la location se dit une fois, hors des deux sections.
  const sansPrix = (r: RubriqueAnalyse) => !r.bien && prix.every(g => g.some(x => x.lieu === r.lieu && !x.bien));
  // Un même motif ne s'écrit qu'une fois, avec tout ce qu'il ferme.
  const fermees = [...prix.flat().filter(sansPrix), ...mesures.flat().filter(r => r.etat === "non évalué")];
  const motifs = [...new Set(fermees.map(r => r.motif))];
  // Une rubrique répétée par lieu (territoire, ou classe d'occupation du sol) est nommée par son lieu, sous le nom du groupe.
  // Une classe d'occupation du sol est un libellé de la légende de la source : en anglais, elle prend le nom de la classe
  // dans la source, par une entrée du dictionnaire réservée à cette fiche (« Bâti » ailleurs reste une couche de
  // bâtiments) ; sans entrée, le libellé publié reste tel quel. Un nom de territoire reste tel quel.
  const sujet = (r: RubriqueAnalyse) => r.lieu ? r.id === "part-classe" ? <span>{r.lieu + MARQUE_CLASSE}</span> : <span translate="no">{r.lieu}</span>
    : <span>{NOMS_RUBRIQUES[r.id]}</span>;
  const nomme = (g: readonly RubriqueAnalyse[]) => plusieurs || g.some(r => r.lieu);
  const evaluee = (id: string) => mesures.flat().find(r => r.id === id && r.etat === "évalué" && typeof r.valeur === "number");
  // La part couverte se lit avec l'édition qui couvre (« couvre 93,75 % de la zone ») ; l'équivalent en mètres d'un pas
  // s'écrit à côté de lui (« environ 5,6 m »). Ni l'une ni l'autre n'a de ligne à part.
  // Des parts lues sur des cellules disent combien de cellules et de quelle taille, à côté des parts (dénominateur) ;
  // le pas et le compte n'ont alors plus de ligne à part.
  const cellules = evaluee("cellules-comptees"), pas = evaluee("pas-de-la-grille"), parts = mesures.flat().some(r => r.id === "part-classe" && r.etat === "évalué");
  const decimales = (r: RubriqueAnalyse) => (r.id === "part-classe" && cellules ? decimalesPart(cellules.valeur as number) : undefined);
  const exacte = (r: RubriqueAnalyse) => typeof r.valeur === "number" && (decimales(r) !== undefined
    ? Math.round(r.valeur * 10 ** decimales(r)!) / 10 ** decimales(r)! !== r.valeur : arrondie(r.valeur, r.unite) !== r.valeur);
  const surCellules = parts && cellules && pas ? texteCellules(cellules.valeur as number, pas.valeur as number, evaluee("pas-de-la-grille-metres")?.valeur as number | undefined) : null;
  const aCote = (r: RubriqueAnalyse) => (r.id === "part-couverte" && r.sources.length > 0) || (r.id.endsWith("-metres") && !!evaluee(r.id.slice(0, -7)))
    || (!!surCellules && ["cellules-comptees", "pas-de-la-grille", "pas-de-la-grille-metres"].includes(r.id));
  const equivalent = (r: RubriqueAnalyse) => evaluee(r.id + "-metres");
  const couverture = (version: string) => mesures.flat().find(r => r.id === "part-couverte" && r.etat === "évalué" && typeof r.valeur === "number" && r.sources.some(x => x.version === version));
  return <aside data-gd-analyse={analyse.analyse}>
    <strong>{ligne.domaine}</strong>
    <h3>{ligne.famille}</h3>
    {prix.map((g, i) => <SectionPrix key={g[0]!.id} rubriques={g.filter(r => !sansPrix(r))} plusieurs={plusieurs} ouverte={i === 0} />)}
    <dl>
      {mesures.map(g => g.some(r => r.etat === "évalué" && !aCote(r)) && <Fragment key={g[0]!.id}>
        {nomme(g) && <dt className="gd-analyse-groupe">{NOMS_RUBRIQUES[g[0]!.id]}{g[0]!.id === "part-classe" && surCellules && <small data-gd-analyse-cellules>{surCellules}</small>}</dt>}
        {g.map(r => r.etat === "évalué" && !aCote(r) && <Fragment key={r.lieu ?? r.id}>
          <dt>{sujet(r)}</dt><dd className="gd-analyse-valeur"><Valeur v={r.valeur} unite={r.unite} decimales={decimales(r)}/>
            {equivalent(r) && <small data-gd-analyse-equivalent><span>environ</span> <Valeur v={Math.round((equivalent(r)!.valeur as number) * 10) / 10} unite={equivalent(r)!.unite}/></small>}
            <Barre r={r} groupe={g} /></dd>
        </Fragment>)}
      </Fragment>)}
      {motifs.map(m => <Fragment key={m}>
        <dt>{[...new Map(fermees.filter(r => r.motif === m).map(r => [r.lieu ?? r.id, r])).values()].map((r, i) => <Fragment key={i}>{i > 0 && ", "}{sujet(r)}</Fragment>)}</dt>
        <dd><span>Non évalué</span><small>{m}</small></dd>
      </Fragment>)}
      <dt>Portée</dt><dd>{analyse.portee && <Portee portee={analyse.portee}/>}</dd>
      <dt>Méthode</dt><dd>{analyse.methode && NOMS_METHODES[analyse.methode.id]}</dd>
      <dt className="gd-analyse-source-titre">Version source</dt><dd className="gd-analyse-source">{sources.map(s => <div key={s.version}><span translate="no">{[s.nom, s.edition].filter(Boolean).join(", ")}</span><br/>
        {couverture(s.version) && <><span data-gd-analyse-couvre><span>couvre</span> <Valeur v={couverture(s.version)!.valeur as number} unite="%"/> <span>de la zone</span></span><br/></>}
        {s.periode && <><span>Période</span> <span translate="no">{s.periode}</span><br/></>}<span>Mise en ligne dans Fadi le</span> <span translate="no">{jourSuisse(s.publieeLe)}</span></div>)}</dd>
      <dt>Droits</dt><dd>Usages vérifiés</dd>
    </dl>
    {manques.map(m => <p key={m}>{m}</p>)}
    {sources.map(s => <p translate="no" key={s.version}>{s.attribution} ({s.licence})</p>)}
    <details className="gd-terrain-details" data-gd-references-techniques>
      <SommairePliable titre="Références techniques" resume="Méthode, version et empreinte" />
      {analyse.methode && <p translate="no">{[analyse.methode.id, analyse.methode.version].join(" ")}</p>}
      {mesures.flat().map(r => exacte(r) && <p key={r.id + r.lieu}>
        {sujet(r)}<br/>
        <span>Valeur exacte</span> <span translate="no">{String(r.valeur)} {r.unite}</span></p>)}
      {sources.map(s => <p translate="no" key={s.version}>{s.version}<br/>{s.empreinte}</p>)}
    </details>
  </aside>;
}

function Fiche({ ligne, choisir, occupe }: { ligne: EntreeCatalogue; choisir: () => void; occupe: boolean }) {
  if (ligne.disponible && ligne.analyse) return <FicheAnalyse ligne={ligne} analyse={ligne.analyse} />;
  const p = ligne.disponible ? ligne.preuve : null;
  return <aside>
    <strong>{ligne.domaine}</strong>
    <h3>{ligne.famille}</h3>
    {!ligne.disponible && <>
      <p>{ligne.motif}</p>
      {ligne.manques?.map(m => <p key={m}><span>Il manque :</span> <span>{m}</span></p>)}
    </>}
    {p && <dl>
      <dt>Version source</dt><dd translate="no">{p.sources.map(s => s.versionId).join(", ")}</dd>
      <dt>Méthode</dt><dd translate="no">{[p.methode.id,p.methode.version].join(" ")}</dd>
      <dt>Résultat immuable</dt><dd translate="no">{[p.resultat.id,p.resultat.version].join(" / ")}</dd>
      <dt>Unité</dt><dd translate="no">{p.unite}</dd>
      <dt>Droits</dt><dd>Usages vérifiés</dd>
    </dl>}
    {p?.sources.map(s => <p translate="no" key={s.coucheId}>{s.attribution} ({s.licence})</p>)}
    <button type="button" disabled={!p || occupe} onClick={choisir}>
      <IconeTabler nom="stack-2" /><span>Utiliser ce gabarit</span>
    </button>
  </aside>;
}

export function CatalogueThematique({ definition, selection, lectureSeule, reserver, utiliser }: OptionsCatalogue) {
  const [lecture, recevoir] = useState<CatalogueThematiqueLu>();
  const [erreur, signaler] = useState(false);
  const [occupe, attendre] = useState(false);
  const [recherche, chercher] = useState("");
  const [domaine, filtrer] = useState("");
  const [nom, choisir] = useState("");
  const generation = useRef(0);
  const libelles = useRef(new Map<string,HTMLSpanElement>());
  useEffect(() => {
    const courant = ++generation.current;
    recevoir(undefined);
    signaler(false);
    attendre(false);
    void lireCatalogueThematique(definition, selection).then(c => {
      if (generation.current === courant) recevoir(c);
    }).catch(() => { if (generation.current === courant) signaler(true); });
    return () => { generation.current++; };
  }, [definition, selection]);
  if (!lecture) return erreur ? <p role="alert">Référence du catalogue indisponible.</p> : <p role="status">Chargement du catalogue…</p>;

  const domaines = [...new Set(lecture.familles.map(f => f.domaine))];
  const lignes = lecture.familles.filter(f => (!domaine || f.domaine === domaine) &&
    normaliser(libelles.current.get(f.famille)?.textContent || f.famille).includes(normaliser(recherche)));
  const active = lignes.find(f => f.famille === nom) ?? lignes[0];
  const utiliserChoix = async () => {
    if (!active?.disponible || !active.preuve || occupe || lectureSeule) return;
    const liberer = reserver?.();
    if (reserver && !liberer) return;
    const courant = generation.current;
    attendre(true);
    signaler(false);
    try {
      const prochain = await lireCatalogueThematique(definition, selection);
      if (generation.current !== courant) return;
      recevoir(prochain);
      const controle = prochain.familles.find(f => f.famille === active.famille);
      if (!prochain.definition || !lecture.definition || canonique(prochain.definition) !== canonique(lecture.definition) ||
          !controle?.disponible || !controle.preuve || prochain.empreinte !== lecture.empreinte ||
          canonique(controle.preuve) !== canonique(active.preuve)) {
        signaler(true);
        return;
      }
      await utiliser(controle.preuve, prochain.definition);
    } catch {
      if (generation.current === courant) { recevoir(undefined); signaler(true); }
    } finally {
      liberer?.();
      if (generation.current === courant) attendre(false);
    }
  };
  return <section className="gd-thematique" aria-label="Catalogue thématique">
    <h2>Catalogue thématique</h2>
    <p>Sélectionnez une famille pour consulter les conditions d’activation.</p>
    <div className="gd-thematique-filtres">
      <input disabled={occupe} type="search" aria-label="Rechercher une famille" placeholder="Rechercher une famille"
        value={recherche} onChange={e => chercher(e.target.value)} />
      <select disabled={occupe} aria-label="Domaine" value={domaine} onChange={e => filtrer(e.target.value)}>
        <option value="">Tous les domaines</option>
        {domaines.map(d => <option key={d} value={d}>{d}</option>)}
      </select>
    </div>
    <p role="status"><span>Familles affichées</span> {lignes.length} / {lecture.familles.length} <span>Disponibles</span> {lignes.filter(f => f.disponible).length}</p>
    {erreur && <p role="alert">La preuve a changé. Vérifiez la sélection.</p>}
    {!active && <p>Aucun résultat. Modifiez les filtres.</p>}
    <div className="gd-thematique-grille">
      <div>
        {domaines.map(d => <div key={d} hidden={!lignes.some(f => f.domaine === d)}>
          <h4>{d}</h4>
          {lecture.familles.filter(f => f.domaine === d).map(f => <div key={f.famille} hidden={!lignes.includes(f)}>
            <button type="button" disabled={occupe} aria-pressed={f === active} onClick={() => choisir(f.famille)}>
              <span ref={el => { if (el) libelles.current.set(f.famille,el); else libelles.current.delete(f.famille); }}>{f.famille}</span>
              <small>{f.disponible ? "Disponible" : "Indisponible"}</small>
            </button>
            {f === active && <Fiche ligne={f} choisir={utiliserChoix} occupe={occupe || !!lectureSeule} />}
          </div>)}
        </div>)}
      </div>
      {active && <Fiche ligne={active} choisir={utiliserChoix} occupe={occupe || !!lectureSeule} />}
    </div>
  </section>;
}
