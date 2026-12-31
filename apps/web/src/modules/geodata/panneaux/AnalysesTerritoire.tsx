/**
 * X-228 (GWS-123, PLA-103, PLA-114 à 117, PLA-121) : écran commun des analyses du territoire, dans la fiche de l'objet.
 * Six sections pliées, chacune avec sa ligne de résumé ; chaque rubrique donne sa valeur et sa source, ou « non évalué »
 * avec le motif et ce qui manque. Tout est lu par l'API dans la forme commune geodata.analyse/1 ; rien n'est calculé ni
 * fourni ici. Plusieurs éditions d'une source sont proposées au choix, avec leur période, jamais départagées.
 */
import { useEffect, useId, useRef, useState } from "react";
import type { ResultatAnalyse, RubriqueAnalyse } from "@parcours/geodata-model";
import { apiAnalyses, ErreurGeoData, type EditionAnalyseRecue, type FicheRecue } from "../client";
import { ANALYSES_FICHE, datePublication, libelleRubrique, nomMethode, resumeAnalyse, TITRES_ANALYSES, valeurAffichee, type AnalyseFiche } from "../analyses-ops";
import { IconeTabler } from "./IconeTabler";

type Lecture = { etat: "attente" } | { etat: "chargement" } | { etat: "erreur"; message: string } | { etat: "lu"; resultat: ResultatAnalyse };

/** G08 et l'environnement répondent 404 sans distinguer un objet absent d'un objet interdit au calcul : l'écran le dit
 * « non évalué », sans rien deviner de plus. Les autres analyses n'ont pas de 404 attendu : l'erreur reste lisible. */
const MOTIF_INTROUVABLE = "Unité non lisible pour ce calcul : version non qualifiée, calcul non autorisé ou contour inutilisable.";
const RUBRIQUE_INTROUVABLE: Partial<Record<AnalyseFiche, string>> = { statistiques: "surface-m2", environnement: "occupation-sol" };
function lectureEchouee(e: unknown, analyse: AnalyseFiche, id = RUBRIQUE_INTROUVABLE[analyse]): Lecture {
  if (e instanceof ErreurGeoData && e.statut === 404 && id && (analyse === "statistiques" || analyse === "environnement")) {
    return { etat: "lu", resultat: { forme: "geodata.analyse/1", analyse, mention: analyse === "environnement" ? "non réglementaire" : null,
      methode: null, portee: null, rubriques: [{ id, etat: "non évalué", valeur: null, unite: null, motif: MOTIF_INTROUVABLE, manques: [], sources: [] }] } };
  }
  return { etat: "erreur", message: e instanceof Error ? e.message : "Lecture impossible." };
}
const AVEC_EDITIONS = new Set<AnalyseFiche>(["climat", "environnement", "barometre"]);

function Chevron() {
  return <span className="gd-analyse-chevron" aria-hidden="true"><IconeTabler nom="chevron-right" /></span>;
}

function Source({ s }: { s: RubriqueAnalyse["sources"][number] }) {
  const publiee = datePublication(s.publieeLe);
  return (
    <div className="gd-analyse-source" data-gd-analyse-source={s.version}>
      <dl className="gd-fiche-version">
        <dt>Source</dt><dd translate="no">{s.nom || s.version}</dd>
        {s.edition && <><dt>Édition</dt><dd translate="no">{s.edition}</dd></>}
        <dt>Publiée le</dt><dd>{publiee ?? "non renseignée"}</dd>
        {s.periode && <><dt>Période</dt><dd translate="no">{s.periode}</dd></>}
        <dt>Licence</dt><dd translate="no">{s.licence || "non renseignée"}</dd>
        <dt>Attribution</dt><dd translate="no">{s.attribution || "non renseignée"}</dd>
      </dl>
      <details className="gd-analyse-manques">
        <summary><Chevron />Identifiants</summary>
        <dl className="gd-fiche-version">
          <dt>Version</dt><dd translate="no">{s.version}</dd>
          <dt>Empreinte</dt><dd translate="no">{s.empreinte}</dd>
        </dl>
      </details>
    </div>
  );
}

function Rubrique({ x, mention }: { x: RubriqueAnalyse; mention: boolean }) {
  const { libelle, cle } = libelleRubrique(x.id);
  const valeur = valeurAffichee(x);
  return (
    <div className="gd-analyse-rubrique" data-etat={x.etat} data-gd-analyse-rubrique={x.id}>
      <div className="gd-analyse-tete">
        <strong>{libelle}{cle && <> <span translate="no">{cle}</span></>}</strong>
        <span className="gd-analyse-etat">
          {valeur ? <span className="gd-analyse-valeur" data-gd-analyse-valeur>{valeur.principale}</span>
            : <span className="gd-badge gd-badge-neutre">non évalué</span>}
          {mention && <span className="gd-badge gd-badge-neutre" data-gd-analyse-mention>non réglementaire</span>}
        </span>
      </div>
      {valeur?.exacte && <p className="gd-discret">{`Valeur exacte : ${valeur.exacte}`}</p>}
      {x.motif && <p className="gd-discret">{x.motif}</p>}
      {x.manques.length > 0 && (
        <details className="gd-analyse-manques" data-gd-analyse-manques={x.manques.length}>
          <summary><Chevron />{`Ce qui manque (${x.manques.length})`}</summary>
          <ul>{x.manques.map((m) => <li key={m}>{m}</li>)}</ul>
        </details>
      )}
      {x.sources.map((s) => <Source key={`${s.version}|${s.empreinte}`} s={s} />)}
    </div>
  );
}

function ChoixEdition({ editions, valeur, onChoisir }: { editions: EditionAnalyseRecue[]; valeur: string; onChoisir(v: string): void }) {
  const id = useId();
  if (editions.length < 2) return null;
  return (
    <div className="gd-analyse-calcul">
      <label htmlFor={id}>Édition</label>
      <select id={id} value={valeur} onChange={(e) => onChoisir(e.target.value)} data-gd-analyse-edition>
        <option value="">{`Choisir parmi ${editions.length} éditions`}</option>
        {editions.map((e) => <option key={e.version} value={e.version} translate="no">{e.periode ? `${e.libelle} · ${e.periode}` : e.libelle}</option>)}
      </select>
    </div>
  );
}

/** Lecture abandonnée dès que sa clé change (une réponse tardive n'est jamais montrée) ; `active` faux : rien n'est lu. */
function useLecture(cle: string, analyse: AnalyseFiche, active: boolean, lire: (signal: AbortSignal) => Promise<ResultatAnalyse>): Lecture {
  const [lecture, setLecture] = useState<Lecture>(active ? { etat: "chargement" } : { etat: "attente" });
  useEffect(() => {
    if (!active) { setLecture({ etat: "attente" }); return; }
    const ctrl = new AbortController();
    setLecture({ etat: "chargement" });
    lire(ctrl.signal).then((resultat) => { if (!ctrl.signal.aborted) setLecture({ etat: "lu", resultat }); })
      .catch((e: unknown) => { if (!ctrl.signal.aborted) setLecture(lectureEchouee(e, analyse)); });
    return () => ctrl.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cle, active]);
  return lecture;
}

type Editions = { etat: "chargement" } | { etat: "erreur" } | { etat: "lu"; editions: EditionAnalyseRecue[] };

/** L'environnement se lit au point intérieur de l'objet : seulement à l'ouverture de sa section, jamais à l'ouverture
 * de la fiche. */
const LU_A_L_OUVERTURE = new Set<AnalyseFiche>(["environnement"]);

function Section({ analyse, fiche }: { analyse: AnalyseFiche; fiche: FicheRecue }) {
  const [ouverte, setOuverte] = useState(false);
  const [editions, setEditions] = useState<Editions>({ etat: "chargement" });
  const [essaiEditions, setEssaiEditions] = useState(0);
  const [edition, setEdition] = useState("");
  const [indicateur, setIndicateur] = useState("");
  const [densite, setDensite] = useState<{ indicateur: string; lecture: Lecture } | null>(null);
  const calcul = useRef<AbortController | null>(null);
  const idIndicateur = useId();
  const zone = { versionId: fiche.couche.version.id, coucheId: fiche.couche.id, code: fiche.code };
  const active = !LU_A_L_OUVERTURE.has(analyse) || ouverte;
  useEffect(() => {
    if (!AVEC_EDITIONS.has(analyse) || !active) return;
    const ctrl = new AbortController();
    setEditions({ etat: "chargement" });
    apiAnalyses.editions(analyse as "climat", ctrl.signal).then((r) => setEditions({ etat: "lu", editions: r.editions }))
      .catch(() => { if (!ctrl.signal.aborted) setEditions({ etat: "erreur" }); });
    return () => ctrl.abort();
  }, [analyse, active, essaiEditions]);
  const lecture = useLecture(`${analyse}|${zone.versionId}|${zone.coucheId}|${zone.code}|${edition}`, analyse, active, (signal) => {
    if (analyse === "statistiques") return apiAnalyses.statistique({ operation: "surface-m2", zone }, signal);
    if (analyse === "environnement") return apiAnalyses.environnement({ zone, ...(edition ? { version: edition } : {}) }, signal);
    return apiAnalyses.lire(analyse, edition ? { version: edition } : {}, signal);
  });
  // Changer d'indicateur ou d'objet abandonne le calcul en cours : sa réponse ne s'affiche jamais sous un autre indicateur.
  useEffect(() => { calcul.current?.abort(); calcul.current = null; setDensite(null); }, [fiche.code, fiche.couche.id, indicateur]);
  useEffect(() => () => calcul.current?.abort(), []);
  const calculerDensite = () => {
    if (!indicateur) return;
    calcul.current?.abort();
    const ctrl = new AbortController();
    calcul.current = ctrl;
    const demande = indicateur;
    setDensite({ indicateur: demande, lecture: { etat: "chargement" } });
    apiAnalyses.statistique({ operation: "densite-km2", zone: { ...zone, indicateurId: demande } }, ctrl.signal)
      .then((resultat) => { if (!ctrl.signal.aborted) setDensite({ indicateur: demande, lecture: { etat: "lu", resultat } }); })
      .catch((e: unknown) => { if (!ctrl.signal.aborted) setDensite({ indicateur: demande, lecture: lectureEchouee(e, "statistiques", "densite-km2") }); });
  };
  const titreDensite = densite ? fiche.indicateurs.find((i) => i.id === densite.indicateur)?.titre ?? densite.indicateur : null;
  const r = lecture.etat === "lu" ? lecture.resultat : null;
  const mention = r?.mention === "non réglementaire";
  return (
    <details className="gd-theme gd-analyse" data-gd-analyse={analyse} onToggle={(e) => { if (e.currentTarget.open) setOuverte(true); }}>
      <summary>
        <Chevron />
        <span>{TITRES_ANALYSES[analyse]}</span>
        {mention && <span className="gd-badge gd-badge-neutre">non réglementaire</span>}
        <span className="gd-analyse-resume" data-gd-analyse-resume>
          {lecture.etat === "attente" ? "Lu à l'ouverture, au centre de l'objet" : lecture.etat === "chargement" ? "Lecture…"
            : lecture.etat === "erreur" ? "Lecture impossible" : resumeAnalyse(lecture.resultat)}
        </span>
      </summary>
      {editions.etat === "lu" && <ChoixEdition editions={editions.editions} valeur={edition} onChoisir={setEdition} />}
      {editions.etat === "erreur" && AVEC_EDITIONS.has(analyse) && (
        <div className="gd-alerte" role="alert" data-gd-analyse-editions-erreur>
          <span>Liste des éditions illisible : le choix d'une édition n'est pas proposé.</span>
          <button type="button" onClick={() => setEssaiEditions((n) => n + 1)} data-gd-analyse-editions-reessayer>Réessayer</button>
        </div>
      )}
      {lecture.etat === "erreur" && <p className="gd-alerte" role="alert">{lecture.message}</p>}
      {mention && <p className="gd-discret" data-gd-analyse-note-mention>Résultats non réglementaires, lus au centre de l'objet.</p>}
      {r && nomMethode(r) && <p className="gd-discret" data-gd-analyse-methode>{`Méthode : ${nomMethode(r)}`}</p>}
      {r?.rubriques.map((x) => <Rubrique key={x.id} x={x} mention={mention} />)}
      {analyse === "statistiques" && r?.portee?.genre === "territoire" && <p className="gd-discret">Portée : l'unité publiée entière, jamais une part de surface.</p>}
      {analyse === "statistiques" && fiche.indicateurs.length > 0 && (
        <div className="gd-analyse-calcul">
          <label htmlFor={idIndicateur}>Densité d'un indicateur</label>
          <select id={idIndicateur} value={indicateur} onChange={(e) => setIndicateur(e.target.value)} data-gd-analyse-indicateur>
            <option value="">Indicateur…</option>
            {fiche.indicateurs.map((i) => <option key={i.id} value={i.id} translate="no">{i.titre}</option>)}
          </select>
          <button type="button" onClick={calculerDensite} disabled={!indicateur || densite?.lecture.etat === "chargement"} data-gd-analyse-calculer>Calculer</button>
        </div>
      )}
      {densite && densite.lecture.etat !== "attente" && (
        <div data-gd-analyse-densite={densite.indicateur}>
          <dl className="gd-fiche-version"><dt>Indicateur</dt><dd translate="no" data-gd-analyse-densite-titre>{titreDensite}</dd></dl>
          {densite.lecture.etat === "chargement" && <p className="gd-discret">Lecture…</p>}
          {densite.lecture.etat === "erreur" && <p className="gd-alerte" role="alert">{densite.lecture.message}</p>}
          {densite.lecture.etat === "lu" && densite.lecture.resultat.rubriques.map((x) => <Rubrique key={`d-${x.id}`} x={x} mention={false} />)}
        </div>
      )}
    </details>
  );
}

export function SectionAnalysesFiche({ fiche }: { fiche: FicheRecue }) {
  const titre = useId();
  return (
    <section className="gd-analyses-fiche gd-ecran-seulement" aria-labelledby={titre} data-gd-analyses={fiche.code}>
      <h4 id={titre}>Analyses du territoire</h4>
      <p className="gd-discret">Calculs lus sur les données qualifiées en base. Sans donnée qualifiée, la rubrique est « non évalué » et dit ce qui manque.</p>
      {ANALYSES_FICHE.map((a) => <Section key={`${a}|${fiche.couche.id}|${fiche.code}`} analyse={a} fiche={fiche} />)}
    </section>
  );
}
