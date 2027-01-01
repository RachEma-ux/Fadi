/**
 * Mode « Documents » de l'Atelier (lot 5, cahier §5.9) : vues (plans, coupes, façades, plan de masse, détails),
 * feuilles et tableaux, définis par commandes dans le modèle et dessinés par le même code pur que le serveur
 * (`@parcours/atelier-model`). L'aperçu est calculé dans le navigateur ; les fichiers (PDF, DXF, SVG, CSV) sont
 * produits par le serveur à la révision courante et inscrits au catalogue des documents. Chaque vue affiche sa
 * fraîcheur : non produite, à jour, ou périmée — en distinguant « dessin modifié » de « modèle modifié ailleurs ».
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode, type RefObject } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  accord,
  csvTableau,
  ECHELLES,
  empreinteAvecSousSections,
  FORMATS,
  genererTableau,
  grilleTableau,
  niveauxOrdonnes,
  ORIENTATIONS,
  paramsDeDefinition,
  PHASES,
  positionLibre,
  pt,
  svgComparaisonVues,
  svgFeuille,
  svgVue,
  TABLEAUX,
  tailleDessinMm,
  type Commande,
  type Definition,
  type FeuilleComposee,
  type FiltrePhase,
  type FormatFeuille,
  type ModeleAtelier,
  type Orientation,
  type ParamsFeuille,
  type ParamsVue,
  type TypeTableau,
  type TypeVue,
  type TraitsExternes,
  type VueGeneree,
  zoneUtile,
} from "@parcours/atelier-model";
import { api, type DocumentDescriptor } from "../../../../lib/api";
import { cleExternes, compositionAJour } from "./composition-a-jour";
import { CANAL_COMPARAISON, CANAL_FEUILLE, CANAL_VUE, composerFeuilleHorsFil, empreintesDocumentsHorsFil, genererVueHorsFil, genererVueVersionHorsFil, MESSAGE_GENERATION_IMPOSSIBLE, messageGeneration, relancerGeneration } from "./generation-client";
import type { EmpreintesDocuments } from "./generation-traitements";

export interface PropsDocuments {
  projectId: string;
  code: string;
  nomProjet: string;
  etat: ModeleAtelier;
  revision: number;
  readOnly: boolean;
  niveauId: string | null;
  /** Choix du niveau actif (plans, détails et gabarits du niveau) : la barre de l'Atelier ne l'affiche plus ici. */
  onNiveau?: (niveauId: string) => void;
  onCommandes: (commandes: Commande[], label: string) => Promise<void> | void;
  /** Traits des références externes (lus avec les droits de l'utilisateur) ; absent : pas encore lus. */
  externes?: readonly TraitsExternes[];
}

type Choix = { type: "vue" | "feuille"; id: string } | { type: "tableau"; id: TypeTableau } | null;

const LIBELLES_TYPE: Record<TypeVue, string> = { plan: "Plan", coupe: "Coupe", facade: "Façade", masse: "Plan de masse", detail: "Détail", axonometrie: "Axonométrie", isometrique: "Isométrique de tuyauterie" };
const ORIENTATION_LIBELLE: Record<Orientation, string> = { nord: "nord", sud: "sud", est: "est", ouest: "ouest" };
const PHASE_LIBELLE: Record<FiltrePhase, string> = { existant: "Existant", nouveau: "Nouveau", "a-demolir": "À démolir", "sans-phase": "Sans phase" };
const fmt = (v: number) => (Math.round(v * 100) / 100).toString().replace(".", ",");
/** Nombre et nom accordés, milliers séparés (« 1 404 objets ») ; même règle qu'`accord`. */
const compte = (n: number, singulier: string, pluriel?: string) => accord(n, singulier, pluriel).replace(String(n), n.toLocaleString("fr-FR"));
const nouvelId = (prefixe: string) => `${prefixe}-${Math.random().toString(36).slice(2, 10)}`;
const estVue = (d: Definition) => d.classe === ("vue" as Definition["classe"]);
const estFeuille = (d: Definition) => d.classe === ("feuille" as Definition["classe"]);

/** Boîte des murs du modèle (ou du niveau) : point de départ d'une coupe ou d'un détail. */
function boiteMurs(etat: ModeleAtelier, niveauId: string | null) {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const o of Object.values(etat.objets)) {
    if (o.classe !== "mur" || (niveauId && o.niveauId !== niveauId)) continue;
    for (const p of [o.params.a, o.params.b]) {
      x0 = Math.min(x0, p.x);
      y0 = Math.min(y0, p.y);
      x1 = Math.max(x1, p.x);
      y1 = Math.max(y1, p.y);
    }
  }
  return Number.isFinite(x0) ? { x0, y0, x1, y1 } : { x0: -5, y0: -5, x1: 5, y1: 5 };
}

/** État de production d'un document : la dernière production parmi ses formats, comparée à l'état courant. */
type EtatFraicheur = "non-produit" | "a-jour" | "perime" | "modele" | "evaluation" | "non-evaluee";
const LIBELLE_FRAICHEUR: Record<EtatFraicheur, string> = {
  "a-jour": "À jour",
  perime: "Périmée",
  modele: "À reproduire",
  "non-produit": "Non produite",
  evaluation: "Évaluation…",
  "non-evaluee": "Non évaluée",
};
/**
 * Fraîcheur d'un document. Empreinte `null` (B8.2e : calculée hors du fil principal) : « en cours d'évaluation » pendant
 * le premier calcul, « non évaluée » après un échec ; jamais une fraîcheur supposée.
 */
function fraicheur(catalogue: DocumentDescriptor[] | undefined, prefixe: string, empreinte: string | null, revision: number, echec = false): { texte: string; etat: EtatFraicheur } {
  const produits = (catalogue ?? []).filter((d) => d.kind.startsWith(prefixe) && d.produced).sort((a, b) => (a.produced!.producedAt < b.produced!.producedAt ? 1 : -1));
  const d = produits[0];
  if (!d || !d.produced) return { texte: "Non produit", etat: "non-produit" };
  if (empreinte === null) return echec ? { texte: "Fraîcheur non évaluée", etat: "non-evaluee" } : { texte: "Fraîcheur en cours d'évaluation…", etat: "evaluation" };
  const fmtDoc = d.kind.split("-").pop()!.toUpperCase();
  if (d.produced.modelRevision === revision && d.produced.inputHash === empreinte) return { texte: `À jour · ${fmtDoc} produit à la révision ${revision}`, etat: "a-jour" };
  if (d.produced.inputHash === empreinte) return { texte: `Dessin inchangé depuis la révision ${d.produced.modelRevision} (modèle modifié ailleurs) · à reproduire pour le catalogue`, etat: "modele" };
  return { texte: `Périmé · produit à la révision ${d.produced.modelRevision}, le dessin a changé depuis`, etat: "perime" };
}

function Telechargements({ href, formats, onProduit }: { href: (f: string) => string; formats: string[]; onProduit: (format: string) => void; readOnly?: boolean }) {
  return (
    <div className="doc-telechargements" role="group" aria-label="Produire le fichier">
      {formats.map((f) => (
        <a key={f} className="doc-bouton" href={href(f)} download data-format={f} onClick={() => onProduit(f)}>
          {f.toUpperCase()}
        </a>
      ))}
    </div>
  );
}

/** Aperçu SVG généré hors du rendu (la façade d'un grand modèle prend une à deux secondes). */
/** `cle` null : rien à générer (aucune demande, ni « en cours »). */
function useGeneration<T>(cle: string | null, calcul: () => Promise<T>, attente = false, relance = 0): { valeur: T | null; cleValeur: string | null; enCours: boolean; erreur: string | null } {
  const [etat, setEtat] = useState<{ cle: string; relance: number; valeur: T | null; cleValeur: string | null; erreur: string | null } | null>(null);
  useEffect(() => {
    if (cle === null) return;
    let annule = false;
    calcul().then(
      (valeur) => !annule && setEtat({ cle, relance, valeur, cleValeur: cle, erreur: null }),
      (err: unknown) => {
        // Compute B8.2c : une génération écartée (remplacée par une plus récente) n'est jamais affichée ; une panne est
        // dite dans l'aperçu, sans rejeu sur le fil principal.
        const message = messageGeneration(err);
        // Le dernier résultat obtenu est gardé avec sa clé : c'est à l'écran de dire qu'il n'est plus à jour.
        if (!annule && message !== null) setEtat((e) => ({ cle, relance, valeur: e?.valeur ?? null, cleValeur: e?.cleValeur ?? null, erreur: message }));
      },
    );
    return () => {
      annule = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
    // `relance` (« Réessayer ») : la même clé redemandée après un échec ; un résultat déjà rendu est repris sans recalcul.
  }, [cle, relance]);
  // Un échec relancé n'est plus affiché : le calcul est « en cours » jusqu'à sa réponse.
  const aJour = etat?.cle === cle && (etat.erreur === null || etat.relance === relance);
  // Pendant un nouveau calcul, le résultat précédent reste affiché (marqué « en cours »). Clé encore inconnue en attente
  // (B8.2e : empreinte en calcul) : de même, le résultat précédent reste affiché, « en cours ».
  if (cle === null) return attente ? { valeur: etat?.valeur ?? null, cleValeur: etat?.cleValeur ?? null, enCours: true, erreur: null } : { valeur: null, cleValeur: null, enCours: false, erreur: null };
  return { valeur: etat?.valeur ?? null, cleValeur: etat?.cleValeur ?? null, enCours: !aJour, erreur: aJour ? etat.erreur : null };
}

/** Empreintes du modèle affiché ; pendant un nouveau calcul, la fraîcheur est « en cours d'évaluation », jamais celle du modèle précédent. */
interface Empreintes {
  /** Empreintes du modèle affiché, `null` tant qu'elles ne sont pas calculées. */
  readonly courantes: EmpreintesDocuments | null;
  readonly enCours: boolean;
  readonly erreur: string | null;
}

/**
 * Compute B8.2e : empreintes de toutes les vues et feuilles, calculées hors du fil principal (une demande par modèle,
 * partagée par la liste et le détail). Avant : `empreinteVue` / `empreinteFeuille` à chaque rendu (≈ 60 ms pour une
 * façade de P.118).
 */
function useEmpreintes(projectId: string, etat: ModeleAtelier, projet: { nom: string; code: string }, tentative: number): Empreintes {
  const [e, setE] = useState<{ etat: ModeleAtelier; projet: { nom: string; code: string }; valeur: EmpreintesDocuments | null; erreur: string | null } | null>(null);
  useEffect(() => {
    let annule = false;
    // Relance après un échec : l'échec n'est plus affiché, le calcul est « en cours » jusqu'à sa réponse.
    setE((p) => (p?.etat === etat && p.projet === projet && p.erreur !== null ? null : p));
    empreintesDocumentsHorsFil(etat, projet, { projetId: projectId }).then(
      (valeur) => !annule && setE({ etat, projet, valeur, erreur: null }),
      (err: unknown) => {
        const message = messageGeneration(err);
        if (!annule && message !== null) setE({ etat, projet, valeur: null, erreur: message });
      },
    );
    return () => {
      annule = true;
    };
    // `tentative` (chaque choix d'un document, même identique) : après un échec, le choix suivant relance le calcul (un
    // échec n'est pas mémorisé) ; des empreintes déjà calculées pour ce modèle sont reprises sans nouvelle demande.
  }, [projectId, etat, projet, tentative]);
  // Le nom et le code du projet entrent dans l'empreinte d'une feuille : eux aussi périment les empreintes.
  const aJour = e?.etat === etat && e.projet === projet;
  return { courantes: aJour ? e.valeur : null, enCours: !aJour, erreur: aJour ? e.erreur : null };
}

export function Documents({ projectId, code, nomProjet, etat, revision, readOnly, niveauId, onNiveau, onCommandes, externes }: PropsDocuments) {
  const queryClient = useQueryClient();
  const catalogue = useQuery({ queryKey: ["documents", projectId], queryFn: () => api.getDocuments(projectId), staleTime: 5000 });
  const [choix, setChoix] = useState<Choix>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const vues = useMemo(() => Object.values(etat.definitions).filter(estVue).sort((a, b) => (a.id < b.id ? -1 : 1)), [etat.definitions]);
  const feuilles = useMemo(() => Object.values(etat.definitions).filter(estFeuille).sort((a, b) => (a.id < b.id ? -1 : 1)), [etat.definitions]);
  const projet = useMemo(() => ({ nom: nomProjet, code }), [nomProjet, code]);
  // Chaque choix d'un document par l'utilisateur, même identique, est une tentative (relance après échec) ; le choix par
  // défaut à l'ouverture n'en est pas une : l'ouverture ne compte qu'une demande d'empreintes.
  const [tentative, setTentative] = useState(0);
  const choisir = (c: Choix) => {
    setChoix(c);
    setTentative((n) => n + 1);
  };
  /** « Réessayer » : relance la génération, sans toucher aux saisies en cours. */
  const reessayer = () => {
    relancerGeneration();
    setTentative((n) => n + 1);
  };
  const empreintes = useEmpreintes(projectId, etat, projet, tentative);
  // Sections pliées à l'ouverture de l'Atelier ; dépliées, elles le restent d'une vue à l'autre.
  const [ouvertes, setOuvertes] = useState<ReadonlySet<SectionDocuments>>(new Set());
  const sections: Sections = {
    ouvertes,
    basculer: (s, ouverte) => setOuvertes((o) => {
      if (o.has(s) === ouverte) return o;
      const suite = new Set(o);
      if (ouverte) suite.add(s); else suite.delete(s);
      return suite;
    }),
  };
  const niveaux = niveauxOrdonnes(etat);
  const niveau = (niveauId && etat.niveaux[niveauId]) || niveaux[0] || null;
  const base = `/projects/${projectId}/documents/atelier`;
  // Un téléchargement ne dit pas quand le fichier est produit : le catalogue est relu, de plus en plus rarement, jusqu'à
  // ce qu'il porte la production demandée (37 s au plus). Chaque demande est suivie pour elle-même.
  const demandees = useRef(new Map<string, number>());
  const produit = (genre: string) => {
    const cle = ["documents", projectId];
    const productions = () => queryClient.getQueryData<Awaited<ReturnType<typeof api.getDocuments>>>(cle)?.documents.find((d) => d.kind === genre)?.produced?.count ?? 0;
    const voulue = Math.max(productions(), demandees.current.get(genre) ?? 0) + 1;
    demandees.current.set(genre, voulue);
    const relire = (delai: number) =>
      window.setTimeout(async () => {
        await queryClient.invalidateQueries({ queryKey: cle });
        if (productions() >= voulue) return;
        if (delai < 19_200) relire(delai * 2);
        // Demande abandonnée : la suivante repart du nombre affiché.
        else demandees.current.delete(genre);
      }, delai);
    relire(1200);
  };

  // Choix par défaut : la première vue, sinon la première feuille, sinon la synthèse des quantités.
  useEffect(() => {
    if (choix && (choix.type === "tableau" || etat.definitions[choix.id])) return;
    setChoix(vues[0] ? { type: "vue", id: vues[0].id } : feuilles[0] ? { type: "feuille", id: feuilles[0].id } : { type: "tableau", id: "synthese" });
  }, [choix, vues, feuilles, etat.definitions]);

  const executer = async (commandes: Commande[], label: string, apres?: Choix) => {
    setErreur(null);
    try {
      await onCommandes(commandes, label);
      if (apres) setChoix(apres);
    } catch (err) {
      setErreur(err instanceof Error ? err.message : String(err));
    }
  };

  const creerVue = (type: TypeVue, orientation?: Orientation) => {
    const id = nouvelId("vue");
    const b = boiteMurs(etat, type === "detail" ? (niveau?.id ?? null) : null);
    const cy = (b.y0 + b.y1) / 2;
    const cx = (b.x0 + b.x1) / 2;
    const lettre = String.fromCharCode(65 + (vues.filter((v) => paramsDeDefinition(v).type === "coupe").length % 26));
    const params: Record<string, unknown> =
      type === "plan"
        ? { type, titre: `Plan · ${niveau?.nom ?? ""}`, echelle: 100, niveauId: niveau?.id }
        : type === "coupe"
          ? { type, titre: `Coupe ${lettre}–${lettre}`, echelle: 100, ligneA: pt(b.x0 - 2, cy), ligneB: pt(b.x1 + 2, cy) }
          : type === "facade"
            ? { type, titre: `Façade ${ORIENTATION_LIBELLE[orientation ?? "sud"]}`, echelle: 100, orientation: orientation ?? "sud" }
            : type === "masse"
              ? { type, titre: "Plan de masse", echelle: 500 }
              : type === "axonometrie"
                ? // Isométrie vue du sud-ouest : paramètres de dessin affichés et modifiables, pas des données du projet.
                  { type, titre: "Axonométrie sud-ouest", echelle: 100, azimut: { value: 225, unit: "deg" }, inclinaison: { value: 35.26, unit: "deg" }, lignesCachees: false }
              : type === "isometrique"
                ? { type, titre: `Isométrique de tuyauterie${niveau ? ` · ${niveau.nom}` : ""}`, echelle: 50, niveauId: niveau?.id ?? null }
              : { type, titre: `Détail · ${niveau?.nom ?? ""}`, echelle: 20, niveauId: niveau?.id, cadreMin: pt(cx - 2, cy - 2), cadreMax: pt(cx + 2, cy + 2) };
    void executer([{ type: "vue.creer", params: { id, ...params } }], `Nouvelle vue : ${String(params["titre"])}`, { type: "vue", id });
  };

  const creerFeuille = () => {
    const id = nouvelId("feuille");
    const n = feuilles.length + 1;
    void executer([{ type: "feuille.creer", params: { id, titre: `Feuille ${n}`, numero: `A-${100 + n}`, format: "A3", orientation: "paysage" } }], `Nouvelle feuille A-${100 + n}`, { type: "feuille", id });
  };
  // Gabarits (P2-7) : vue + nomenclatures posées d'un coup ; niveau actif requis sauf pour l'isométrique.
  const creerGabarit = (gabarit: string) => {
    const id = nouvelId("feuille");
    const vueId = nouvelId("vue");
    void executer([{ type: "feuille.gabarit", params: { id, vueId, gabarit, niveauId: gabarit === "isometrique" ? (niveau?.id ?? null) : niveau?.id } }], `Feuille gabarit ${gabarit}`, { type: "feuille", id });
  };

  return (
    <div className="atelier-docs">
      <nav className="docs-liste" aria-label="Vues, feuilles et tableaux">
        {!readOnly && onNiveau && niveaux.length > 0 && (
          <label className="docs-niveau">
            <span>Niveau actif</span>
            <select value={niveau?.id ?? ""} onChange={(e) => onNiveau(e.target.value)} data-docs-niveau>
              {niveaux.map((n) => (
                <option key={n.id} value={n.id}>
                  {n.nom}
                </option>
              ))}
            </select>
          </label>
        )}
        <section>
          <h3>Vues</h3>
          {!readOnly && (
            <details className="docs-nouvelle">
              <summary>Nouvelle vue</summary>
              <div className="docs-nouvelle-liste" onClick={(e) => (e.target as HTMLElement).closest("button") && e.currentTarget.closest("details")?.removeAttribute("open")}>
                <button type="button" data-nouvelle="plan" disabled={!niveau} onClick={() => creerVue("plan")}>Plan du niveau actif</button>
                <button type="button" data-nouvelle="coupe" onClick={() => creerVue("coupe")}>Coupe</button>
                {ORIENTATIONS.map((o) => (
                  <button key={o} type="button" data-nouvelle={`facade-${o}`} onClick={() => creerVue("facade", o)}>Façade {ORIENTATION_LIBELLE[o]}</button>
                ))}
                <button type="button" data-nouvelle="masse" onClick={() => creerVue("masse")}>Plan de masse</button>
                <button type="button" data-nouvelle="axonometrie" onClick={() => creerVue("axonometrie")}>Axonométrie (isométrie sud-ouest)</button>
                <button type="button" data-nouvelle="isometrique" onClick={() => creerVue("isometrique")}>Isométrique de tuyauterie</button>
                <button type="button" data-nouvelle="detail" disabled={!niveau} onClick={() => creerVue("detail")}>Détail du niveau actif</button>
              </div>
            </details>
          )}
          {vues.length === 0 && <p className="docs-vide">Aucune vue : créez un plan, une coupe ou une façade.</p>}
          <ul>
            {vues.map((d) => {
              const p = paramsDeDefinition(d);
              const f = fraicheur(catalogue.data?.documents, `atelier-vue-${d.id}-`, empreintes.courantes?.vues[d.id] ?? null, revision, !!empreintes.erreur);
              return (
                <li key={d.id}>
                  <button type="button" className="docs-item" aria-current={choix?.type === "vue" && choix.id === d.id ? "true" : undefined} data-vue={d.id} onClick={() => choisir({ type: "vue", id: d.id })}>
                    <span className="docs-item-titre">{p.titre}</span>
                    <span className="docs-item-meta">{LIBELLES_TYPE[p.type]} · 1:{p.echelle}</span>
                    <span className={`docs-fraicheur fr-${f.etat}`} aria-busy={empreintes.enCours || undefined}>{LIBELLE_FRAICHEUR[f.etat]}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
        <section>
          <h3>Feuilles</h3>
          {!readOnly && (
            <>
              <button type="button" className="docs-ajout" data-nouvelle="feuille" onClick={creerFeuille}>Nouvelle feuille</button>
              <details className="docs-gabarits" data-gabarits>
                <summary>Feuille gabarit (vue + nomenclatures)</summary>
                <div className="docs-nouvelle-liste" onClick={(e) => (e.target as HTMLElement).closest("button") && e.currentTarget.closest("details")?.removeAttribute("open")}>
                  <button type="button" data-gabarit="atelier" disabled={!niveau} onClick={() => creerGabarit("atelier")}>Plan d'atelier (pièces, perçages)</button>
                  <button type="button" data-gabarit="production-acier" disabled={!niveau} onClick={() => creerGabarit("production-acier")}>Production acier (structure, assemblages, débit)</button>
                  <button type="button" data-gabarit="production-beton" disabled={!niveau} onClick={() => creerGabarit("production-beton")}>Production béton (armatures, ferraillage)</button>
                  <button type="button" data-gabarit="ferraillage" disabled={!niveau} onClick={() => creerGabarit("ferraillage")}>Feuille de ferraillage</button>
                  <button type="button" data-gabarit="pliage" disabled={!niveau} onClick={() => creerGabarit("pliage")}>Feuille de pliage (tôles, débit)</button>
                  <button type="button" data-gabarit="isometrique" onClick={() => creerGabarit("isometrique")}>Isométrique de tuyauterie</button>
                </div>
              </details>
            </>
          )}
          {feuilles.length === 0 && <p className="docs-vide">Aucune feuille.</p>}
          <ul>
            {feuilles.map((d) => {
              const p = d.params as unknown as ParamsFeuille;
              const f = fraicheur(catalogue.data?.documents, `atelier-feuille-${d.id}-`, empreintes.courantes?.feuilles[d.id] ?? null, revision, !!empreintes.erreur);
              return (
                <li key={d.id}>
                  <button type="button" className="docs-item" aria-current={choix?.type === "feuille" && choix.id === d.id ? "true" : undefined} data-feuille={d.id} onClick={() => choisir({ type: "feuille", id: d.id })}>
                    <span className="docs-item-titre">{p.numero} · {p.titre}</span>
                    <span className="docs-item-meta">{p.format} {p.orientation}{p.jeu ? ` · jeu ${p.jeu}` : ""} · {compte(p.vues.length, "vue")}</span>
                    <span className={`docs-fraicheur fr-${f.etat}`} aria-busy={empreintes.enCours || undefined}>{LIBELLE_FRAICHEUR[f.etat]}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
        <section>
          <h3>Tableaux</h3>
          <ul>
            {(Object.keys(TABLEAUX) as TypeTableau[]).map((t) => (
              <li key={t}>
                <button type="button" className="docs-item" aria-current={choix?.type === "tableau" && choix.id === t ? "true" : undefined} data-tableau={t} onClick={() => choisir({ type: "tableau", id: t })}>
                  <span className="docs-item-titre">{TABLEAUX[t]}</span>
                </button>
              </li>
            ))}
          </ul>
          <a className="docs-lien" href={`${base}/quantites.html`} download onClick={() => produit("atelier-quantites")} data-rapport="quantites">Rapport des quantités (HTML)</a>
        </section>
      </nav>

      <div className="docs-contenu">
        {erreur && <p className="docs-erreur" role="alert">{erreur}</p>}
        {choix?.type === "vue" && etat.definitions[choix.id] && (
          <VueDetail key={choix.id} empreintes={empreintes} relance={tentative} onReessayer={reessayer} sections={sections} projectId={projectId} def={etat.definitions[choix.id]!} etat={etat} revision={revision} readOnly={readOnly} catalogue={catalogue.data?.documents} base={base} onProduit={produit} onCommandes={executer} feuilles={feuilles} externes={externes} />
        )}
        {choix?.type === "feuille" && etat.definitions[choix.id] && (
          <FeuilleDetail key={choix.id} empreintes={empreintes} relance={tentative} onReessayer={reessayer} sections={sections} projectId={projectId} def={etat.definitions[choix.id]!} etat={etat} revision={revision} readOnly={readOnly} projet={projet} catalogue={catalogue.data?.documents} base={base} onProduit={produit} onCommandes={executer} vues={vues} externes={externes} />
        )}
        {choix?.type === "tableau" && <TableauDetail type={choix.id} etat={etat} base={base} onProduit={produit} />}
      </div>
    </div>
  );
}

// --- Vue -----------------------------------------------------------------------------------------------------------

const lirePoint = (t: string) => {
  const m = /^\s*(-?\d+(?:[.,]\d+)?)\s*;\s*(-?\d+(?:[.,]\d+)?)\s*$/.exec(t);
  return m ? pt(Number(m[1]!.replace(",", ".")), Number(m[2]!.replace(",", "."))) : null;
};
const ecrirePoint = (p: { x: number; y: number } | null) => (p ? `${fmt(p.x)} ; ${fmt(p.y)}` : "");
const nombre = (t: string) => {
  const v = Number(t.replace(",", "."));
  return Number.isFinite(v) && t.trim() !== "" ? v : null;
};

type SectionDocuments = "annotations" | "reglages" | "references";
interface Sections {
  readonly ouvertes: ReadonlySet<SectionDocuments>;
  readonly basculer: (section: SectionDocuments, ouverte: boolean) => void;
}

/** Chevron des sections pliées : même dessin que celles de la Planche. */
const CHEVRON = (
  <svg aria-hidden="true" data-tabler="chevron-right" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M9 6l6 6l-6 6" />
  </svg>
);

/** Section pliée du détail d'une vue : son titre et son résumé d'une ligne restent visibles. */
function SectionDocs({ id, titre, resume, sections, children }: { id: SectionDocuments; titre: string; resume: string; sections: Sections; children: ReactNode }) {
  return (
    <details className="docs-section" data-section-docs={id} open={sections.ouvertes.has(id)} onToggle={(e) => { if (e.target === e.currentTarget) sections.basculer(id, e.currentTarget.open); }}>
      <summary>
        {CHEVRON}
        <span className="docs-section-titre">{titre}</span>
        <span className="docs-section-resume">{resume}</span>
      </summary>
      {children}
    </details>
  );
}

/** Empreinte du dessin : utile au contrôle, repliée à l'écran ; elle reste imprimée sur le document. */
function ReferencesTechniques({ empreinte, sections }: { empreinte: string | null; sections: Sections }) {
  return (
    <details className="docs-references" data-section-docs="references" open={sections.ouvertes.has("references")} onToggle={(e) => sections.basculer("references", e.currentTarget.open)}>
      <summary>{CHEVRON}<span>Références techniques</span></summary>
      <p className="docs-meta">Empreinte du dessin <code>{empreinte ?? "…"}</code></p>
    </details>
  );
}

/** Résumé d'une ligne des réglages enregistrés d'une vue. */
function resumeReglages(p: ParamsVue, etat: ModeleAtelier): string {
  const niveau = p.niveauId ? etat.niveaux[p.niveauId]?.nom : undefined;
  const lieu = p.type === "facade" && p.orientation ? `façade ${ORIENTATION_LIBELLE[p.orientation]}` : niveau;
  return [`1:${p.echelle}`, lieu, p.phases === null ? "toutes les phases" : compte(p.phases.length, "phase")].filter(Boolean).join(" · ");
}

/**
 * Échec d'une génération, posé au-dessus de l'aperçu. `impossible` : le texte d'un document que le calcul refuse. Le bouton
 * disparaît pendant le nouvel essai : le focus passe à l'aperçu. Une comparaison qui ne se dessine pas ne se relance pas.
 */
function ErreurGeneration({ message, impossible, portee, apercu, onReessayer }: { message: string; impossible?: string; portee: "apercu" | "comparaison"; apercu?: RefObject<HTMLDivElement | null>; onReessayer: () => void }) {
  const refuse = message === MESSAGE_GENERATION_IMPOSSIBLE;
  return (
    <div className="docs-echec">
      <p className="docs-erreur" role="alert" data-generation-erreur={portee}>{refuse && impossible ? impossible : message}</p>
      {(!refuse || impossible) && <button type="button" data-generation-reessayer={portee} onClick={() => { apercu?.current?.focus({ preventScroll: true }); onReessayer(); }}>Réessayer</button>}
    </div>
  );
}

/** Comparaison de la vue avec son dessin dans une version nommée (lot 7) : traits retirés / ajoutés. */
function ComparaisonVue({ relance, onReessayer, projectId, p, defId, vue, revision }: { relance: number; onReessayer: () => void; projectId: string; p: ParamsVue; defId: string; vue: VueGeneree | null; revision: number }) {
  const versions = useQuery({ queryKey: ["atelier-versions", projectId, revision], queryFn: () => api.getAtelierVersions(projectId), retry: false });
  const [versionId, setVersionId] = useState("");
  const version = useQuery({ queryKey: ["atelier-version", projectId, versionId], queryFn: () => api.getAtelierVersion(projectId, versionId), enabled: !!versionId, retry: false, staleTime: Infinity });
  // Paramètres relus à chaque rendu : la clé sérialisée évite de régénérer la vue de la version pour rien.
  const cleParams = JSON.stringify(p);
  // Compute B8.2d : la vue de la version est générée par le Worker des documents, sur son propre canal (elle n'écarte
  // jamais l'aperçu courant) ; une vue par version, la même clé ne recalcule pas ; une panne est dite, rien n'est rejoué.
  // B8.2e : une version est immuable ; la clé est la version, sa révision et les paramètres, sans hacher son modèle sur
  // le fil principal (l'empreinte revient avec la vue générée).
  const modeleVersion = version.data?.modele;
  const revisionVersion = version.data?.revision;
  const cleComparaison = modeleVersion && revisionVersion !== undefined ? `${defId}:${versionId}:${revisionVersion}:${cleParams}` : null;
  const { valeur, cleValeur, enCours, erreur: erreurGeneration } = useGeneration<VueGeneree>(
    cleComparaison,
    () => genererVueVersionHorsFil(modeleVersion!, JSON.parse(cleParams) as ParamsVue, defId, { id: versionId, revision: revisionVersion! }, { projetId: projectId, canal: CANAL_COMPARAISON }),
    false,
    relance,
  );
  // E25 : après un échec, `useGeneration` garde la dernière vue réussie, celle d'une autre version ou d'autres réglages ;
  // elle n'est jamais comparée sous le nom de la version choisie.
  const avant = cleComparaison !== null && cleValeur === cleComparaison ? valeur : null;
  const cmp = useMemo(() => {
    if (!vue || !avant || !version.data) return null;
    return svgComparaisonVues(avant, vue, revision, `version « ${version.data.nom} » (r${version.data.revision})`);
  }, [vue, avant, version.data, revision]);
  if (!versions.data?.versions.length) return null;
  return (
    <div className="docs-comparaison">
      <label>
        Comparer avec une version
        <select value={versionId} onChange={(e) => setVersionId(e.target.value)} data-comparer="version">
          <option value="">—</option>
          {versions.data.versions.map((v) => (
            <option key={v.id} value={v.id}>
              {v.nom} (r{v.revision})
            </option>
          ))}
        </select>
      </label>
      {version.isLoading && <p role="status">Chargement de la version…</p>}
      {enCours && <p role="status" className="docs-generation">Génération de la vue de la version…</p>}
      {!enCours && erreurGeneration && <ErreurGeneration message={erreurGeneration} portee="comparaison" onReessayer={onReessayer} />}
      {!enCours && cmp && (
        <>
          <p className="docs-meta" data-comparaison-resultat={`${cmp.retirees}:${cmp.ajoutees}`}>
            {cmp.retirees || cmp.ajoutees ? `${compte(cmp.retirees, "trait retiré", "traits retirés")} (rouge), ${compte(cmp.ajoutees, "ajouté")} (vert) depuis cette version.` : "Dessin identique à celui de cette version."}
          </p>
          <div className="docs-svg docs-svg-comparaison" aria-label="Comparaison de la vue" dangerouslySetInnerHTML={{ __html: cmp.svg }} />
        </>
      )}
    </div>
  );
}

function VueDetail({ empreintes, relance, onReessayer, sections, projectId, def, etat, revision, readOnly, catalogue, base, onProduit, onCommandes, feuilles, externes }: { empreintes: Empreintes; relance: number; onReessayer: () => void; sections: Sections; projectId: string; def: Definition; etat: ModeleAtelier; revision: number; readOnly: boolean; catalogue: DocumentDescriptor[] | undefined; base: string; onProduit: (genre: string) => void; onCommandes: (c: Commande[], label: string, apres?: Choix) => Promise<void>; feuilles: Definition[]; externes?: readonly TraitsExternes[] }) {
  const p = paramsDeDefinition(def);
  // B8.2e : empreinte calculée hors du fil principal ; la génération attend celle du modèle affiché.
  const empreinte = empreintes.courantes?.vues[def.id] ?? null;
  // La clé porte l'empreinte des traits externes : des traits relus régénèrent l'aperçu (avant B8.2c : seule leur présence).
  const dessinExterne = useMemo(() => cleExternes(externes), [externes]);
  const generation = useGeneration<VueGeneree>(
    empreinte !== null ? `${def.id}:${empreinte}:${dessinExterne}` : null,
    () => genererVueHorsFil(etat, p, def.id, empreinte!, externes ? { externes } : {}, { projetId: projectId, canal: CANAL_VUE }),
    empreintes.enCours,
    relance,
  );
  const { valeur, enCours } = generation;
  const erreurGeneration = generation.erreur ?? empreintes.erreur;
  // Après un échec, la dernière vue reste affichée telle quelle ; réglages, annotations et comparaison attendent une vue à jour.
  const vue = erreurGeneration === null ? valeur : null;
  const aJour = useMemo(() => (vue && !enCours ? svgVue(vue, revision) : null), [vue, enCours, revision]);
  const [svg, setSvg] = useState(aJour);
  if (aJour !== null && aJour !== svg) setSvg(aJour);
  const apercu = useRef<HTMLDivElement>(null);
  const f = fraicheur(catalogue, `atelier-vue-${def.id}-`, empreinte, revision, !!empreintes.erreur);
  const [form, setForm] = useState(() => ({
    titre: p.titre,
    echelle: String(p.echelle),
    niveauId: p.niveauId ?? "",
    hauteurCoupe: p.hauteurCoupe ? fmt(p.hauteurCoupe.value) : "",
    ligneA: ecrirePoint(p.ligneA),
    ligneB: ecrirePoint(p.ligneB),
    profondeur: p.profondeur ? fmt(p.profondeur.value) : "",
    orientation: p.orientation ?? "sud",
    cadreMin: ecrirePoint(p.cadreMin),
    cadreMax: ecrirePoint(p.cadreMax),
    lignesCachees: p.lignesCachees,
    phases: p.phases,
    calquesMasques: p.calquesMasques ?? [],
    azimut: p.azimut ? fmt(p.azimut.value) : "",
    inclinaison: p.inclinaison ? fmt(p.inclinaison.value) : "",
  }));
  const [local, setLocal] = useState<string | null>(null);
  const appliquer = () => {
    setLocal(null);
    const params: Record<string, unknown> = { titre: form.titre, echelle: nombre(form.echelle) ?? p.echelle, lignesCachees: form.lignesCachees, phases: form.phases, calquesMasques: form.calquesMasques };
    if (p.type === "plan" || p.type === "detail") {
      params["niveauId"] = form.niveauId;
      const h = nombre(form.hauteurCoupe);
      params["hauteurCoupe"] = h === null ? null : { value: h, unit: "m" };
    }
    if (p.type === "coupe") {
      const a = lirePoint(form.ligneA);
      const b = lirePoint(form.ligneB);
      if (!a || !b) return setLocal("Trace de coupe : saisissez « x ; y » en mètres pour chaque extrémité.");
      params["ligneA"] = a;
      params["ligneB"] = b;
      const pr = nombre(form.profondeur);
      params["profondeur"] = pr === null ? null : { value: pr, unit: "m" };
    }
    if (p.type === "facade") params["orientation"] = form.orientation;
    if (p.type === "axonometrie") {
      const az = nombre(form.azimut);
      const inc = nombre(form.inclinaison);
      if (az === null || inc === null) return setLocal("Axonométrie : azimut et inclinaison en degrés.");
      params["azimut"] = { value: az, unit: "deg" };
      params["inclinaison"] = { value: inc, unit: "deg" };
    }
    if (p.type === "detail") {
      const a = lirePoint(form.cadreMin);
      const b = lirePoint(form.cadreMax);
      if (!a || !b) return setLocal("Cadre du détail : saisissez « x ; y » en mètres pour chaque coin.");
      params["cadreMin"] = a;
      params["cadreMax"] = b;
    }
    void onCommandes([{ type: "vue.modifier", params: { id: def.id, params } }], `Vue modifiée : ${form.titre}`);
  };
  const surFeuilles = feuilles.filter((fe) => (fe.params as unknown as ParamsFeuille).vues.some((v) => v.vueId === def.id));
  const supprimer = () => {
    if (surFeuilles.length && !window.confirm(surFeuilles.length < 2 ? "Cette vue est placée sur 1 feuille : la retirer de cette feuille et la supprimer ?" : `Cette vue est placée sur ${surFeuilles.length} feuilles : la retirer de ces feuilles et la supprimer ?`)) return;
    void onCommandes([{ type: "vue.supprimer", params: { id: def.id, retirerDesFeuilles: surFeuilles.length > 0 } }], `Vue supprimée : ${p.titre}`, null);
  };
  return (
    <div className="docs-detail" data-detail="vue">
      <header className="docs-entete">
        <div>
          <h2>{p.titre}</h2>
          <p className={`docs-fraicheur-texte fr-${f.etat}`} data-fraicheur={f.etat}>{f.texte}</p>
          <p className="docs-meta">Révision du modèle {revision}{vue ? ` · ${compte(vue.objets.length, "objet lu", "objets lus")}` : ""}</p>
          <ReferencesTechniques empreinte={empreinte} sections={sections} />
        </div>
        <Telechargements href={(fo) => `${base}/vues/${encodeURIComponent(def.id)}.${fo}`} formats={["pdf", "dxf", "svg"]} onProduit={(fo) => onProduit(`atelier-vue-${def.id}-${fo}`)} readOnly={readOnly} />
      </header>
      {!enCours && erreurGeneration && <ErreurGeneration message={erreurGeneration} impossible="Cette vue n'a pas pu être générée." portee="apercu" apercu={apercu} onReessayer={onReessayer} />}
      <div ref={apercu} tabIndex={-1} className="docs-apercu" aria-busy={enCours} aria-label={`Aperçu : ${p.titre}`}>
        {enCours && <p role="status" className="docs-generation">Génération de la vue…</p>}
        {!enCours && svg !== null && <div className="docs-svg" dangerouslySetInnerHTML={{ __html: svg }} />}
      </div>
      <ComparaisonVue relance={relance} onReessayer={onReessayer} projectId={projectId} p={p} defId={def.id} vue={enCours ? null : vue} revision={revision} />
      {vue && vue.avertissements.length > 0 && (
        <ul className="docs-avertissements" aria-label="Conventions et limites de la vue">
          {vue.avertissements.map((a) => <li key={a}>{a}</li>)}
        </ul>
      )}
      <AnnotationsVue sections={sections} defId={def.id} p={p} vue={vue} readOnly={readOnly} onCommandes={onCommandes} />
      <form className="docs-reglages" onSubmit={(e) => { e.preventDefault(); appliquer(); }}>
        <SectionDocs id="reglages" titre="Réglages de la vue" resume={resumeReglages(p, etat)} sections={sections}>
        <fieldset disabled={readOnly} aria-label="Réglages de la vue">
          <label>Titre<input value={form.titre} onChange={(e) => setForm({ ...form, titre: e.target.value })} /></label>
          <label>Échelle 1:
            <select value={form.echelle} onChange={(e) => setForm({ ...form, echelle: e.target.value })}>
              {ECHELLES.map((n) => <option key={n} value={String(n)}>{n}</option>)}
            </select>
          </label>
          {(p.type === "plan" || p.type === "detail") && (
            <>
              <label>Niveau
                <select value={form.niveauId} onChange={(e) => setForm({ ...form, niveauId: e.target.value })}>
                  {niveauxOrdonnes(etat).map((n) => <option key={n.id} value={n.id}>{n.nom}</option>)}
                </select>
              </label>
              <label>Hauteur de coupe (m)<input inputMode="decimal" placeholder="1,00 (par défaut)" value={form.hauteurCoupe} onChange={(e) => setForm({ ...form, hauteurCoupe: e.target.value })} /></label>
            </>
          )}
          {p.type === "coupe" && (
            <>
              <label>Trace, début (x ; y)<input value={form.ligneA} onChange={(e) => setForm({ ...form, ligneA: e.target.value })} /></label>
              <label>Trace, fin (x ; y)<input value={form.ligneB} onChange={(e) => setForm({ ...form, ligneB: e.target.value })} /></label>
              <label>Profondeur vue (m)<input inputMode="decimal" placeholder="sans limite" value={form.profondeur} onChange={(e) => setForm({ ...form, profondeur: e.target.value })} /></label>
              <p className="docs-note">On regarde vers la gauche de la trace (du début vers la fin).</p>
            </>
          )}
          {p.type === "facade" && (
            <label>Façade
              <select value={form.orientation} onChange={(e) => setForm({ ...form, orientation: e.target.value as Orientation })}>
                {ORIENTATIONS.map((o) => <option key={o} value={o}>{ORIENTATION_LIBELLE[o]}</option>)}
              </select>
            </label>
          )}
          {p.type === "detail" && (
            <>
              <label>Cadre, coin bas gauche (x ; y)<input value={form.cadreMin} onChange={(e) => setForm({ ...form, cadreMin: e.target.value })} /></label>
              <label>Cadre, coin haut droit (x ; y)<input value={form.cadreMax} onChange={(e) => setForm({ ...form, cadreMax: e.target.value })} /></label>
            </>
          )}
          {p.type === "axonometrie" && (
            <>
              <label>Azimut (°, depuis l'axe x, sens direct)<input value={form.azimut} inputMode="decimal" onChange={(e) => setForm({ ...form, azimut: e.target.value })} data-axo="azimut" /></label>
              <label>Inclinaison (°, au-dessus de l'horizontale)<input value={form.inclinaison} inputMode="decimal" onChange={(e) => setForm({ ...form, inclinaison: e.target.value })} data-axo="inclinaison" /></label>
            </>
          )}
          {(p.type === "coupe" || p.type === "facade" || p.type === "axonometrie") && (
            <label className="docs-case"><input type="checkbox" checked={form.lignesCachees} onChange={(e) => setForm({ ...form, lignesCachees: e.target.checked })} /> Lignes cachées en tirets</label>
          )}
          <fieldset className="docs-phases">
            <legend>Phases dessinées</legend>
            <label className="docs-case"><input type="checkbox" checked={form.phases === null} onChange={(e) => setForm({ ...form, phases: e.target.checked ? null : [...PHASES, "sans-phase"] })} /> Toutes</label>
            {form.phases !== null && ([...PHASES, "sans-phase"] as FiltrePhase[]).map((ph) => (
              <label key={ph} className="docs-case">
                <input type="checkbox" checked={form.phases!.includes(ph)} onChange={(e) => setForm({ ...form, phases: e.target.checked ? [...form.phases!, ph] : form.phases!.filter((x) => x !== ph) })} /> {PHASE_LIBELLE[ph]}
              </label>
            ))}
          </fieldset>
          {Object.keys(etat.calques).length > 0 && (
            <fieldset className="docs-phases" data-calques-vue>
              <legend>Calques masqués dans cette vue</legend>
              {Object.values(etat.calques).sort((a, b) => a.ordre - b.ordre).map((c) => (
                <label key={c.id} className="docs-case">
                  <input type="checkbox" data-calque-vue={c.id} checked={form.calquesMasques.includes(c.id)} disabled={!c.visible} onChange={(e) => setForm({ ...form, calquesMasques: e.target.checked ? [...form.calquesMasques, c.id] : form.calquesMasques.filter((x) => x !== c.id) })} /> {c.nom}{!c.visible ? " (masqué dans le projet)" : ""}
                </label>
              ))}
            </fieldset>
          )}
          {local && <p className="docs-erreur" role="alert">{local}</p>}
          <div className="docs-actions">
            <button type="submit" className="docs-principal">Appliquer</button>
            <button type="button" onClick={supprimer}>Supprimer la vue</button>
          </div>
        </fieldset>
        </SectionDocs>
      </form>
    </div>
  );
}

// --- Feuille -------------------------------------------------------------------------------------------------------

function FeuilleDetail({ empreintes, relance, onReessayer, sections, projectId, def, etat, revision, readOnly, projet, catalogue, base, onProduit, onCommandes, vues, externes }: { empreintes: Empreintes; relance: number; onReessayer: () => void; sections: Sections; projectId: string; def: Definition; etat: ModeleAtelier; revision: number; readOnly: boolean; projet: { nom: string; code: string }; catalogue: DocumentDescriptor[] | undefined; base: string; onProduit: (genre: string) => void; onCommandes: (c: Commande[], label: string, apres?: Choix) => Promise<void>; vues: Definition[]; externes?: readonly TraitsExternes[] }) {
  const p = def.params as unknown as ParamsFeuille;
  const empreinte = empreintes.courantes?.feuilles[def.id] ?? null;
  const dessinExterne = useMemo(() => cleExternes(externes), [externes]);
  // La révision ne change que le cartouche : elle est confirmée par le serveur après chaque geste, sur un dessin identique.
  const cleDessin = empreinte !== null ? `${def.id}:${empreinte}:${dessinExterne}` : null;
  const generation = useGeneration<FeuilleComposee>(
    cleDessin !== null ? `${cleDessin}:${revision}` : null,
    () => composerFeuilleHorsFil(etat, p, revision, projet, def.id, empreinte!, externes ? { externes } : {}, { projetId: projectId, canal: CANAL_FEUILLE }),
    empreintes.enCours,
    relance,
  );
  const { valeur: feuille, cleValeur, enCours } = generation;
  const erreurGeneration = generation.erreur ?? empreintes.erreur;
  // Le message ne paraît que si le dessin change ; tant que l'empreinte se calcule, on ne le sait pas encore.
  const dessinChange = enCours && (cleDessin !== null ? !cleValeur?.startsWith(`${cleDessin}:`) : !feuille);
  // Aperçu à l'écran : les cellules nommées par l'auteur y portent translate="no" ; les fichiers restent inchangés.
  const apercu = useRef<HTMLDivElement>(null);
  const svg = useMemo(() => (feuille ? svgFeuille(feuille, { apercu: true }) : ""), [feuille]);
  const f = fraicheur(catalogue, `atelier-feuille-${def.id}-`, empreinte, revision, !!empreintes.erreur);
  const [form, setForm] = useState(() => ({ titre: p.titre, numero: p.numero, format: p.format, orientation: p.orientation, jeu: p.jeu ?? "", indice: p.indice ?? "", auteur: p.auteur ?? "", date: p.date ?? "" }));
  const [local, setLocal] = useState<string | null>(null);
  // Les places libres se calculent sur la composition de la feuille telle qu'elle est enregistrée, jamais sur une composition en retard.
  const placementPossible = !erreurGeneration && feuille !== null && cleDessin !== null && compositionAJour(cleDessin, cleValeur);
  const placees = new Set(p.vues.map((v) => v.vueId));
  const disponibles = vues.filter((v) => !placees.has(v.id));
  const [aPlacer, setAPlacer] = useState("");
  const placer = async () => {
    setLocal(null);
    const d = etat.definitions[aPlacer];
    if (!d) return;
    const pd = paramsDeDefinition(d);
    // Sans canal : la taille d'une vue à placer n'écarte jamais l'aperçu affiché. Une panne est dite, rien n'est placé.
    // Geste de la personne : il relance aussi une génération devenue indisponible.
    relancerGeneration();
    let vuePlacee: VueGeneree;
    try {
      // B8.2e : l'empreinte de la vue vient du calcul hors fil (mémorisé par modèle), jamais d'un hachage ici.
      const e = (await empreintesDocumentsHorsFil(etat, projet, { projetId: projectId })).vues[d.id];
      if (e === undefined) return;
      vuePlacee = await genererVueHorsFil(etat, pd, d.id, e, {}, { projetId: projectId });
    } catch (e) {
      return setLocal(messageGeneration(e));
    }
    const taille = tailleDessinMm(vuePlacee);
    const occupees = (feuille?.vues ?? []).map((v) => ({ x0: v.cadre.x0 - 4, y0: v.cadre.y0 - 12, x1: v.cadre.x1 + 4, y1: v.cadre.y1 + 4 }));
    const pos = positionLibre(p, occupees, taille);
    if (!pos) return setLocal(`« ${d.nom} » ne tient pas sur cette feuille à son échelle : changez d'échelle ou de format.`);
    void onCommandes([{ type: "feuille.placer", params: { id: def.id, vueId: d.id, x: pos.x, y: pos.y } }], `Vue placée sur la feuille ${p.numero}`);
    setAPlacer("");
  };
  const tableauxDisponibles = (Object.keys(TABLEAUX) as TypeTableau[]).filter((t) => !(p.tableaux ?? []).some((x) => x.type === t));
  const [tableauAPlacer, setTableauAPlacer] = useState("");
  const placerTableau = () => {
    setLocal(null);
    const type = tableauAPlacer as TypeTableau;
    if (!type) return;
    const z = zoneUtile(p);
    const t = genererTableau(etat, type);
    const g = grilleTableau(t, z.y1 - z.y0);
    // Les sous-sections (LOD-4c) sont dessinées sous le tableau : 3 mm d'écart, titre, en-tête et lignes.
    const sous = (t.sousSections ?? []).map((s) => grilleTableau(s, z.y1 - z.y0));
    const taille = {
      largeur: Math.max(g.largeur, ...sous.map((s) => s.largeur)),
      hauteur: (g.lignes.length + 1) * g.hauteurLigne + 8 + sous.reduce((h, s) => h + 3 + 6 + (s.lignes.length + 1) * s.hauteurLigne, 0),
    };
    const occupees = [...(feuille?.vues ?? []).map((v) => ({ x0: v.cadre.x0 - 4, y0: v.cadre.y0 - 12, x1: v.cadre.x1 + 4, y1: v.cadre.y1 + 4 })), ...(feuille?.tableaux ?? []).map((t) => ({ x0: t.cadre.x0 - 4, y0: t.cadre.y0 - 4, x1: t.cadre.x1 + 4, y1: t.cadre.y1 + 4 }))];
    const pos = positionLibre(p, occupees, taille);
    // Centre renvoyé par positionLibre → coin haut gauche ; à défaut, en haut à gauche (lignes en trop signalées).
    const x = pos ? Math.round(pos.x - taille.largeur / 2) : z.x0 + 6;
    const y = pos ? Math.round(pos.y + taille.hauteur / 2 - 2) : z.y1 - 6;
    void onCommandes([{ type: "feuille.placerTableau", params: { id: def.id, type, x: Math.max(z.x0, x), y: Math.min(z.y1, y) } }], `${TABLEAUX[type]} placé sur la feuille ${p.numero}`);
    setTableauAPlacer("");
  };
  return (
    <div className="docs-detail" data-detail="feuille">
      <header className="docs-entete">
        <div>
          <h2>{p.numero} · {p.titre}</h2>
          <p className={`docs-fraicheur-texte fr-${f.etat}`} data-fraicheur={f.etat}>{f.texte}</p>
          <p className="docs-meta">{FORMATS[p.format].largeur} × {FORMATS[p.format].hauteur} mm</p>
          <ReferencesTechniques empreinte={empreinte} sections={sections} />
        </div>
        <Telechargements href={(fo) => `${base}/feuilles/${encodeURIComponent(def.id)}.${fo}`} formats={["pdf", "dxf", "svg"]} onProduit={(fo) => onProduit(`atelier-feuille-${def.id}-${fo}`)} readOnly={readOnly} />
      </header>
      {/* Hors de l'aperçu occupé et toujours présent : un lecteur d'écran lit le changement de texte sans attendre. */}
      <p role="status" className="sr-only">{dessinChange ? "Composition de la feuille…" : ""}</p>
      {!enCours && erreurGeneration && <ErreurGeneration message={erreurGeneration} impossible="Cette feuille n'a pas pu être recomposée." portee="apercu" apercu={apercu} onReessayer={onReessayer} />}
      <div ref={apercu} tabIndex={-1} className="docs-apercu docs-apercu-feuille" aria-busy={enCours} aria-label={`Aperçu de la feuille ${p.numero}`}>
        {dessinChange && <p aria-hidden="true" className="docs-generation">Composition de la feuille…</p>}
        {/* La feuille précédente reste en place, saisissable, jusqu'à la suivante : un glissement en cours n'est pas coupé. */}
        {feuille && (
          <FeuilleInteractive
            feuille={feuille}
            courants={p}
            svg={svg}
            readOnly={readOnly}
            onDeplacer={(c, x, y) => {
              // Retiré depuis la composition affichée : le déplacer le replacerait.
              if (!("vueId" in c ? p.vues.some((v) => v.vueId === c.vueId) : (p.tableaux ?? []).some((t) => t.type === c.tableau))) return;
              void onCommandes(
                "vueId" in c ? [{ type: "feuille.placer", params: { id: def.id, vueId: c.vueId, x, y } }] : [{ type: "feuille.placerTableau", params: { id: def.id, type: c.tableau, x, y } }],
                "vueId" in c ? `Vue déplacée sur la feuille ${p.numero}` : `Tableau déplacé sur la feuille ${p.numero}`,
              );
            }}
          />
        )}
      </div>
      {feuille && feuille.avertissements.length > 0 && (
        <ul className="docs-avertissements">
          {feuille.avertissements.map((a) => <li key={a}>{a}</li>)}
        </ul>
      )}
      <section className="docs-placements" aria-label="Vues placées">
        <h3>Vues placées</h3>
        {p.vues.length === 0 && <p className="docs-vide">Aucune vue sur cette feuille.</p>}
        <ul>
          {p.vues.map((v) => (
            <li key={v.vueId}>
              <span>{etat.definitions[v.vueId]?.nom ?? v.vueId}</span>
              {readOnly ? (
                <span className="docs-meta">centre {fmt(v.x)} ; {fmt(v.y)} mm</span>
              ) : (
                <CentreVue x={v.x} y={v.y} vueId={v.vueId} libelle={etat.definitions[v.vueId]?.nom ?? v.vueId} onValider={(x, y) => void onCommandes([{ type: "feuille.placer", params: { id: def.id, vueId: v.vueId, x, y } }], `Vue déplacée sur la feuille ${p.numero}`)} />
              )}
              {!readOnly && <button type="button" onClick={() => void onCommandes([{ type: "feuille.retirer", params: { id: def.id, vueId: v.vueId } }], `Vue retirée de la feuille ${p.numero}`)}>Retirer</button>}
            </li>
          ))}
        </ul>
        {!readOnly && disponibles.length > 0 && (
          <div className="docs-placer">
            <label>Placer une vue
              <select value={aPlacer} onChange={(e) => setAPlacer(e.target.value)} data-placer="vue">
                <option value="">— choisir —</option>
                {disponibles.map((v) => <option key={v.id} value={v.id}>{v.nom}</option>)}
              </select>
            </label>
            <button type="button" disabled={!aPlacer || !placementPossible} onClick={() => void placer()} data-placer="ok">Placer</button>
          </div>
        )}
        {local && <p className="docs-erreur" role="alert">{local}</p>}
      </section>
      <section className="docs-placements" aria-label="Nomenclatures placées">
        <h3>Nomenclatures</h3>
        {!(p.tableaux ?? []).length && <p className="docs-vide">Aucun tableau sur cette feuille.</p>}
        <ul>
          {(p.tableaux ?? []).map((t) => (
            <li key={t.type} data-tableau-place={t.type}>
              <span>{TABLEAUX[t.type]}</span>
              <span className="docs-meta">coin haut gauche {fmt(t.x)} ; {fmt(t.y)} mm{feuille?.tableaux.find((x) => x.type === t.type)?.omises ? ` · ${accord(feuille.tableaux.find((x) => x.type === t.type)!.omises, "ligne hors feuille", "lignes hors feuille")}` : ""}</span>
              {!readOnly && <button type="button" onClick={() => void onCommandes([{ type: "feuille.retirerTableau", params: { id: def.id, type: t.type } }], `Tableau retiré de la feuille ${p.numero}`)}>Retirer</button>}
            </li>
          ))}
        </ul>
        {!readOnly && tableauxDisponibles.length > 0 && (
          <div className="docs-placer">
            <label>Placer un tableau
              <select value={tableauAPlacer} onChange={(e) => setTableauAPlacer(e.target.value)} data-placer="tableau">
                <option value="">— choisir —</option>
                {tableauxDisponibles.map((t) => <option key={t} value={t}>{TABLEAUX[t]}</option>)}
              </select>
            </label>
            <button type="button" disabled={!tableauAPlacer || !placementPossible} onClick={placerTableau} data-placer="tableau-ok">Placer</button>
          </div>
        )}
      </section>
      <form className="docs-reglages" onSubmit={(e) => { e.preventDefault(); void onCommandes([{ type: "feuille.modifier", params: { id: def.id, params: { ...form, jeu: form.jeu || null, indice: form.indice || null, auteur: form.auteur || null, date: form.date || null } } }], `Feuille ${form.numero} modifiée`); }}>
        <fieldset disabled={readOnly}>
          <legend>Cartouche et format</legend>
          <label>Titre<input value={form.titre} onChange={(e) => setForm({ ...form, titre: e.target.value })} /></label>
          <label>Numéro<input value={form.numero} onChange={(e) => setForm({ ...form, numero: e.target.value })} /></label>
          <label>Format
            <select value={form.format} onChange={(e) => setForm({ ...form, format: e.target.value as FormatFeuille })}>
              {(Object.keys(FORMATS) as FormatFeuille[]).map((k) => <option key={k} value={k}>{k}</option>)}
            </select>
          </label>
          <label>Orientation
            <select value={form.orientation} onChange={(e) => setForm({ ...form, orientation: e.target.value as ParamsFeuille["orientation"] })}>
              <option value="paysage">Paysage</option>
              <option value="portrait">Portrait</option>
            </select>
          </label>
          <label>Jeu<input value={form.jeu} placeholder="ex. Esquisse, Permis" onChange={(e) => setForm({ ...form, jeu: e.target.value })} /></label>
          <label>Indice<input value={form.indice} onChange={(e) => setForm({ ...form, indice: e.target.value })} /></label>
          <label>Auteur<input value={form.auteur} onChange={(e) => setForm({ ...form, auteur: e.target.value })} /></label>
          <label>Date (saisie)<input value={form.date} placeholder="non renseignée" onChange={(e) => setForm({ ...form, date: e.target.value })} /></label>
          <HistoriqueIndices historique={p.historique ?? []} readOnly={readOnly} onChanger={(historique) => void onCommandes([{ type: "feuille.modifier", params: { id: def.id, params: { historique } } }], `Feuille ${p.numero} : historique des indices`)} />
          <div className="docs-actions">
            <button type="submit" className="docs-principal">Appliquer</button>
            <button type="button" onClick={() => window.confirm(`Supprimer la feuille ${p.numero} ? Les vues restent dans le modèle.`) && void onCommandes([{ type: "feuille.supprimer", params: { id: def.id } }], `Feuille ${p.numero} supprimée`, null)}>Supprimer la feuille</button>
          </div>
        </fieldset>
      </form>
    </div>
  );
}

/** Historique des indices de la feuille (D-061) : lignes saisies, dessinées au-dessus du cartouche. */
function HistoriqueIndices({ historique, readOnly, onChanger }: { historique: NonNullable<ParamsFeuille["historique"]>; readOnly: boolean; onChanger: (h: NonNullable<ParamsFeuille["historique"]>) => void }) {
  const [ligne, setLigne] = useState({ indice: "", date: "", objet: "" });
  return (
    <fieldset className="docs-historique" data-historique-indices={historique.length}>
      <legend>Historique des indices</legend>
      {historique.length > 0 && (
        <ol>
          {historique.map((h, i) => (
            <li key={`${h.indice}-${i}`}>
              <strong>{h.indice}</strong> · {h.date ?? "date non renseignée"} · {h.objet}
              {!readOnly && <button type="button" className="lien" onClick={() => onChanger(historique.filter((_, k) => k !== i))}>Retirer</button>}
            </li>
          ))}
        </ol>
      )}
      {!readOnly && historique.length < 10 && (
        <span className="docs-ligne">
          <input aria-label="Indice" placeholder="Indice" value={ligne.indice} maxLength={10} onChange={(e) => setLigne({ ...ligne, indice: e.target.value })} data-histo="indice" />
          <input aria-label="Date" placeholder="Date" value={ligne.date} maxLength={30} onChange={(e) => setLigne({ ...ligne, date: e.target.value })} data-histo="date" />
          <input aria-label="Objet de la modification" placeholder="Objet de la modification" value={ligne.objet} maxLength={80} onChange={(e) => setLigne({ ...ligne, objet: e.target.value })} data-histo="objet" />
          <button type="button" disabled={!ligne.indice.trim() || !ligne.objet.trim()} data-histo="ajouter" onClick={() => { onChanger([...historique, { indice: ligne.indice.trim(), date: ligne.date.trim() || null, objet: ligne.objet.trim() }]); setLigne({ indice: "", date: "", objet: "" }); }}>
            Ajouter l'indice
          </button>
        </span>
      )}
    </fieldset>
  );
}

/**
 * Annotations propres à la vue (coupes et façades surtout) : textes et cotes dans le repère du dessin, en mètres
 * (abscisse le long de la vue, ordonnée = altitude pour une coupe ou une façade). Rien n'est ajouté au modèle 3D.
 */
function AnnotationsVue({ sections, defId, p, vue, readOnly, onCommandes }: { sections: Sections; defId: string; p: ParamsVue; vue: VueGeneree | null; readOnly: boolean; onCommandes: (c: Commande[], label: string, apres?: Choix) => Promise<void> }) {
  const [type, setType] = useState<"texte" | "cote">("texte");
  const [champs, setChamps] = useState({ position: "", texte: "", a: "", b: "", decalage: "0,5" });
  const [erreur, setErreur] = useState<string | null>(null);
  const annotations = p.annotations ?? [];
  const b = vue?.bornes;
  const ajouter = () => {
    setErreur(null);
    let annotation: Record<string, unknown>;
    if (type === "texte") {
      const pos = lirePoint(champs.position);
      if (!pos || !champs.texte.trim()) return setErreur("Texte : saisissez la position « x ; y » (m) et le texte.");
      annotation = { type, position: { x: pos.x, y: pos.y }, texte: champs.texte.trim() };
    } else {
      const a = lirePoint(champs.a);
      const bb = lirePoint(champs.b);
      const d = nombre(champs.decalage);
      if (!a || !bb) return setErreur("Cote : saisissez les deux points « x ; y » (m).");
      annotation = { type, a: { x: a.x, y: a.y }, b: { x: bb.x, y: bb.y }, decalage: d ?? 0.5 };
    }
    void onCommandes([{ type: "vue.annoter", params: { id: defId, annotation } }], type === "texte" ? `Texte ajouté à la vue ${p.titre}` : `Cote ajoutée à la vue ${p.titre}`);
    setChamps({ ...champs, position: "", texte: "", a: "", b: "" });
  };
  return (
    <section className="docs-placements docs-annotations" aria-label="Annotations de la vue">
      <SectionDocs id="annotations" titre="Annotations de la vue" resume={annotations.length ? compte(annotations.length, "annotation") : "Aucune annotation"} sections={sections}>
      <p className="docs-note">
        Repère du dessin, en mètres{p.type === "coupe" || p.type === "facade" ? " : abscisse le long de la vue, ordonnée = altitude" : " : repère local du projet"}
        {b ? ` · étendue x ${fmt(b.min.x)} → ${fmt(b.max.x)}, y ${fmt(b.min.y)} → ${fmt(b.max.y)}` : ""}.
      </p>
      {annotations.length === 0 && <p className="docs-vide">Aucune annotation propre à cette vue.</p>}
      <ul>
        {annotations.map((an) => (
          <li key={an.id} data-annotation={an.type}>
            <span>{an.type === "texte" ? `Texte « ${an.texte} »` : `Cote ${fmt(Math.hypot(an.b.x - an.a.x, an.b.y - an.a.y))} m`}</span>
            <span className="docs-meta">{an.type === "texte" ? `${fmt(an.position.x)} ; ${fmt(an.position.y)}` : `${fmt(an.a.x)} ; ${fmt(an.a.y)} → ${fmt(an.b.x)} ; ${fmt(an.b.y)}`}</span>
            {!readOnly && <button type="button" onClick={() => void onCommandes([{ type: "vue.retirerAnnotation", params: { id: defId, annotationId: an.id } }], `Annotation retirée de la vue ${p.titre}`)}>Retirer</button>}
          </li>
        ))}
      </ul>
      {!readOnly && (
        <form className="docs-annoter" onSubmit={(e) => { e.preventDefault(); ajouter(); }}>
          <label>Ajouter
            <select value={type} onChange={(e) => setType(e.target.value as "texte" | "cote")} data-annoter="type">
              <option value="texte">un texte</option>
              <option value="cote">une cote</option>
            </select>
          </label>
          {type === "texte" ? (
            <>
              <label>Position (x ; y)<input value={champs.position} onChange={(e) => setChamps({ ...champs, position: e.target.value })} data-annoter="position" /></label>
              <label>Texte<input value={champs.texte} maxLength={200} onChange={(e) => setChamps({ ...champs, texte: e.target.value })} data-annoter="texte" /></label>
            </>
          ) : (
            <>
              <label>Premier point (x ; y)<input value={champs.a} onChange={(e) => setChamps({ ...champs, a: e.target.value })} data-annoter="a" /></label>
              <label>Second point (x ; y)<input value={champs.b} onChange={(e) => setChamps({ ...champs, b: e.target.value })} data-annoter="b" /></label>
              <label>Décalage (m)<input value={champs.decalage} inputMode="decimal" onChange={(e) => setChamps({ ...champs, decalage: e.target.value })} /></label>
            </>
          )}
          <button type="submit" data-annoter="ok">Ajouter</button>
          {erreur && <p className="docs-erreur" role="alert">{erreur}</p>}
        </form>
      )}
      </SectionDocs>
    </section>
  );
}

/**
 * Aperçu de feuille dont les vues se déplacent à la souris ou au doigt (cadre de la vue saisi, relâché = un lot
 * `feuille.placer`). Les coordonnées viennent de la matrice écran du SVG : 1 unité = 1 mm, y de la feuille vers le haut.
 */
type Cible = { vueId: string } | { tableau: TypeTableau };

function FeuilleInteractive({ feuille, courants, svg, readOnly, onDeplacer }: { feuille: FeuilleComposee; courants: ParamsFeuille; svg: string; readOnly: boolean; onDeplacer: (cible: Cible, x: number, y: number) => void }) {
  const hote = useRef<HTMLDivElement | null>(null);
  const glisse = useRef<{ cible: Cible; depart: { x: number; y: number }; centre: { x: number; y: number }; bouge: boolean; dx: number; dy: number; touche: boolean } | null>(null);
  const focus = useRef<Cible | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  // Poignées : un rectangle transparent par vue placée, ajouté au SVG produit (le fichier exporté n'en a pas).
  const avecPoignees = useMemo(() => {
    if (readOnly) return svg;
    const sur = (t: string) => t.replace(/[<>"&]/g, "");
    const rect = (attrs: string, c: { x0: number; y0: number; x1: number; y1: number }, libelle: string) =>
      `<rect class="feuille-poignee" ${attrs} x="${c.x0}" y="${feuille.hauteur - c.y1}" width="${c.x1 - c.x0}" height="${c.y1 - c.y0}" tabindex="0" role="button" aria-label="${sur(libelle)}"/>`;
    const aire = (c: { x0: number; y0: number; x1: number; y1: number }) => (c.x1 - c.x0) * (c.y1 - c.y0);
    // Les plus petites par-dessus : une vue posée sur une plus grande reste saisissable.
    const poignees = [
      ...feuille.vues.map((v, i) => ({ c: v.cadre, html: rect(`data-poignee="v${i}" data-poignee-vue="${sur(v.vueId)}"`, v.cadre, `Déplacer la vue ${v.titre}`) })),
      ...feuille.tableaux.map((t, i) => ({ c: t.cadre, html: rect(`data-poignee="t${i}" data-tableau="${t.type}"`, t.cadre, `Déplacer le tableau ${t.titre}`) })),
    ]
      .sort((a, b) => aire(b.c) - aire(a.c))
      .map((x) => x.html)
      .join("");
    return svg.replace("</svg>", `<g class="feuille-poignees">${poignees}</g></svg>`);
  }, [svg, feuille, readOnly]);
  // Objet stable : React réécrit le contenu dès que l'objet change, même à texte égal, et remplacerait la poignée tenue.
  const contenu = useMemo(() => ({ __html: avecPoignees }), [avecPoignees]);
  const versFeuille = (e: { clientX: number; clientY: number }) => {
    const el = hote.current?.querySelector("svg");
    const m = el?.getScreenCTM();
    if (!el || !m) return null;
    const q = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    return { x: q.x, y: q.y };
  };
  const zone = zoneUtile(feuille.params);
  const borner = (x: number, y: number) => ({ x: Math.round(Math.min(zone.x1, Math.max(zone.x0, x))), y: Math.round(Math.min(zone.y1, Math.max(zone.y0, y))) });
  const cibleDe = (el: Element | null): Cible | null => {
    const vueId = el?.getAttribute("data-poignee-vue");
    const tableau = el?.getAttribute("data-tableau");
    return vueId ? { vueId } : tableau ? { tableau: tableau as TypeTableau } : null;
  };
  /** Position d'une cible (vue : centre ; tableau : coin haut gauche), `null` si elle n'est plus sur la feuille. */
  const position = (params: ParamsFeuille, c: Cible): { x: number; y: number } | null => ("vueId" in c ? params.vues.find((v) => v.vueId === c.vueId) : (params.tableaux ?? []).find((t) => t.type === c.tableau)) ?? null;
  const memeCible = (a: Cible, b: Cible) => JSON.stringify(a) === JSON.stringify(b);
  /**
   * Chaque poignée est à la position courante du modèle, en avance sur le dessin affiché tant que la feuille se
   * recompose ; la poignée tenue porte en plus le décalage du geste.
   */
  const placerPoignees = () => {
    const g = glisse.current;
    for (const el of hote.current?.querySelectorAll<SVGRectElement>("[data-poignee]") ?? []) {
      const c = cibleDe(el);
      const la = c && position(courants, c);
      const dessine = c && position(feuille.params, c);
      if (!c || !la || !dessine) continue;
      const tenue = g && memeCible(g.cible, c) ? g : null;
      const dx = la.x - dessine.x + (tenue?.dx ?? 0);
      const dy = dessine.y - la.y + (tenue?.dy ?? 0);
      if (dx || dy || tenue?.bouge) el.setAttribute("transform", `translate(${dx} ${dy})`);
      else el.removeAttribute("transform");
    }
  };
  useLayoutEffect(() => {
    const g = glisse.current;
    if (g) {
      const la = position(courants, g.cible);
      if (la) g.centre = la;
      else {
        // Retiré pendant le geste : il n'y a plus rien à déplacer.
        glisse.current = null;
        setInfo(null);
      }
    }
    placerPoignees();
    // Le dessin remplacé emporte le focus : il revient à la même poignée, pour enchaîner les flèches.
    const f = focus.current;
    if (f && document.activeElement === document.body) [...(hote.current?.querySelectorAll<SVGRectElement>("[data-poignee]") ?? [])].find((el) => memeCible(cibleDe(el)!, f))?.focus({ preventScroll: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [avecPoignees, courants]);
  const montrer = () => {
    const g = glisse.current;
    if (!g) return;
    placerPoignees();
    const c = borner(g.centre.x + g.dx, g.centre.y - g.dy);
    setInfo(`${"vueId" in g.cible ? "centre" : "coin haut gauche"} ${c.x} ; ${c.y} mm`);
  };
  /** Fin du geste : une seule commande, et seulement si la position change. */
  const poser = () => {
    const g = glisse.current;
    glisse.current = null;
    setInfo(null);
    if (!g) return;
    const c = borner(g.centre.x + g.dx, g.centre.y - g.dy);
    placerPoignees();
    if (g.bouge && (c.x !== Math.round(g.centre.x) || c.y !== Math.round(g.centre.y))) onDeplacer(g.cible, c.x, c.y);
  };
  const surAppui = (e: ReactPointerEvent<HTMLDivElement>) => {
    const cible = cibleDe((e.target as Element).closest?.("[data-poignee]") ?? null);
    if (!cible || readOnly) return;
    if (glisse.current?.touche) poser();
    const centre = position(courants, cible);
    const p = versFeuille(e);
    if (!centre || !p) return;
    e.preventDefault();
    (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
    glisse.current = { cible, depart: p, centre, bouge: false, dx: 0, dy: 0, touche: false };
  };
  const surMouvement = (e: ReactPointerEvent<HTMLDivElement>) => {
    const g = glisse.current;
    const p = g && !g.touche && versFeuille(e);
    if (!g || !p) return;
    g.dx = p.x - g.depart.x;
    g.dy = p.y - g.depart.y;
    g.bouge = g.bouge || Math.hypot(g.dx, g.dy) > 1;
    montrer();
  };
  const surRelache = (e: ReactPointerEvent<HTMLDivElement>) => {
    const g = glisse.current;
    if (!g || g.touche) return;
    const p = versFeuille(e);
    if (p) {
      g.dx = p.x - g.depart.x;
      g.dy = p.y - g.depart.y;
    } else g.bouge = false;
    poser();
  };
  /** Une flèche tenue avance la poignée ; la commande part au relâché : un seul pas d'annulation. */
  const surTouche = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (readOnly) return;
    const pas = e.shiftKey ? 1 : 5;
    const d = { ArrowLeft: [-pas, 0], ArrowRight: [pas, 0], ArrowUp: [0, pas], ArrowDown: [0, -pas] }[e.key];
    if (!d) return;
    const cible = cibleDe((e.target as Element).closest?.("[data-poignee]") ?? null);
    const centre = cible && position(courants, cible);
    if (!cible || !centre) return;
    e.preventDefault();
    if (glisse.current && !glisse.current.touche) return;
    const g = (glisse.current ??= { cible, depart: { x: 0, y: 0 }, centre, bouge: true, dx: 0, dy: 0, touche: true });
    const n = borner(g.centre.x + g.dx + d[0]!, g.centre.y - g.dy + d[1]!);
    g.dx = n.x - g.centre.x;
    g.dy = g.centre.y - n.y;
    montrer();
  };
  const surToucheRelachee = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (glisse.current?.touche && e.key.startsWith("Arrow")) poser();
  };
  const surFocus = (e: React.FocusEvent<HTMLDivElement>) => {
    focus.current = cibleDe(e.target);
  };
  const surPerteFocus = (e: React.FocusEvent<HTMLDivElement>) => {
    const el = e.target;
    // Focus perdu parce que le dessin est remplacé : l'élément n'est plus dans la page, le geste continue.
    queueMicrotask(() => {
      if (!el.isConnected) return;
      focus.current = cibleDe(document.activeElement);
      if (glisse.current?.touche) poser();
    });
  };
  return (
    <>
      <div ref={hote} className={`docs-svg${readOnly ? "" : " feuille-editable"}`} onPointerDown={surAppui} onPointerMove={surMouvement} onPointerUp={surRelache} onPointerCancel={surRelache} onKeyDown={surTouche} onKeyUp={surToucheRelachee} onFocus={surFocus} onBlur={surPerteFocus} dangerouslySetInnerHTML={contenu} />
      {!readOnly && <p className="docs-meta feuille-aide" role="status">{info ?? "Glissez une vue pour la déplacer (flèches : 5 mm, Maj + flèches : 1 mm)."}</p>}
    </>
  );
}

/** Centre d'une vue saisi au clavier (mm, depuis le coin bas gauche de la feuille). */
function CentreVue({ x, y, vueId, libelle, onValider }: { x: number; y: number; vueId: string; libelle: string; onValider: (x: number, y: number) => void }) {
  const [texte, setTexte] = useState(`${fmt(x)} ; ${fmt(y)}`);
  useEffect(() => setTexte(`${fmt(x)} ; ${fmt(y)}`), [x, y]);
  return (
    <form
      className="docs-centre"
      onSubmit={(e) => {
        e.preventDefault();
        const [a, b] = texte.split(";").map((t) => Number(t.trim().replace(",", ".")));
        if (Number.isFinite(a) && Number.isFinite(b)) onValider(a!, b!);
      }}
    >
      <label>
        <span className="sr-only">Centre de « {libelle} » (x ; y, mm)</span>
        <input value={texte} onChange={(e) => setTexte(e.target.value)} inputMode="decimal" size={12} data-centre-vue={vueId} />
      </label>
      <button type="submit">Placer</button>
    </form>
  );
}

// --- Tableau -------------------------------------------------------------------------------------------------------

/** Lecture propre à une sous-section connue : phrase d'aide et ligne de regroupement (dalle avant ses contours). */
const LECTURE_SOUS_SECTIONS: Record<string, { note: string; regroupement: (l: (string | number | null)[]) => boolean; donnees: readonly number[] }> = {
  // Niveau et dalle sont nommés par l'auteur ; le contour est un rang et une empreinte : jamais traduits.
  "Trous de dalle": { note: "Une ligne par dalle, puis une ligne par contour.", regroupement: (l) => l[2] === "", donnees: [0, 1, 2] },
};

function TableauDetail({ type, etat, base, onProduit }: { type: TypeTableau; etat: ModeleAtelier; base: string; onProduit: (genre: string) => void }) {
  const t = useMemo(() => genererTableau(etat, type), [etat, type]);
  const lignes = csvTableau(t).split("\r\n").length - 2;
  const sousSections = t.sousSections ?? [];
  const cellule = (donnees: readonly number[]) => (v: string | number | null, j: number) => (
    <td key={j} className={v === null ? "ne" : undefined} translate={typeof v === "string" && donnees.includes(j) ? "no" : undefined}>{v === null ? "non évaluée" : typeof v === "number" ? fmt(v) : v}</td>
  );
  return (
    <div className="docs-detail" data-detail="tableau">
      <header className="docs-entete">
        <div>
          <h2>{t.titre}</h2>
          <p className="docs-meta">{compte(t.lignes.length, "ligne")} · empreinte <code>{t.empreinte}</code> · une valeur absente du modèle est « non évaluée »</p>
          {sousSections.length > 0 && (
            <p className="docs-meta" data-empreinte-sous-sections>{sousSections.length === 1 ? "1 sous-section rendue" : `${sousSections.length} sous-sections rendues`}, empreinte avec sous-sections <code>{empreinteAvecSousSections(t)}</code></p>
          )}
        </div>
        <div className="doc-telechargements">
          <a className="doc-bouton" href={`${base}/tableaux/${type}.csv`} download data-format="csv" onClick={() => onProduit(`atelier-tableau-${type}`)}>CSV</a>
        </div>
      </header>
      <div className="docs-tableau" role="region" aria-label={t.titre} tabIndex={0}>
        <table>
          <thead>
            <tr>{t.colonnes.map((c, i) => <th key={c} scope="col">{c}{t.unites[i] ? ` (${t.unites[i]})` : ""}</th>)}</tr>
          </thead>
          <tbody>
            {t.lignes.slice(0, 500).map((l, i) => (
              <tr key={i}>{l.map((v, j) => <td key={j} className={v === null ? "ne" : undefined}>{v === null ? "non évaluée" : typeof v === "number" ? fmt(v) : v}</td>)}</tr>
            ))}
          </tbody>
          {t.total && (
            <tfoot>
              <tr>{t.total.map((v, j) => <td key={j}>{v === null ? "" : typeof v === "number" ? fmt(v) : v}</td>)}</tr>
            </tfoot>
          )}
        </table>
        {lignes > 500 && <p className="docs-note">Aperçu limité aux 500 premières lignes ; le CSV les contient toutes.</p>}
      </div>
      {sousSections.map((s, k) => {
        const lecture = LECTURE_SOUS_SECTIONS[s.titre];
        return (
          <section key={s.titre} className="docs-sous-section" aria-labelledby={`sous-section-${type}-${k}`} data-sous-section={s.titre}>
            <h3 id={`sous-section-${type}-${k}`}>{s.titre}</h3>
            <p className="docs-note">Détail de lecture, hors total et hors CSV.{lecture ? ` ${lecture.note}` : ""}</p>
            <div className="docs-tableau" role="region" aria-label={`Tableau défilant : ${s.titre}`} tabIndex={0}>
              <table>
                <thead>
                  <tr>{s.colonnes.map((c, i) => <th key={c} scope="col">{c}{s.unites[i] ? ` (${s.unites[i]})` : ""}</th>)}</tr>
                </thead>
                <tbody>
                  {s.lignes.map((l, i) => <tr key={i} className={lecture?.regroupement(l) ? "docs-regroupement" : undefined}>{l.map(cellule(lecture?.donnees ?? []))}</tr>)}
                </tbody>
                {s.total && (
                  <tfoot>
                    <tr>{s.total.map((v, j) => <td key={j}>{v === null ? "" : typeof v === "number" ? fmt(v) : v}</td>)}</tr>
                  </tfoot>
                )}
              </table>
            </div>
          </section>
        );
      })}
    </div>
  );
}
