/**
 * Répartition programmatique par type de bâtiment (étapes 06 et 07) —
 * `programmeContent()` du prototype : type, surface de référence, position
 * dans la fourchette, ratios éditables, indicateurs, tableau par famille,
 * matrice d'adjacence. Le serveur calcule et persiste ; l'écran affiche ce
 * qu'il renvoie. Pour un projet importé qui porte un cas de programme
 * (P.118), la vue devient « Répartition renseignée et liée au modèle » :
 * sommes calculées depuis les fiches d'espaces, jamais recopiées.
 */
import { Fragment, useId, useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { WriteFieldset } from "../../components/WriteFieldset";
import { SectionPliable } from "../../components/SectionPliable";
import { api, ApiError, type ProgrammeMode, type ProgrammeView } from "../../lib/api";
import { estCatalogueNonCharge, MESSAGE_CATALOGUE_NON_CHARGE } from "../../lib/catalogues";
import { ProgrammeCaseEditor, ProgrammeTransmission, appliedCase } from "./ProgrammeCase";
import { NOMBRES } from "../../lib/i18n";
import { AvisChamp, lienAvis, useChampsEnAvis, useMotifRefus, useSignalerAvis, type SignalerChamp } from "../../lib/avis-champ";
import { avisEcartChamp, exigerValeurLue, valeurAttendue } from "../../lib/saisie-gardee";
import { useSaisieGardee } from "../../lib/use-saisie-gardee";
import { NON_EVALUE, SURFACE_REFERENCE_MAX } from "@parcours/domain-model";
import { ouNonEvalue, texteSaisi, textePartiel } from "../../lib/non-evalue";

const m2 = (x: number | null) => ouNonEvalue(x, (v) => `${v.toLocaleString(NOMBRES, { minimumFractionDigits: 1, maximumFractionDigits: 1 })} m²`);
const m2cents = (x: number | null) => ouNonEvalue(x, (v) => `${v.toLocaleString(NOMBRES, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} m²`);
const pct = (x: number | null) => ouNonEvalue(x, (v) => `${v.toLocaleString(NOMBRES, { minimumFractionDigits: 1, maximumFractionDigits: 1 })} %`);

const avisHorsLimite = (limite: number) => `Surface de 0 à ${limite.toLocaleString(NOMBRES)} m² attendue : la valeur saisie n’est pas enregistrée.`;

/** Champ nombre de la répartition (vide = non évalué, jamais 0) : `onEnvoyer` écrit la valeur, fondée sur celle que l'écran avait lue, et rend celle du serveur. */
function NombreRepartition({ cle, libelle, id, ariaLabel, value, max, limite, unite, onEnvoyer, signaler }: {
  /** Projet et champ : la saisie d'un projet ne passe jamais dans un autre. */
  cle: string;
  /** Nom du champ dans les avis. */
  libelle: string;
  id?: string;
  ariaLabel?: string;
  value: number | null;
  max?: number;
  /** Hors de 0 à `limite`, la valeur n'est ni envoyée ni ramenée à la limite : elle reste dans la case, dite « non enregistrée ». */
  limite?: number;
  /** Affichée à droite de la case, avant le message. */
  unite?: string;
  onEnvoyer: (v: number | null, lue: string) => Promise<string>;
  /** L'avis du champ remonte au résumé de la section. */
  signaler: SignalerChamp;
}) {
  const { etat, controle } = useSaisieGardee(texteSaisi(value), { cle });
  const autre = etat.autre?.valeur;
  const saisi = Number(etat.saisie.replace(",", "."));
  const horsLimite = limite !== undefined && etat.saisie.trim() !== "" && !(saisi >= 0 && saisi <= limite);
  const { motif, suivre } = useMotifRefus(etat);
  const avis = horsLimite ? avisHorsLimite(limite) : autre !== undefined ? avisEcartChamp(libelle, autre, etat.saisie) : motif;
  const idAvis = useId();
  useSignalerAvis(libelle, avis, signaler);
  return (
    <>
    <input
      id={id}
      {...lienAvis(idAvis, avis)}
      type="number"
      min={0}
      max={max ?? limite}
      step={0.1}
      aria-label={ariaLabel}
      placeholder={NON_EVALUE}
      value={etat.saisie}
      onChange={(e) => controle.taper(e.target.value)}
      onBlur={(e) => {
        // Une saisie illisible rend aussi un texte vide : seule une case réellement vidée devient « non évaluée ».
        if (e.currentTarget.validity.badInput) { controle.taper(valeurAttendue(etat)); return; }
        if (etat.saisie.trim() === "") { void controle.soumettre("", suivre((lue) => onEnvoyer(null, lue))); return; }
        if (horsLimite) return;
        const n = saisi;
        if (!Number.isFinite(n) || (max === undefined && n < 0)) { controle.taper(valeurAttendue(etat)); return; }
        const v = Math.min(max ?? Infinity, Math.max(0, n));
        void controle.soumettre(String(v), suivre((lue) => onEnvoyer(v, lue)));
      }}
    />
    {unite}
    <AvisChamp id={idAvis} avis={avis} />
    </>
  );
}

/** Un changement de la répartition ; `lue` : la valeur que l'écran affichait pour le champ modifié. */
interface ChangementRepartition {
  patch: { type?: string; baseArea?: number | null; mode?: ProgrammeMode; custom?: Record<string, number | null> };
  ratio?: { famille: string; valeur: number | null; lue: string };
  surfaceLue?: string;
}
const ratioDe = (view: ProgrammeView, famille: string) => texteSaisi(view.rows.find((r) => r.key === famille)?.ratio);

/** Les fiches d'espaces de l'exemple (`roomsHTML`), chargées à l'ouverture du pli. */
function ResolvedRoomsFold({ projectId, count }: { projectId: string; count: number }) {
  const [open, setOpen] = useState(false);
  const review = useQuery({ queryKey: ["design-review", projectId], queryFn: () => api.getDesignReview(projectId), enabled: open });
  return (
    <details className="ex81-fold programme-rooms-fold" open={open} onToggle={(e) => setOpen((e.target as HTMLDetailsElement).open)}>
      <summary>{count} fiches d’espaces — capacités, dimensions et ambiances choisies</summary>
      {open && (review.data?.html.exampleRooms ? <div className="v62-tab-content" dangerouslySetInnerHTML={{ __html: review.data.html.exampleRooms }} /> : review.isLoading ? <p className="loading-notice">Chargement des fiches…</p> : <p className="ex81-note">Fiches d’espaces indisponibles pour ce dossier.</p>)}
    </details>
  );
}

/**
 * `projectProgramme(p)` de p118-resolved-app : la présentation protégée de
 * la référence d'un exemple résolu — sommes calculées depuis les fiches,
 * fiches d'espaces, export CSV et « Essayer une autre répartition en copie »
 * (`copy()` : un nouveau projet modifiable, la référence intacte).
 */
function CaseSummary({ projectId, view }: { projectId: string; view: ProgrammeView }) {
  const navigate = useNavigate();
  const c = view.programmeCase!;
  const spaces = (Array.isArray(c.spaces) ? c.spaces : null) as Record<string, unknown>[] | null;
  const [error, setError] = useState<string | null>(null);
  const copy = useMutation({
    mutationFn: () => api.copyProject(projectId),
    onSuccess: (created) => navigate(`/projets/${created.id}?module=parcours`, { state: { notice: `Copie modifiable créée · ${created.name}` } }),
    onError: (err) => setError(err instanceof ApiError && err.serverMessage ? err.serverMessage : "La copie n’a pas pu être créée."),
  });
  const rows: [string, number | null][] = [
    ["Espaces principaux", c.sums.principal],
    ["Circulation", c.sums.circulation],
    ["Technique", c.sums.technique],
    ["Sanitaires", c.sums.sanitaires],
    ["Convivialité", c.sums.convivialite],
    ["Autres supports / bandes", c.sums.supportAutres],
  ];
  return (
    <section className="biz-card programme-case ex81-block" aria-labelledby="programme-case-title">
      <h2 id="programme-case-title">Répartition renseignée et liée au modèle</h2>
      {c.users && <p>{c.users}</p>}
      <table className="programme-table">
        <thead>
          <tr>
            <th>Catégorie</th>
            <th>Surface de programme</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(([label, v]) => (
            <tr key={label}>
              <td>{label}</td>
              <td>{m2cents(v)}</td>
            </tr>
          ))}
          <tr className="programme-total">
            <td>Total des zones</td>
            <td>{m2cents(c.sums.programme)}</td>
          </tr>
        </tbody>
      </table>
      <p className="programme-note">
        Pas de provision fictive de parois : le modèle conserve ses noyaux, vides et parois hors des zones décrites. Ne pas additionner la parcelle, les
        dalles et le programme.
      </p>
      {spaces && <ResolvedRoomsFold projectId={projectId} count={spaces.length} />}
      {spaces && (
        <div className="ex81-actions">
          <a className="button-secondary" href={api.documentUrl(projectId, "fiches")} download>
            Exporter les fiches CSV
          </a>
          <button type="button" className="button-primary" disabled={copy.isPending} onClick={() => copy.mutate()}>
            Essayer une autre répartition en copie
          </button>
        </div>
      )}
      {error && (
        <p className="ex81-note warn" role="alert">
          Action non réalisée : {error}
        </p>
      )}
      <p className="step-card-meta">
        {c.title}
        {c.scenarioLabel ? ` · ${c.scenarioLabel}` : ""}
        {c.revision !== null ? ` · révision ${c.revision}` : ""} · {c.spaceCount} fiches d’espaces
      </p>
    </section>
  );
}

export function ProgrammeRepartition({ projectId }: { projectId: string }) {
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ["programme", projectId], queryFn: () => api.getProgramme(projectId) });
  const [champsEnAvis, signaler] = useChampsEnAvis();
  const save = useMutation({
    // La répartition s'écrit en entier : un changement à la fois, appliqué à ce que le serveur porte au moment de
    // l'écriture. Deux champs modifiés coup sur coup, ou par deux membres, ne s'effacent donc pas l'un l'autre.
    scope: { id: `programme:${projectId}` },
    mutationFn: async ({ patch, ratio, surfaceLue }: ChangementRepartition) => {
      const actuel = await api.getProgramme(projectId);
      const { type, baseArea, mode, custom } = actuel.repartition;
      try {
        if (ratio) exigerValeurLue(ratio.lue, ratioDe(actuel, ratio.famille), texteSaisi(ratio.valeur));
        if (surfaceLue !== undefined) exigerValeurLue(surfaceLue, texteSaisi(baseArea), texteSaisi(patch.baseArea));
      } catch (err) {
        queryClient.setQueryData(["programme", projectId], actuel);
        throw err;
      }
      return api.putProgramme(projectId, { type, baseArea, mode, custom: ratio ? { ...custom, [ratio.famille]: ratio.valeur } : custom, ...patch });
    },
    onSuccess: (view) => {
      queryClient.setQueryData(["programme", projectId], view);
      // Le type de bâtiment pilote le profil Harmonie de toutes les étapes.
      void queryClient.invalidateQueries({ queryKey: ["steps", projectId] });
    },
  });

  if (query.isLoading) return <p role="status">Chargement de la répartition…</p>;
  if (!query.data) return <p role="alert">{estCatalogueNonCharge(query.error) ? MESSAGE_CATALOGUE_NON_CHARGE : "Impossible de charger la répartition programmatique."}</p>;
  const view = query.data;
  if (view.programmeCase && (view.resolvedExample || view.programmeCase.readOnly)) return <CaseSummary projectId={projectId} view={view} />;
  if (appliedCase(view)) return <ProgrammeCaseEditor projectId={projectId} view={view} />;

  const rep = view.repartition;
  const commit = (patch: ChangementRepartition["patch"]) => save.mutate({ patch });
  // Refus d'un choix de liste ; celui d'une case est dit sous elle et nommé par `champsEnAvis`.
  const choixRefuse = save.isError && !save.variables.ratio && save.variables.surfaceLue === undefined;
  const enErreur = [...champsEnAvis][0] ?? (choixRefuse ? "La répartition n’a pas pu être enregistrée." : null);
  const typeLabel = view.reference.types.find((t) => t.key === rep.type)?.label;
  const relations = view.reference.adjacency.length;

  return (
    <SectionPliable nom="repartition" classe="biz-card est-pliable" titre="Répartition programmatique par type de bâtiment"
      resume={<ResumeRepartition erreur={enErreur} type={typeLabel} surface={view.totals.baseArea === null ? null : m2(view.totals.baseArea)} />}
      alerte={enErreur !== null} aRemplir={view.totals.baseArea === null}>
      <p className="biz-sub">{view.reference.subtitle}</p>
      <WriteFieldset projectId={projectId}>
      <div className="programme-controls">
        <label>
          Type de bâtiment
          <select id="programme-type" value={rep.type} disabled={save.isPending} onChange={(e) => commit({ type: e.target.value, custom: {} })}>
            {view.reference.types.map((t) => (
              <option key={t.key} value={t.key}>
                {t.label}
              </option>
            ))}
          </select>
        </label>
        <div className="programme-champ">
          <label htmlFor="programme-area">Surface de référence (m²)</label>
          <NombreRepartition
            id="programme-area"
            cle={`repartition:${projectId}:surface`}
            libelle="Surface de référence (m²)"
            value={rep.baseArea}
            limite={SURFACE_REFERENCE_MAX}
            signaler={signaler}
            onEnvoyer={async (v, lue) => texteSaisi((await save.mutateAsync({ patch: { baseArea: v }, surfaceLue: lue })).repartition.baseArea)}
          />
        </div>
        <label>
          Position dans la fourchette
          <select id="programme-mode" value={rep.mode} disabled={save.isPending} onChange={(e) => commit({ mode: e.target.value as ProgrammeMode, custom: {} })}>
            {view.reference.modes.map((m) => (
              <option key={m.key} value={m.key}>
                {m.label}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="programme-grid" role="group" aria-label="Indicateurs de répartition">
        <div className="programme-kpi">
          <span>Surface référence</span>
          <b>{m2(view.totals.baseArea)}</b>
        </div>
        <div className="programme-kpi">
          <span>Fonctions support</span>
          <b>{pct(view.totals.supportPercent)}</b>
          {view.totals.partiel && <small data-partiel>{textePartiel(view.totals.partiel.nonEvalues, pct(view.totals.partiel.supportPercent))}</small>}
        </div>
        <div className="programme-kpi">
          <span>Support calculé</span>
          <b>{m2(view.totals.supportArea)}</b>
        </div>
        <div className="programme-kpi">
          <span>Solde programmable</span>
          <b>{m2(view.totals.netArea)}</b>
        </div>
      </div>
      <div className="table-scroll" tabIndex={0}>
        <table className="programme-table">
          <thead>
            <tr>
              <th>Famille</th>
              <th>Fourchette</th>
              <th>Ratio projet</th>
              <th>Surface</th>
            </tr>
          </thead>
          <tbody>
            {view.rows.map((r) => (
              <tr key={r.key}>
                <td>
                  <b>{r.label}</b>
                  <small className="programme-fourchette-etroit">{r.range[0]}–{r.range[1]} %</small>
                </td>
                <td>
                  {r.range[0]}–{r.range[1]} %
                </td>
                <td className="programme-ratio">
                  <NombreRepartition cle={`repartition:${projectId}:${rep.type}:${r.key}`} libelle={r.label} ariaLabel={`Ratio projet ${r.label}`} max={100} value={r.ratio} unite=" %" signaler={signaler}
                    onEnvoyer={async (v, lue) => ratioDe(await save.mutateAsync({ patch: {}, ratio: { famille: r.key, valeur: v, lue } }), r.key)} />
                </td>
                <td>{m2(r.area)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <SectionPliable sous nom="repartition-adjacence" classe="programme-adjacence" titre="Matrice d’adjacence à transmettre à la conception"
        resume={`${relations.toLocaleString(NOMBRES)} ${relations > 1 ? "relations" : "relation"}`}>
        <div className="programme-adj">
          {view.reference.adjacency.map(([pair, rule]) => (
            <div key={pair}>
              <b>{pair}</b>
              <br />
              {rule}
            </div>
          ))}
        </div>
      </SectionPliable>
      <p className="programme-note">
        <b>Statut :</b> {view.reference.statusNote.replace(/^Statut : /, "")}
      </p>
      </WriteFieldset>
      {choixRefuse && (
        <p role="alert" className="h7-error">
          {save.error instanceof ApiError && save.error.serverMessage ? save.error.serverMessage : "La répartition n’a pas pu être enregistrée."}
        </p>
      )}
    </SectionPliable>
  );
}

/**
 * Résumé de la répartition pliée : le type de bâtiment et la surface de référence enregistrée. Sans surface, il le dit
 * et ne montre ni surface d'exemple ni solde. Une saisie refusée passe devant, avec le champ en cause.
 */
export function ResumeRepartition({ erreur, type, surface }: { erreur: string | null; type: string | undefined; surface: string | null }) {
  const parties: ReactNode[] = [];
  if (erreur !== null) parties.push(<><span>Erreur</span>{" · "}<span>{erreur}</span></>);
  if (type) parties.push(<span>{type}</span>);
  parties.push(surface === null ? <span>Surface de référence non renseignée</span> : <><span>Surface de référence :</span>{" "}<span>{surface}</span></>);
  return <>{parties.map((p, i) => <Fragment key={i}>{i > 0 && " · "}{p}</Fragment>)}</>;
}

/** Bloc « Programme transmis à l'Atelier Architectural » (étape 10) — badges et règles actives, depuis le réglage courant. */
export function ProgrammeTransfer({ projectId }: { projectId: string }) {
  const query = useQuery({ queryKey: ["programme", projectId], queryFn: () => api.getProgramme(projectId) });
  if (!query.data) return null;
  const v = query.data;
  if (appliedCase(v) && !v.resolvedExample) return <ProgrammeTransmission projectId={projectId} view={v} />;
  if (v.programmeCase) {
    const c = v.programmeCase;
    return (
      <section className="programme-transfer">
        <h3>Programme lié · {c.title}</h3>
        <p>
          {c.scenarioLabel ? <span className="programme-badge">{c.scenarioLabel}</span> : null}
          {c.revision !== null ? <span className="programme-badge">révision {c.revision}</span> : null}
          <span className="programme-badge">{c.spaceCount} lignes</span>
          <span className="programme-badge">{m2(c.sums.programme)} hors parois</span>
        </p>
        <p>Objectifs de programme ≠ surfaces dessinées. Aucune modification géométrique automatique.</p>
      </section>
    );
  }
  return (
    <section className="programme-transfer">
      <h3>{v.reference.transfer.title}</h3>
      <p>
        <span className="programme-badge">{v.typeLabel}</span>
        <span className="programme-badge">{m2(v.totals.baseArea)} référence</span>
        <span className="programme-badge">{pct(v.totals.supportPercent)} support</span>
      </p>
      <p>
        <b>Règles actives :</b> {v.reference.transfer.rules.replace(/^Règles actives : /, "")}
      </p>
      <p>
        <b>Contrôle de conception :</b> {v.reference.transfer.control.replace(/^Contrôle de conception : /, "")}
      </p>
    </section>
  );
}
