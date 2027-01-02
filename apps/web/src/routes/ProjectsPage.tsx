import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode, type RefObject } from "react";
import { useIsFetching, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { ApiError, api, ROLE_LABEL } from "../lib/api";
import { Icon } from "../components/Icon";
import { ImportProjectButton } from "../modules/projets-sources/ImportProjectButton";
import { InvitationsRecues, RECEIVED_INVITATIONS_KEY } from "../modules/collaboration/InvitationsRecues";
import { IMPORT_PROGRESS_TEXT, useImportExample } from "../lib/use-import-example";
import { dispositionProjets, voletDeLAncre, type VoletProjets } from "./projets-disposition";
import { brouillonGarde, cleBrouillonGarde } from "../lib/saisie-gardee";
import { useFormulaireGarde } from "../lib/use-saisie-gardee";

/**
 * Rubrique de la page Projets : ouverte (compte sans projet) ou repliée sous les projets avec un résumé d'une ligne. Un
 * lien de l'application qui vise la rubrique par son ancre la déplie et l'amène à l'écran.
 */
function Rubrique({ volet, titreId, titre, resume, repliable, className, saisie, children }: {
  volet: VoletProjets;
  titreId: string;
  titre: string;
  resume: string;
  repliable: boolean;
  className: string;
  /** Formulaire gardé : la rubrique s'ouvre s'il est commencé. */
  saisie?: string;
  children: ReactNode;
}) {
  const { hash, key } = useLocation();
  const vise = voletDeLAncre(hash) === volet;
  const [ouvert, setOuvert] = useState(vise || (saisie !== undefined && brouillonGarde(saisie)));
  const element = useRef<HTMLElement>(null);
  // Les projets et les invitations se posent au-dessus : la rubrique visée est ramenée à l'écran une fois, après eux.
  const enLecture = useIsFetching({ predicate: (x) => x.queryKey[0] === "projects" || x.queryKey[0] === RECEIVED_INVITATIONS_KEY[0] }) > 0;
  const amenee = useRef<string | null>(null);
  useEffect(() => {
    if (vise) setOuvert(true);
  }, [vise, key]);
  useEffect(() => {
    if (!vise || amenee.current === key) return;
    if (!enLecture) amenee.current = key;
    element.current?.scrollIntoView({ block: "start" });
  }, [vise, enLecture, repliable, key]);

  if (!repliable) {
    return (
      <section ref={element} aria-labelledby={titreId} className={className}>
        <h2 id={titreId}>{titre}</h2>
        {children}
      </section>
    );
  }
  return (
    <details ref={element as RefObject<HTMLDetailsElement>} className={`${className} projects-fold`} data-projets-volet={volet} open={ouvert} onToggle={(e) => setOuvert(e.currentTarget.open)}>
      <summary>
        <h2 id={titreId}>{titre}</h2>
        <small>{resume}</small>
        <Icon name="chevron-down" size={20} />
      </summary>
      <div className="projects-fold-body">{children}</div>
    </details>
  );
}

/**
 * Exemples importables — une copie indépendante est créée dans le compte de
 * l'utilisateur, jamais une référence partagée (voir apps/api/src/routes/examples.ts).
 * Les chiffres affichés viennent du contenu réellement importé, pas d'un
 * mécanisme de propositions Harmonie que Fadi n'a pas encore.
 */
function ExamplesSection({ repliable }: { repliable: boolean }) {
  const examplesQuery = useQuery({ queryKey: ["examples"], queryFn: api.listExamples });
  // L'import copie 21 étapes, le modèle natif (≈ 1 Mo), la parcelle et les documents de base : plusieurs secondes.
  // Toute la carte le déclenche (pas seulement le bouton), l'état est visible, un échec est dit et se retente.
  const { importingId, error: importError, start } = useImportExample();

  if (examplesQuery.isLoading || !examplesQuery.data || examplesQuery.data.length === 0) {
    return null;
  }

  return (
    <Rubrique
      volet="exemples"
      titreId="examples-heading"
      titre="Exemples"
      resume={`${examplesQuery.data.length} cas à importer comme point de départ`}
      repliable={repliable}
      className="panel examples-panel"
    >
      <p className="panel-sub">
        Des cas déjà travaillés, à importer comme point de départ. Chaque import crée votre propre copie ; l'exemple d'origine ne change pas.
      </p>
      <div className="examples-grid">
        {examplesQuery.data.map((ex) => {
          const importing = importingId === ex.id;
          const error = importError?.id === ex.id ? importError.message : null;
          return (
            <article
              key={ex.id}
              className={`example-card${importing ? " example-card-importing" : ""}`}
              data-example={ex.id}
              aria-busy={importing}
              onClick={(e) => {
                // Un lien ou un bouton de la carte garde son propre comportement ; ailleurs, la carte entière importe.
                if ((e.target as HTMLElement).closest("button, a")) return;
                start(ex.id);
              }}
            >
              <span className="eyebrow">{ex.kind === "exemple-complet" ? "EXEMPLE COMPLET" : "ARCHIVE DE TRAVAIL"}</span>
              <h3>{ex.name}</h3>
              <p>{ex.summary}</p>
              <p className="example-card-meta">
                {ex.stepsWithContent} / 21 étapes avec contenu importé · {ex.documentedDecisions} décisions documentées
              </p>
              <button type="button" className="button-primary" onClick={() => start(ex.id)} disabled={importingId !== null}>
                {importing ? "Import en cours…" : "Importer et ouvrir"}
              </button>
              {importing && (
                <p className="example-card-progress" role="status">
                  <span className="example-card-spinner" aria-hidden="true" /> {IMPORT_PROGRESS_TEXT}
                </p>
              )}
              {error && (
                <p className="h7-error" role="alert">
                  {error}
                </p>
              )}
            </article>
          );
        })}
      </div>
    </Rubrique>
  );
}

const CLE_NOUVEAU_PROJET = cleBrouillonGarde("projets", "nouveau");
const NOUVEAU_PROJET_VIDE = { code: "", name: "" };
export function ProjectsPage() {
  const queryClient = useQueryClient();
  const projectsQuery = useQuery({ queryKey: ["projects"], queryFn: api.listProjects });
  const [searchParams] = useSearchParams();
  const q = searchParams.get("q")?.trim() ?? "";
  const { projetsEnTete, montrerPropres, trouves, propres, partages } = useMemo(
    () => dispositionProjets(projectsQuery.data, q),
    [projectsQuery.data, q],
  );

  const navigate = useNavigate();
  const { hash, search } = useLocation();
  const { s, champ, accepte } = useFormulaireGarde(CLE_NOUVEAU_PROJET, NOUVEAU_PROJET_VIDE, ["code", "name"]);
  const { code, name } = s;
  const setCode = champ("code"), setName = champ("name");
  const [formError, setFormError] = useState<string | null>(null);

  const createProject = useMutation({
    mutationFn: (e: typeof s) => api.createProject(e.code, e.name),
    onSuccess: (_projet, e) => {
      accepte(e);
      // Le formulaire ouvert par son ancre a servi : le projet créé, en tête de liste, reste à l'écran.
      if (hash) navigate({ search, hash: "" }, { replace: true });
      void queryClient.invalidateQueries({ queryKey: ["projects"] });
    },
    onError: (err) => {
      setFormError(err instanceof ApiError && err.code === "invalid_input"
        ? "Code projet invalide (lettres, chiffres, points, tirets) ou nom manquant."
        : "Impossible de créer le projet.");
    },
  });

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    createProject.mutate(s);
  }

  const departs = (
    <>
      <Rubrique
        volet="nouveau"
        titreId="new-project-heading"
        titre="Nouveau projet"
        resume="Un code et un nom suffisent"
        repliable={projetsEnTete}
        className="panel"
        saisie={CLE_NOUVEAU_PROJET}
      >
        <form onSubmit={onSubmit} noValidate>
          <label htmlFor="project-code">Code (ex. P.118)</label>
          <input id="project-code" required value={code} onChange={(e) => setCode(e.target.value)} />

          <label htmlFor="project-name">Nom</label>
          <input id="project-name" required value={name} onChange={(e) => setName(e.target.value)} />

          {formError && (
            <p role="alert" className="form-error">
              {formError}
            </p>
          )}

          <button type="submit" disabled={createProject.isPending}>
            {createProject.isPending ? "Création…" : "Créer"}
          </button>
        </form>
      </Rubrique>

      <ExamplesSection repliable={projetsEnTete} />
    </>
  );

  return (
    <main className="projects-page">
      <div className="projects-heading">
        <h1>Mes projets</h1>
        {/* Page Projets du prototype : « + Nouveau projet », « Importer projet JSON », « Bibliothèque des bâtiments ». */}
        <div className="h7-actions">
          <ImportProjectButton />
          <Link className="button-secondary" to="/bibliotheque/batiments">
            Bibliothèque des bâtiments
          </Link>
        </div>
      </div>

      {/* Tant que la liste n'est pas lue, rien n'est posé au-dessus d'elle : les projets ne sautent pas sous le doigt. */}
      {!projetsEnTete && departs}

      {montrerPropres && (
        <section aria-labelledby="project-list-heading">
          <h2 id="project-list-heading">{q ? `Résultats pour « ${searchParams.get("q")} »` : "Vos projets"}</h2>
          {projectsQuery.isPending && <p role="status">{projectsQuery.fetchStatus === "paused" ? "En attente de connexion" : "Chargement…"}</p>}
          {projectsQuery.isError && <p role="alert">Impossible de charger vos projets. <button type="button" onClick={() => void projectsQuery.refetch()}>Réessayer</button></p>}
          {projectsQuery.data && trouves.length === 0 && (
            <p>{q ? "Aucun projet ne correspond à cette recherche." : "Aucun projet pour l'instant."}</p>
          )}
          {propres.length > 0 && (
            <ul className="project-list">
              {propres.map((p) => (
                <li key={p.id}>
                  <Link to={`/projets/${p.id}`}>
                    <strong>{p.code}</strong> — <span translate="no">{p.name}</span>
                  </Link>
                  <small>Révision du modèle : {p.modelRevision}</small>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {/* Invitations de projet en attente pour ce compte (Issue #262, phase 3) : acceptées ou déclinées ici. */}
      <InvitationsRecues />

      {/* Projets que d'autres comptes vous ont partagés : le rôle (lecteur / éditeur) est décidé par le serveur. */}
      {partages.length > 0 && (
        <section aria-labelledby="shared-list-heading" className="shared-projects">
          <h2 id="shared-list-heading">{montrerPropres || !q ? "Projets partagés avec vous" : `Résultats pour « ${searchParams.get("q")} »`}</h2>
          <ul className="project-list">
            {partages.map((p) => (
              <li key={p.id} data-role={p.role}>
                <Link to={`/projets/${p.id}`}>
                  <strong>{p.code}</strong> — <span translate="no">{p.name}</span>
                </Link>
                <small>
                  {ROLE_LABEL[p.role ?? "lecteur"]} · partagé par {p.ownerEmail ?? "son propriétaire"} · révision du modèle : {p.modelRevision}
                </small>
              </li>
            ))}
          </ul>
        </section>
      )}

      {projetsEnTete && !projectsQuery.isLoading && departs}
    </main>
  );
}
