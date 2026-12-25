import { useEffect, useRef, useState, type FormEvent } from "react";
import { arrondiLecture, capacitesRendu, degradeCss, instantChampValide, NIVEAUX_SCIENTIFIQUES, PALETTES_RASTER, qualifierLecture, type ContexteChamp, type LegendeChamp, type PaletteRaster } from "@parcours/geodata-model";
import { ApiError, apiRequest } from "../../../lib/api";
import { LOCALE, NOMBRES } from "../../../lib/i18n";
import { MESSAGES_CHAMP as M } from "./messages-champ";
import { SectionPliee } from "./SectionPliee";
import "./champ-environnement.css";

const CHAMPS = "/geodata/api/champs";
type Reference = Pick<ContexteChamp, "id" | "revision">;
/** Ce que la version publiée citée dit d'elle-même (GeoData, `origines`) : lu, jamais recopié ici. */
type Origine = { grandeur: string; periode: string | null; attribution: string; version: string; palette: PaletteRaster };
type ChampLu = ContexteChamp & { origine: Origine | null };
/** `grandeur` et `periode` se traduisent ; le titre propre de la source, non. */
type Choix = Reference & { grandeur: string | null; periode: string | null };
type Demande = { x: number; y: number; instant: string };
type MotifLecture = typeof M.absente | typeof M.nonQualifiee | typeof M.retiree | typeof M.erreur;
type Issue<T> = { etat: "lu"; valeur: T } | { etat: "refus"; motif: MotifLecture };
type Echantillon = number | { vitesse: number; u: number; v: number } | null;

// Tracés outline Tabler Icons 3.49.0 (MIT), issus du registre de pictogrammes.
const tracesCommandes = {
  crosshair: [
    "M4 8v-2a2 2 0 0 1 2 -2h2",
    "M4 16v2a2 2 0 0 0 2 2h2",
    "M16 4h2a2 2 0 0 1 2 2v2",
    "M16 20h2a2 2 0 0 0 2 -2v-2",
    "M9 12l6 0",
    "M12 9l0 6",
  ],
  "clock-play": [
    "M12 7v5l2 2",
    "M17 22l5 -3l-5 -3l0 6",
    "M13.017 20.943a9 9 0 1 1 7.831 -7.292",
  ],
} as const;

function IconeCommande({ nom }: { nom: keyof typeof tracesCommandes }) {
  return (
    <svg data-tabler={nom} aria-hidden="true" focusable="false" width="18" height="18"
      viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
      strokeLinecap="round" strokeLinejoin="round" style={{ verticalAlign: "text-bottom" }}>
      {tracesCommandes[nom].map(d => <path key={d} d={d} />)}
    </svg>
  );
}

const objet = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;
const texte = (v: unknown): v is string => typeof v === "string";
const renseigne = (v: unknown): v is string => texte(v) && v.trim().length > 0;
const fini = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const nombre = (v: string) => v.trim().length > 0 ? Number(v) : NaN;
const chemin = (reference: Reference) => CHAMPS + "/" + encodeURIComponent(reference.id);
/** Valeur affichée sous translate="no" : la traduction n'y passe pas. */
const formater = (v: number) => v.toLocaleString(LOCALE, { maximumSignificantDigits: 21 });
/** Valeur prise dans un résumé, que la traduction relit. */
const formaterTexte = (v: number) => v.toLocaleString(NOMBRES, { maximumSignificantDigits: 21 });

function erreurLecture(e: unknown, apresContexte = false): MotifLecture {
  if (!(e instanceof ApiError)) return M.erreur;
  if (e.status === 404 || e.status === 410) return M.absente;
  if (e.status === 409 && e.code === "champ_non_qualifie") return M.nonQualifiee;
  if (apresContexte && e.status === 403) return M.retiree;
  return M.erreur;
}

const NATURES = ["observed", "official", "estimated", "modelled", "scenario", "derived"] as const;
const nature = (v: unknown): v is ContexteChamp["nature"] => NATURES.some(n => n === v);
const legende = (v: unknown): v is LegendeChamp | null => v === null || (objet(v) && renseigne(v.unite) && fini(v.min) && fini(v.max)
  && v.max >= v.min && typeof v.sousMin === "boolean" && typeof v.surMax === "boolean" && fini(v.pas));

/** Première version citée ; sans grandeur ni crédit lisibles, rien n'est affiché à sa place. */
function lireOrigine(v: unknown): Origine | null {
  const o: unknown = Array.isArray(v) ? v[0] : null;
  if (!objet(o) || !renseigne(o.grandeur) || !renseigne(o.attribution) || !renseigne(o.version)) return null;
  return { grandeur: o.grandeur, attribution: o.attribution, version: o.version, periode: renseigne(o.periode) ? o.periode : null,
    palette: texte(o.palette) && o.palette in PALETTES_RASTER ? o.palette as PaletteRaster : "viridis" };
}

function lireCatalogue(v: unknown): Issue<Choix[]> {
  if (!objet(v) || !Array.isArray(v.champs)) return { etat: "refus", motif: M.erreur };
  const references: Choix[] = [];
  for (const champ of v.champs as unknown[]) {
    if (!objet(champ) || !renseigne(champ.id) || !renseigne(champ.revision)) return { etat: "refus", motif: M.erreur };
    const origine = lireOrigine(champ.origines);
    references.push({ id: champ.id, revision: champ.revision, grandeur: renseigne(champ.grandeur) ? champ.grandeur : origine?.grandeur ?? null, periode: origine?.periode ?? null });
  }
  return new Set(references.map(c => c.id)).size === references.length
    ? { etat: "lu", valeur: references }
    : { etat: "refus", motif: M.erreur };
}

function niveau(v: unknown): v is ContexteChamp["niveau"] {
  return NIVEAUX_SCIENTIFIQUES.some(n => n === v);
}

function source(v: unknown): v is ContexteChamp["sources"][number] {
  return objet(v) && renseigne(v.datasetId) && renseigne(v.versionId);
}

function grille(v: unknown): v is ContexteChamp["grille"] {
  return v === null || (objet(v) && fini(v.x0) && fini(v.y0) && fini(v.xmax) && fini(v.ymax)
    && v.xmax >= v.x0 && v.ymax >= v.y0 && fini(v.dx) && fini(v.dy) && v.dx > 0 && v.dy > 0);
}

function lireContexte(v: unknown, reference: Reference): Issue<ChampLu> {
  if (!objet(v)) return { etat: "refus", motif: M.erreur };
  if (v.id !== reference.id || v.revision !== reference.revision) return { etat: "refus", motif: M.absente };
  if (!niveau(v.niveau) || !renseigne(v.crs) || !renseigne(v.unite) || !texte(v.methode)
      || !texte(v.rapportQualite) || !Array.isArray(v.sources) || !v.sources.every(source)
      || !Array.isArray(v.instants) || !v.instants.every((instant: unknown) => texte(instant) && instantChampValide(instant))
      || !nature(v.nature) || typeof v.parPeriode !== "boolean" || !legende(v.legende)
      || typeof v.animation !== "boolean" || !grille(v.grille)) return { etat: "refus", motif: M.erreur };

  return { etat: "lu", valeur: {
    ...reference, niveau: v.niveau, crs: v.crs, unite: v.unite, methode: v.methode, rapportQualite: v.rapportQualite,
    sources: v.sources, instants: v.instants, animation: v.animation, grille: v.grille,
    nature: v.nature, parPeriode: v.parPeriode, grandeur: renseigne(v.grandeur) ? v.grandeur : null, legende: v.legende, origine: lireOrigine(v.origines),
  } };
}

function lireEchantillon(v: unknown, champ: ContexteChamp, demande: Demande): Issue<Echantillon> {
  if (!objet(v)) return { etat: "refus", motif: M.erreur };
  if (v.id !== champ.id || v.revision !== champ.revision || v.niveau !== champ.niveau
      || v.crs !== champ.crs || v.unite !== champ.unite
      || v.x !== demande.x || v.y !== demande.y || v.instant !== demande.instant
      || v.mention !== capacitesRendu(champ.niveau).mention) return { etat: "refus", motif: M.absente };

  const valeur = v.valeur;
  if (valeur === null && v.motif === "non-evaluee") return { etat: "lu", valeur: null };
  if (v.motif === undefined) {
    if (fini(valeur)) return { etat: "lu", valeur };
    if (objet(valeur) && fini(valeur.vitesse) && fini(valeur.u) && fini(valeur.v)) {
      return { etat: "lu", valeur: { vitesse: valeur.vitesse, u: valeur.u, v: valeur.v } };
    }
  }
  return { etat: "refus", motif: M.erreur };
}

export function ChampEnvironnement() {
  const [liste, definirListe] = useState<Issue<Choix[]> | null>(null);
  const [reference, choisir] = useState<Reference | null>(null);

  useEffect(() => {
    const controle = new AbortController();
    void apiRequest<unknown>(CHAMPS, { cache: "no-store", signal: controle.signal })
      .then(lireCatalogue, e => ({ etat: "refus" as const, motif: erreurLecture(e) }))
      .then(issue => { if (!controle.signal.aborted) definirListe(issue); });
    return () => controle.abort();
  }, []);

  return <section className="as-champ" aria-label={M.titre} data-testid="studio05-champ">
    {liste === null && <p role="status">{M.chargement}</p>}
    {liste?.etat === "refus" && <p role="alert">{liste.motif}</p>}
    {liste?.etat === "lu" && (liste.valeur.length === 0
      ? <p role="status">{M.aucunChamp}</p>
      : <label>{M.champ}
        <select name="champ" value={reference?.id ?? ""}
          onChange={e => choisir(liste.valeur.find(c => c.id === e.currentTarget.value) ?? null)}>
          <option value="">{M.choisir}</option>
          {liste.valeur.map(c => c.grandeur
            ? <option key={c.id} value={c.id}>{c.grandeur}{c.periode ? " · " : ""}{c.periode}</option>
            : <option key={c.id} value={c.id} translate="no">{c.id} / {c.revision}</option>)}
        </select>
      </label>)}
    {reference && <ChampSelectionne key={JSON.stringify([reference.id, reference.revision])} reference={reference} />}
  </section>;
}

function ChampSelectionne({ reference }: { reference: Reference }) {
  const [contexte, definirContexte] = useState<Issue<ChampLu> | null>(null);
  const [indisponible, definirIndisponible] = useState<MotifLecture | null>(null);
  const { id, revision } = reference;

  useEffect(() => {
    const controle = new AbortController();
    const params = new URLSearchParams({ revision, vue: "contexte" });
    void apiRequest<unknown>(chemin({ id, revision }) + "?" + params, { cache: "no-store", signal: controle.signal })
      .then(v => lireContexte(v, { id, revision }), e => ({ etat: "refus" as const, motif: erreurLecture(e) }))
      .then(issue => { if (!controle.signal.aborted) definirContexte(issue); });
    return () => controle.abort();
  }, [id, revision]);

  if (contexte === null) return <p role="status">{M.chargementContexte}</p>;
  if (contexte.etat === "refus" || indisponible !== null) {
    return <article data-testid="studio05-champ-resultat">
      <p role="alert">{contexte.etat === "refus" ? contexte.motif : indisponible}</p>
    </article>;
  }
  return <LectureChamp champ={contexte.valeur} invalider={definirIndisponible} />;
}

const aptitudes: Record<ContexteChamp["niveau"], string> = {
  E0: M.illustratif, E1: M.indicatif, E2: M.modelise, E3: M.observe,
};
/** Une estimation datée se parcourt (règle `animationSerie`) : son niveau ne dit pas le contraire. */
const aptitude = (c: ContexteChamp) => c.niveau === "E1" && c.animation ? M.estimationDatee : aptitudes[c.niveau];

/** Légende lue : même calcul et mêmes bornes que la carte GeoData (STU-195). Une valeur absente n'a pas de couleur. */
function LegendeDuChamp({ champ }: { champ: ChampLu }) {
  const l = champ.legende;
  if (!l) return null;
  const bornes = (ecrire: (v: number) => string) => [(l.sousMin ? "≤ " : "") + ecrire(arrondiLecture(l.min)), (l.surMax ? "≥ " : "") + ecrire(arrondiLecture(l.max))] as const;
  const [min, max] = bornes(formater);
  return <SectionPliee titre={M.legende} resume={bornes(formaterTexte).join(" – ") + " " + l.unite}>
    <div data-testid="studio05-champ-legende">
      {champ.origine && <p><span>{champ.grandeur ?? champ.origine.grandeur}</span>{champ.origine.periode && <> · <span>{champ.origine.periode}</span></>}</p>}
      <div className="as-champ-degrade" role="img" aria-label={M.legende} style={{ background: degradeCss(champ.origine?.palette ?? "viridis") }} />
      <p className="as-champ-bornes" translate="no"><span>{min}</span><span>{l.unite}</span><span>{max}</span></p>
      {l.pas > 1 && <p>{M.memeEchelle}</p>}
      <p>{M.sansCouleur}</p>
      {champ.origine && <p translate="no">{champ.origine.attribution}</p>}
    </div>
  </SectionPliee>;
}

function ContexteDuChamp({ champ }: { champ: ChampLu }) {
  return <>
    <LegendeDuChamp champ={champ} />
    <SectionPliee titre={M.aptitude} resume={champ.niveau + " · " + aptitude(champ)}>
      <p><strong translate="no">{champ.niveau}</strong> <span>{aptitude(champ)}</span></p>
    </SectionPliee>
    <SectionPliee titre={M.contexte} resume={champ.revision + " / " + champ.crs}>
      <dl className="as-champ-donnees">
        <dt>{M.revision}</dt><dd translate="no">{champ.revision}</dd>
        <dt>{M.methode}</dt><dd>{champ.methode ? <span translate="no">{champ.methode}</span> : M.nonRenseigne}</dd>
        <dt>{M.rapport}</dt><dd>{champ.rapportQualite ? <span translate="no">{champ.rapportQualite}</span> : M.nonRenseigne}</dd>
        <dt>{M.sources}</dt><dd>{champ.sources.length > 0
          ? champ.sources.map((s, index) => <div key={JSON.stringify([s.datasetId, s.versionId, index])} translate="no">{s.datasetId} / {s.versionId}</div>)
          : M.nonRenseigne}</dd>
        <dt>{M.repere}</dt><dd translate="no">{champ.crs}</dd>
        <dt>{M.pasGrille}</dt><dd>{champ.grille
          ? <span translate="no">{formater(champ.grille.dx)} / {formater(champ.grille.dy)}</span>
          : M.nonRenseigne}</dd>
        <dt>{M.periode}</dt><dd>{champ.instants.length > 0
          ? <span translate="no">{champ.instants[0]}{champ.instants.length > 1 ? " / " + champ.instants.at(-1) : ""}</span>
          : M.nonRenseigne}</dd>
        <dt>{M.incertitude}</dt><dd>{champ.rapportQualite ? M.voirRapport : M.nonRenseigne}</dd>
      </dl>
    </SectionPliee>
  </>;
}

function LectureChamp({ champ, invalider }: { champ: ChampLu; invalider: (motif: MotifLecture) => void }) {
  const [champs, modifier] = useState({ x: "", y: "", pas: "", instant: champ.instants[0] ?? "" });
  const [demande, echantillonner] = useState<Demande | null>(null);
  const [lecture, recevoir] = useState<{ demande: Demande; issue: Issue<Echantillon> } | null>(null);
  const [parcours, parcourir] = useState(false);
  const requete = useRef<AbortController | null>(null);
  const x = nombre(champs.x), y = nombre(champs.y), pas = nombre(champs.pas), instant = champs.instant.trim();
  const qualite = qualifierLecture(champ, x, y, instant, pas);
  const capacites = capacitesRendu(champ.niveau);
  const animation = capacites.valeurs && champ.animation && champ.instants.length > 1;
  const resultat = lecture?.demande === demande ? lecture.issue : null;
  const attente = demande !== null && resultat === null;

  useEffect(() => {
    if (!demande) return;
    const controle = new AbortController();
    requete.current = controle;
    // Lecture seule : POST pour que la position reste hors de l'adresse.
    const corps = JSON.stringify({ revision: champ.revision, x: demande.x, y: demande.y, instant: demande.instant });
    void apiRequest<unknown>(chemin(champ) + "/echantillon", { method: "POST", cache: "no-store", signal: controle.signal, body: corps })
      .then(v => lireEchantillon(v, champ, demande), e => ({ etat: "refus" as const, motif: erreurLecture(e, true) }))
      .then(issue => {
        if (controle.signal.aborted) return;
        if (issue.etat === "refus") {
          parcourir(false);
          if (issue.motif !== M.erreur) {
            invalider(issue.motif);
            return;
          }
        }
        recevoir({ demande, issue });
      });
    return () => controle.abort();
  }, [champ, demande, invalider]);

  useEffect(() => {
    if (!parcours || !demande || resultat?.etat !== "lu") return;
    const suivant = champ.instants.find(i => Date.parse(i) > Date.parse(demande.instant)) ?? champ.instants[0];
    if (suivant === undefined) return;
    const minuteur = window.setTimeout(() => {
      modifier(c => ({ ...c, instant: suivant }));
      echantillonner({ ...demande, instant: suivant });
    }, 1000);
    return () => window.clearTimeout(minuteur);
  }, [champ.instants, demande, parcours, resultat]);

  // Page cachée : le parcours s'arrête et ne reprend que sur un geste.
  useEffect(() => {
    if (!parcours) return;
    const arreter = () => { if (document.hidden) parcourir(false); };
    document.addEventListener("visibilitychange", arreter);
    return () => document.removeEventListener("visibilitychange", arreter);
  }, [parcours]);

  function saisir(cle: keyof typeof champs, valeur: string) {
    requete.current?.abort();
    parcourir(false);
    echantillonner(null);
    modifier(c => ({ ...c, [cle]: valeur }));
  }

  function soumettre(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!qualite.valeurs || attente) return;
    parcourir(false);
    echantillonner({ x, y, instant });
  }

  function basculerParcours() {
    if (parcours) {
      parcourir(false);
    } else if (qualite.valeurs && !attente) {
      parcourir(true);
      echantillonner({ x, y, instant });
    }
  }

  const pointSaisi = Number.isFinite(x) && Number.isFinite(y);
  const horsPeriode = instant !== "" && !qualite.periode;
  const resolutionInsuffisante = champs.pas.trim() !== "" && !qualite.echelle;
  const motif = champ.grille === null ? M.grilleIndeterminee
    : pointSaisi && !qualite.territoire ? M.horsCouverture
    : horsPeriode ? (champ.parPeriode ? M.horsPas : M.horsPeriode) : resolutionInsuffisante ? M.pasInsuffisant : null;

  const valeurEn = (ecrire: (v: number) => string) => resultat?.etat === "lu" && resultat.valeur !== null
    ? ecrire(typeof resultat.valeur === "number" ? resultat.valeur : resultat.valeur.vitesse) + " " + champ.unite : null;
  const valeurLue = valeurEn(formater);
  const resumePoint = motif ?? (pointSaisi && instant ? "X " + formaterTexte(x) + " · Y " + formaterTexte(y) + " · " + instant : M.nonRenseigne);
  const resumeEchantillon = attente ? M.lecturePoint
    : resultat?.etat === "refus" ? M.nonEvalue + " · " + resultat.motif
    : resultat?.etat === "lu" ? valeurEn(formaterTexte) ?? M.noData
    : motif === null ? M.nonEvalue
    : motif === M.grilleIndeterminee ? motif : M.nonEvalue + " · " + motif;

  return <article className="as-sections-pliees">
    <div className="as-sections-pliees" data-testid="studio05-champ-contexte">
      <ContexteDuChamp champ={champ} />
    </div>
    {capacites.valeurs && <>
      <SectionPliee titre={M.pointInstant} resume={resumePoint}>
        <form className="as-champ-form" onSubmit={soumettre}>
          <div className="as-champ-parametres">
            <label>X<input name="x" type="number" step="any" required value={champs.x} onChange={e => saisir("x", e.currentTarget.value)} /></label>
            <label>Y<input name="y" type="number" step="any" required value={champs.y} onChange={e => saisir("y", e.currentTarget.value)} /></label>
            <label>{M.pasMax}<input name="pas" type="number" min="0" step="any" required value={champs.pas} onChange={e => saisir("pas", e.currentTarget.value)} /></label>
            <label>{M.instant}{champ.parPeriode
              ? <select name="instant" value={champs.instant} onChange={e => saisir("instant", e.currentTarget.value)}>
                {champ.instants.map(i => <option key={i} value={i} translate="no">{i.slice(0, 10)}</option>)}
              </select>
              : <input name="instant" required value={champs.instant} onChange={e => saisir("instant", e.currentTarget.value)} />}</label>
          </div>
          <div className="as-champ-actions">
            <button type="submit" className="as-primary" disabled={!qualite.valeurs || attente || parcours}>
              <IconeCommande nom="crosshair" />{" "}
              {M.echantillonner}
            </button>
            {animation && <button type="button" aria-pressed={parcours} disabled={!parcours && (!qualite.valeurs || attente)} onClick={basculerParcours}>
              <IconeCommande nom="clock-play" />{" "}
              {M.parcourir}
            </button>}
          </div>
        </form>
      </SectionPliee>
      <SectionPliee titre={M.echantillon} resume={resumeEchantillon}>
        <div data-testid="studio05-champ-resultat">
          {attente && <p role="status">{M.lecturePoint}</p>}
          {resultat?.etat === "refus" && <p role="alert">{resultat.motif}</p>}
          {resultat?.etat === "lu" && (
            valeurLue === null
              ? <p role="status">{M.noData}</p>
              : <output translate="no">{valeurLue}</output>
          )}
          {!demande && <p role="status">{motif ?? M.nonEvalue}</p>}
        </div>
      </SectionPliee>
    </>}
  </article>;
}
