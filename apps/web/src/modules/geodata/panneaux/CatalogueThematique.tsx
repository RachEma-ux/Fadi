import { Fragment, useEffect, useRef, useState, type RefObject } from "react";
import { canonique, estFamilleSynthese, MOTIF_DEMANDE_RESEAU, NOMS_RUBRIQUES, type CatalogueThematiqueLu, type DefinitionDiagramme, type EntreeCatalogue, type SelectionCatalogue, type PreuveCatalogue, type ResultatAnalyse, type RubriqueAnalyse } from "@parcours/geodata-model";
import { traduireAffichage } from "../../../lib/i18n";
import { lireCatalogueThematique } from "../client";
import { IconeTabler } from "./IconeTabler";
import { FicheContexte } from "./FicheContexte";
import { FicheReseau } from "./FicheReseau";
import { FicheSoleil } from "./FicheSoleil";
import { PreuveAnalyse, ReferencesAnalyse, sourcesAnalyse } from "./PreuveAnalyse";
import { libelleTypeBien } from "./prix-ops";
import { PlanPleinVide } from "./PlanPleinVide";
import { SommairePliable } from "./SommairePliable";
import { Multicritere, type BrouillonSynthese } from "./diagramme/Multicritere";
import { arrondie, decimalesPart, MARQUE_CLASSE, texteCellules, Valeur, valeurExacte } from "./diagramme/Valeur";
import "./catalogue-thematique.css";

export interface OptionsCatalogue {
  definition: DefinitionDiagramme | null;
  selection?: SelectionCatalogue;
  lectureSeule?: boolean;
  reserver?: () => (() => void) | undefined;
  utiliser: (preuve: PreuveCatalogue, exacte: DefinitionDiagramme) => Promise<void>;
  /** Saisie en cours de la synthèse, gardée par l'hôte quand l'écran change. */
  brouillonSynthese?: RefObject<BrouillonSynthese | undefined>;
}

const normaliser = (s: string) => s.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"");

// Nombre d'interface écrit à la française ; le traducteur le convertit en anglais.
const nombres = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 2 });
function Portee({ portee: p }: { portee: NonNullable<ResultatAnalyse["portee"]> }) {
  switch (p.genre) {
    case "zone": return "Contour exact de la zone";
    case "point": return "Point du relevé attesté";
    case "territoire": return <><span>Territoire entier</span><br/><span translate="no">{p.nom}</span></>;
    case "territoires": return <><span>Territoires entiers, sans total</span><br/><span translate="no">{p.territoires.map(t => t.nom).join(", ")}</span></>;
  }
}

/** Sous le nom de la commune, la ligne sans prix redit de quelle sorte de prix elle parle. */
const COMMUNE_SANS_PRIX = "Aucun prix publié et autorisé pour cette commune.";
const SANS_PRIX: Partial<Record<string, string>> = {
  "prix-m2-vente": "Aucun prix de vente publié et autorisé pour cette commune.",
  "prix-m2-location": "Aucun prix de location publié et autorisé pour cette commune.",
};
/** Une section par sorte de prix : un type par ligne, les types sans prix au m² réunis en une seule. */
export function SectionPrix({ rubriques, plusieurs, ouverte }: { rubriques: readonly RubriqueAnalyse[]; plusieurs: boolean; ouverte: boolean }) {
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
        {commune && <><dt translate="no">{lieu}</dt><dd data-gd-sans-prix>{(commune.motif === COMMUNE_SANS_PRIX && SANS_PRIX[commune.id]) || commune.motif}</dd></>}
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
function FicheAnalyse({ ligne, analyse, ouvrir }: { ligne: EntreeCatalogue; analyse: ResultatAnalyse; ouvrir?: (() => void) | undefined }) {
  const manques = [...new Set(analyse.rubriques.flatMap(r => r.manques))];
  const sources = sourcesAnalyse(analyse);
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
    {analyse.dessin && <PlanPleinVide dessin={analyse.dessin} />}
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
      <PreuveAnalyse analyse={analyse} sources={sources} auteur={!!ouvrir} couverture={v => couverture(v) &&
        <><span data-gd-analyse-couvre><span>couvre</span> <Valeur v={couverture(v)!.valeur as number} unite="%"/> <span>de la zone</span></span><br/></>} />
      <dt>Droits</dt><dd>Usages vérifiés</dd>
    </dl>
    {manques.map(m => <p key={m}>{m}</p>)}
    {ouvrir && <OuvrirSynthese ouvrir={ouvrir} />}
    <ReferencesAnalyse analyse={analyse} sources={sources} auteur={!!ouvrir}>
      {mesures.flat().map(r => exacte(r) && <p key={r.id + r.lieu}>
        {sujet(r)}<br/>
        <span>Valeur exacte</span> <span translate="no">{typeof r.valeur === "number" ? valeurExacte(r.valeur) : String(r.valeur)} {r.unite}</span></p>)}
    </ReferencesAnalyse>
  </aside>;
}

const CONTEXTE: ReadonlySet<string> = new Set<ResultatAnalyse["analyse"]>(["voirie", "hiérarchie routière", "usages des bâtiments", "équipements", "hydrographie", "activités", "contraintes"]);

const OuvrirSynthese = ({ ouvrir }: { ouvrir: () => void }) =>
  <button type="button" data-gd-ouvrir-synthese onClick={ouvrir}><IconeTabler nom="adjustments-horizontal" /><span>Ouvrir la synthèse de la zone</span></button>;

function Fiche({ ligne, choisir, occupe, ouvrir, selection }: { ligne: EntreeCatalogue; choisir: () => void; occupe: boolean; ouvrir?: (() => void) | undefined; selection: SelectionCatalogue | undefined }) {
  if (!ligne.disponible && ligne.motif === MOTIF_DEMANDE_RESEAU && selection && (ligne.famille === "isochrones" || ligne.famille === "accessibilité"))
    return <FicheReseau key={ligne.famille} ligne={ligne} analyse={ligne.famille} selection={selection} />;
  if (ligne.disponible && ligne.analyse?.analyse === "ensoleillement") return <FicheSoleil ligne={ligne} analyse={ligne.analyse} />;
  if (ligne.disponible && ligne.analyse && CONTEXTE.has(ligne.analyse.analyse)) return <FicheContexte ligne={ligne} analyse={ligne.analyse} />;
  if (ligne.disponible && ligne.analyse) return <FicheAnalyse ligne={ligne} analyse={ligne.analyse} ouvrir={ouvrir} />;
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
    {ouvrir && <OuvrirSynthese ouvrir={ouvrir} />}
    <button type="button" disabled={!p || occupe} onClick={choisir}>
      <IconeTabler nom="stack-2" /><span>Utiliser ce gabarit</span>
    </button>
  </aside>;
}

export function CatalogueThematique({ definition, selection, lectureSeule, reserver, utiliser, brouillonSynthese }: OptionsCatalogue) {
  const [synthese, ouvrirSynthese] = useState(false);
  const [tour, relire] = useState(0);
  const revenir = useRef(false);
  const racine = useRef<HTMLElement>(null);
  const [lecture, recevoir] = useState<CatalogueThematiqueLu>();
  const [erreur, signaler] = useState(false);
  const [occupe, attendre] = useState(false);
  const [recherche, chercher] = useState("");
  const [domaine, filtrer] = useState("");
  const [nom, choisir] = useState("");
  const generation = useRef(0);
  useEffect(() => {
    const courant = ++generation.current;
    recevoir(undefined);
    signaler(false);
    attendre(false);
    const arret = new AbortController();
    void lireCatalogueThematique(definition, selection, arret.signal).then(c => {
      if (generation.current === courant) recevoir(c);
    }).catch(() => { if (generation.current === courant) signaler(true); });
    return () => { generation.current++; arret.abort(); };
  }, [definition, selection, tour]);
  // Au retour, la famille reste choisie et le focus revient à son bouton ; celui de la fiche masquée l'ignore.
  useEffect(() => {
    if (!lecture || !revenir.current) return;
    revenir.current = false;
    racine.current?.querySelectorAll<HTMLButtonElement>("[data-gd-ouvrir-synthese]").forEach(b => b.focus());
  }, [lecture]);
  if (synthese && selection) return <Multicritere key={selection.zoneId + "@" + selection.revision} zoneId={selection.zoneId} revision={selection.revision}
    brouillon={brouillonSynthese} fermer={() => { revenir.current = true; ouvrirSynthese(false); chercher(""); recevoir(undefined); relire(n => n + 1); }} />;
  if (!lecture) return erreur ? <p role="alert">Référence du catalogue indisponible.</p> : <p role="status">Chargement du catalogue…</p>;

  const domaines = [...new Set(lecture.familles.map(f => f.domaine))];
  const lignes = lecture.familles.filter(f => (!domaine || f.domaine === domaine) &&
    normaliser(traduireAffichage(f.famille)).includes(normaliser(recherche)));
  const active = lignes.find(f => f.famille === nom) ?? lignes[0];
  const ouvrir = active && selection && estFamilleSynthese(active.famille) ? () => { choisir(active.famille); ouvrirSynthese(true); } : undefined;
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
  return <section ref={racine} className="gd-thematique" aria-label="Catalogue thématique">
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
              <span>{f.famille}</span>
              <small>{f.disponible ? "Disponible" : "Indisponible"}</small>
            </button>
            {f === active && <Fiche selection={selection} ligne={f} choisir={utiliserChoix} occupe={occupe || !!lectureSeule} ouvrir={ouvrir} />}
          </div>)}
        </div>)}
      </div>
      {active && <Fiche selection={selection} ligne={active} choisir={utiliserChoix} occupe={occupe || !!lectureSeule} ouvrir={ouvrir} />}
    </div>
  </section>;
}
