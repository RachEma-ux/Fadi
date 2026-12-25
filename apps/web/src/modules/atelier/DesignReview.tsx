/**
 * Bilan Harmonie du bâtiment conçu (étapes 10 et 11) — `designHTML`,
 * `openReport`, `review`, `compassHTML` du prototype (h7-app / flow-v62) :
 * le pli « Bilan Harmonie du bâtiment conçu · modèle … », le bilan en ligne
 * (Bilan du bâtiment / Plans & niveaux / Locaux & Répartition / Hypothèses
 * & MapTiler / Transmission), « Actualiser la revue de conception »,
 * « Exporter le bilan HTML », le plan de lecture SVG et les références
 * directionnelles documentées (« Enregistrer les références »).
 *
 * Tout est calculé par le serveur sur le modèle courant ; les fragments HTML
 * et les plans SVG sont ceux du rapport (mêmes fonctions), composés avec
 * échappement côté moteur.
 */
import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { WriteFieldset } from "../../components/WriteFieldset";
import { CenterElevationButton, IDENTITE_NON_VERIFIEE } from "../parcours/MapTilerCard";
import { Link, useSearchParams } from "react-router-dom";
import { ApiError, api, type CompassInput, type DesignReviewView } from "../../lib/api";
import { accesMaptiler, satellitePreview, type SatellitePreview } from "../../lib/maptiler";
import { HarmonieToast } from "../parcours/HarmoniePanel";
import { TextConflictsTable } from "../programmation/TextConflicts";
import { POSITION_MASQUEE, useProjectAccess } from "../../lib/access";
import { LOCALE, NOMBRES } from "../../lib/i18n";
import { accord } from "@parcours/atelier-model";
import { IconeAtelier } from "./icones/Icone";

type Tab = "synthesis" | "levels" | "rooms" | "assumptions" | "flow";
const TABS: [Tab, string][] = [
  ["synthesis", "Bilan du bâtiment"],
  ["levels", "Plans & niveaux"],
  ["rooms", "Locaux & Répartition"],
  ["assumptions", "Hypothèses & MapTiler"],
  ["flow", "Transmission"],
];

/** Sources des événements de transmission, comme `log(p, kind, …)` du prototype (modèle, programme, parcelle, revue, MapTiler). */
const EVENT_SOURCE: Record<string, string> = { modele: "modèle", programme: "programme", parcelle: "parcelle", revue: "revue", maptiler: "MapTiler" };

const fmt = (v: number | null | undefined, n = 2) => (Number.isFinite(v as number) ? (v as number).toLocaleString(NOMBRES, { maximumFractionDigits: n }) : "Non renseigné");

/** `compassHTML` : références directionnelles du bâtiment — saisie, enregistrement, état calculé par le moteur. */
/**
 * `satellite()` de flow-v62 : les 3 × 3 tuiles autour du centre calculé (zoom ≤ 18), le centre marqué « Centre H-GEO »,
 * le crédit du service ; les messages d'état sont ceux du prototype, comptés tuile par tuile. Rien n'est déduit de l'image.
 */
function SatelliteButton({ center, onStatus, onPreview }: { center: [number, number] | null; onStatus: (text: string) => void; onPreview: (preview: SatellitePreview | null) => void }) {
  const [busy, setBusy] = useState(false);
  async function run() {
    if (!center) return;
    const acces = await accesMaptiler("fond");
    if (acces.statut !== "prete") {
      onStatus(acces.statut === "sans-cle" ? "Clé MapTiler absente : utilisez Connexion / Parcelle 00. Aucun fond satellite préchargé."
        : acces.statut === "session-changee" ? "Fond abandonné : la session a changé pendant la demande." : IDENTITE_NON_VERIFIEE);
      return;
    }
    setBusy(true);
    onStatus("Lecture du descripteur MapTiler…");
    try {
      onPreview(await satellitePreview(center, acces.cle));
    } catch (err) {
      onPreview(null);
      onStatus(`Satellite indisponible : ${err instanceof Error ? err.message : String(err)}. Aucune observation de contexte déduite.`);
    } finally {
      setBusy(false);
    }
  }
  return (
    <button type="button" className="button-secondary" disabled={busy || !center} onClick={() => void run()}>
      Afficher le satellite
    </button>
  );
}

function SatelliteTiles({ preview, onStatus }: { preview: SatellitePreview; onStatus: (text: string) => void }) {
  const [counts, setCounts] = useState({ loaded: 0, failed: 0 });
  const frame = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // Comme le prototype : le cadre est centré sur la tuile du milieu.
    const el = frame.current;
    if (el) {
      el.scrollLeft = Math.max(0, 384 - el.clientWidth / 2);
      el.scrollTop = Math.max(0, 384 - el.clientHeight / 2);
    }
  }, []);
  useEffect(() => {
    if (!counts.loaded && !counts.failed) return;
    onStatus(
      counts.failed
        ? `Fond incomplet : ${accord(counts.failed, "tuile indisponible", "tuiles indisponibles")}. Aucune observation favorable déduite.`
        : `${counts.loaded} / 9 tuiles reçues ; ${accord(counts.failed, "erreur")}. Une observation datée doit être consignée séparément.`,
    );
  }, [counts, onStatus]);
  return (
    <div id="v62-map-preview">
      <div className="v62-tiles" role="img" aria-label="Fond satellite de contexte autour du centre calculé" ref={frame}>
        {preview.tiles.map((t) => (
          <img
            key={t.url}
            src={t.url}
            width={256}
            height={256}
            alt=""
            referrerPolicy="no-referrer"
            style={{ left: t.left, top: t.top }}
            onLoad={() => setCounts((c) => ({ ...c, loaded: c.loaded + 1 }))}
            onError={() => setCounts((c) => ({ ...c, failed: c.failed + 1 }))}
          />
        ))}
        <span className="v62-marker" style={{ left: preview.marker[0], top: preview.marker[1] }}>
          Centre H-GEO
        </span>
      </div>
      <small className="v62-map-credit">{preview.attribution} · repérage calculé, non bornage. Date de prise de vue à vérifier.</small>
    </div>
  );
}

/** `mapCard` de flow-v62 : « Afficher le satellite », « Collecter l'altitude indicative du centre » (clé de l'utilisateur, 1 position) et l'état de la collecte. */
function MapCollect({ projectId, view, onSaved }: { projectId: string; view: DesignReviewView; onSaved: (next: DesignReviewView, text: string) => void }) {
  const e = view.siteContext?.elevation ?? null;
  const [status, setStatus] = useState<string | null>(null);
  const [preview, setPreview] = useState<SatellitePreview | null>(null);
  const center: [number, number] | null = view.georeference ? [view.georeference.longitude, view.georeference.latitude] : null;
  return (
    <>
      <div className="v62-actions">
        <SatelliteButton center={center} onStatus={setStatus} onPreview={setPreview} />
        <CenterElevationButton
          projectId={projectId}
          center={center}
          onStatus={setStatus}
          onSaved={(next) => {
            setStatus(null);
            onSaved(next, "Altitude indicative du centre enregistrée (service numérique, non relevé topographique).");
          }}
        />
        <Link className="button-secondary" to={`/projets/${projectId}?module=parcours&etape=1`}>
          Connexion / Parcelle 00
        </Link>
      </div>
      {preview && <SatelliteTiles key={preview.tiles[0]?.url} preview={preview} onStatus={setStatus} />}
      <p id="v62-map-status" role="status" className="h7-muted">
        {status ??
          (e
            ? `Altitude de service : ${fmt(e.value)} m · ${new Date(e.at).toLocaleString(LOCALE)} · précision topographique non garantie.`
            : "Aucune collecte externe effectuée dans ce fichier. La clé configurée dans Parcelle sera utilisée à votre demande.")}
      </p>
      <p className="h7-muted">
        Le fond satellite avec le contour source se consulte aussi à l’étape 01 (« Afficher le fond MapTiler » du pli « Données du site »). Le service d’altimétrie ne détermine ni pente locale
        détaillée ni nappe.
      </p>
    </>
  );
}

/**
 * `site-note` de flow-v62 : « Observation utilisateur, distincte de la simple collecte » — voies, masses voisines, date,
 * source, limites — enregistrée comme observation déclarée (20 caractères minimum, refus du serveur sinon). Elle lève
 * la réserve « Contexte extérieur non observé » avec un géoréférencement ; jamais une collecte automatique.
 */
function SiteObservationForm({ projectId, view, onSaved }: { projectId: string; view: DesignReviewView; onSaved: (next: DesignReviewView, text: string) => void }) {
  const [note, setNote] = useState(view.siteContext?.observation ?? "");
  const [error, setError] = useState<string | null>(null);
  const save = useMutation({
    mutationFn: () => api.putSiteObservation(projectId, note),
    onSuccess: (next) => {
      setError(null);
      onSaved(next, "Observation déclarée enregistrée ; la réserve « Contexte extérieur » est levée si le site est géoréférencé.");
    },
    onError: (err) => setError(err instanceof ApiError && err.serverMessage ? err.serverMessage : "L’observation n’a pas pu être enregistrée."),
  });
  return (
    <WriteFieldset projectId={projectId}>
      <div className="site-observation">
        <label className="v62-select">
          Observation utilisateur, distincte de la simple collecte
          <textarea id="v62-site-note" value={note} rows={3} maxLength={4000} placeholder="Voies, masses voisines, date, source, limites de l’observation…" onChange={(e) => setNote(e.target.value)} />
        </label>
        <div className="h7-actions">
          <button type="button" className="button-primary" disabled={save.isPending} onClick={() => save.mutate()}>
            Enregistrer comme observation déclarée
          </button>
          {view.siteContext?.observation && (
            <span className="h7-muted site-observation-status">
              {view.siteContext.observationStatus} · {new Date(view.siteContext.observedAt).toLocaleString(LOCALE)}
            </span>
          )}
        </div>
        {error && (
          <p className="h7-error" role="alert">
            {error}
          </p>
        )}
        <p className="h7-muted">
          Le service d’altimétrie ne détermine ni pente locale détaillée ni nappe. Pour les voisins, routes et masques, consigner une observation datée et faire contrôler sur place.
        </p>
      </div>
    </WriteFieldset>
  );
}

function CompassTools({ projectId, view, onSaved }: { projectId: string; view: DesignReviewView; onSaved: (next: DesignReviewView, text: string) => void }) {
  const c = view.compass.values;
  const str = (k: string) => (c[k] === null || c[k] === undefined ? "" : String(c[k]));
  const [form, setForm] = useState<Record<string, string>>({
    facing: str("facing"),
    source: str("source"),
    facadeReason: str("facadeReason"),
    date: str("date"),
    uncertainty: str("uncertainty"),
    declination: str("declination"),
    declinationSource: str("declinationSource"),
    basis: str("basis"),
  });
  const [confirmed, setConfirmed] = useState(c["confirmed"] === true);
  const [error, setError] = useState<string | null>(null);
  const save = useMutation({
    mutationFn: () => {
      const input: CompassInput = {
        facing: form["facing"] ?? "",
        source: form["source"] ?? "",
        facadeReason: form["facadeReason"] ?? "",
        date: form["date"] ?? "",
        uncertainty: form["uncertainty"] ?? "",
        declination: form["declination"] ?? "",
        declinationSource: form["declinationSource"] ?? "",
        basis: (form["basis"] ?? "") as CompassInput["basis"],
        confirmed,
      };
      return api.putCompass(projectId, input);
    },
    onSuccess: (next) => {
      setError(null);
      onSaved(next, "Références enregistrées ; les calculs directionnels restent suspendus tant que les références manquent.");
    },
    onError: (err) => setError(err instanceof ApiError && err.serverMessage ? err.serverMessage : "Les références n’ont pas pu être enregistrées."),
  });
  const fields: [string, string, string, Record<string, string | number>][] = [
    ["facing", "Azimut de façade (°)", "number", { min: 0, max: 359.999999, step: "any" }],
    ["source", "Source et méthode", "text", {}],
    ["facadeReason", "Motif du choix de façade", "text", {}],
    ["date", "Date de la mesure", "date", {}],
    ["uncertainty", "Incertitude (°)", "number", { min: 0, max: 45, step: "any" }],
    ["declination", "Déclinaison magnétique, est positif (°)", "number", { min: -180, max: 180, step: "any" }],
    ["declinationSource", "Source et époque de la déclinaison", "text", {}],
  ];
  return (
    <section className="v62-card design-compass">
      <h3>Références directionnelles du bâtiment</h3>
      <p className="h7-callout">
        La rotation de la caméra ne change pas la référence spatiale. Les valeurs héritées restent des hypothèses tant que leurs sources ne sont pas confirmées. Aucun déplacement automatique de local.
      </p>
      <WriteFieldset projectId={projectId}>
        <div className="h7-form">
          {fields.map(([k, label, type, attrs]) => (
            <label key={k}>
              {label}
              <input type={type} value={form[k] ?? ""} onChange={(e) => setForm((f) => ({ ...f, [k]: e.target.value }))} {...attrs} />
            </label>
          ))}
          <label>
            Référence du nord
            <select value={form["basis"] ?? ""} onChange={(e) => setForm((f) => ({ ...f, basis: e.target.value }))}>
              <option value="">À préciser</option>
              <option value="magnetic">Magnétique</option>
              <option value="geographic">Géographique</option>
              <option value="grid">Grille / projet</option>
            </select>
          </label>
          <label className="h7-checkbox wide">
            <input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} /> Je confirme la référence de façade et les sources saisies — ce n’est pas une certification
            technique.
          </label>
        </div>
        <div className="h7-actions">
          <button type="button" className="button-primary" disabled={save.isPending} onClick={() => save.mutate()}>
            Enregistrer les références
          </button>
        </div>
      </WriteFieldset>
      {error && (
        <p className="h7-error" role="alert">
          {error}
        </p>
      )}
      <pre className="h7-json">{JSON.stringify({ compass: view.compass.status, natal: view.natal }, null, 2)}</pre>
      <p className="h7-muted">
        La carte temporelle antérieure reste conservée. Le moteur hérité calcule une trame de période et contrôle des saisies ; il ne génère pas de carte natale montagne/eau complète. La trame seule
        n’est pas un diagnostic.
      </p>
    </section>
  );
}

/** `openReport(tab)` : le bilan en ligne, dans l'étape. */
function InlineReport({
  projectId,
  view,
  initialTab = "synthesis",
  onClose,
  onRefresh,
  refreshing,
  onGoto,
  onSaved,
}: {
  projectId: string;
  view: DesignReviewView;
  initialTab?: Tab;
  onClose: () => void;
  onRefresh: () => void;
  refreshing: boolean;
  onGoto: (step: number) => void;
  onSaved: (next: DesignReviewView, text: string) => void;
}) {
  const [tab, setTab] = useState<Tab>(initialTab);
  const masquee = useProjectAccess(projectId).positionMasquee === true;
  const r = view.analysis;
  const [level, setLevel] = useState<string>(r.floors.some((f) => f.id === "rdc") ? "rdc" : (r.floors[0]?.id ?? ""));
  const [roomLevel, setRoomLevel] = useState<string>("");
  const plan = view.plans[level] ?? "";
  return (
    <section id="v62-report-host" className="h7-inline-building-report">
      <main className="v62" id="v62-report">
        <div className="v62-actions">
          <button type="button" className="button-secondary" onClick={onClose}>
            Replier le bilan
          </button>
          <button type="button" className="button-secondary" onClick={() => onGoto(10)}>
            Atelier 10 <IconeAtelier nom="ouvrir" />
          </button>
          <button type="button" className="button-secondary" disabled={refreshing} onClick={onRefresh}>
            Actualiser la revue de conception
          </button>
          <a className="button-secondary" href={api.designReportUrl(projectId)} download>
            Rapport HTML <IconeAtelier nom="telecharger" />
          </a>
        </div>
        <header className="v62-head">
          <div className="v62-kicker">{view.example ? "P.118 · FORMATION, BUREAUX & SERVICES" : `${r.name.toUpperCase()} · ${view.profileLabel.toUpperCase()}`}</div>
          <h1>Bilan Harmony du bâtiment conçu</h1>
          <p>
            Modèle {r.nativeHash} · {r.rooms.length} zones · {r.stale ? "Revue archivée à actualiser" : "Lecture documentaire courante"} · aucune validation technique implicite.
          </p>
        </header>
        <nav className="v62-tabs" aria-label="Bilan du bâtiment">
          {TABS.map(([k, n]) => (
            <button key={k} type="button" className={tab === k ? "active" : ""} aria-pressed={tab === k} onClick={() => setTab(k)}>
              {n}
            </button>
          ))}
        </nav>
        <div dangerouslySetInnerHTML={{ __html: view.html.designTrace }} />
        <div className="v62-tab-content">
          {tab === "synthesis" && (
            <>
              <div dangerouslySetInnerHTML={{ __html: view.html.synthesis }} />
              <section className="v62-card">
                <h2>Actions prioritaires</h2>
                <div className="v62-issues">
                  {r.issues.map((x) => (
                    <article key={x.id} className="v62-issue">
                      <span className="v62-tag">{x.priority}</span>
                      <h3>{x.title}</h3>
                      <p>{x.body}</p>
                      <button type="button" className="button-secondary" onClick={() => onGoto(x.step)}>
                        Étape {String(x.step).padStart(2, "0")} <IconeAtelier nom="ouvrir" />
                      </button>
                    </article>
                  ))}
                  {!r.issues.length && <p>Aucune réserve calculée ; la validation humaine reste requise.</p>}
                </div>
              </section>
            </>
          )}
          {tab === "levels" && (
            <section className="v62-card">
              <h2>Lecture par niveau</h2>
              <label className="v62-select">
                Niveau
                <select value={level} onChange={(e) => setLevel(e.target.value)}>
                  {r.floors.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name}
                    </option>
                  ))}
                </select>
              </label>
              {plan ? (
                <div className="v62-plan" dangerouslySetInnerHTML={{ __html: plan }} />
              ) : (
                <p className="v62-alert">Aucun contour exploitable : importez une parcelle et dessinez l’emprise dans l’Atelier.</p>
              )}
              <div className="v62-actions">
                {plan ? (
                  <a className="button-secondary" href={api.planUrl(projectId, level)} download>
                    Plan de lecture SVG <IconeAtelier nom="telecharger" />
                  </a>
                ) : (
                  <button type="button" className="button-secondary" disabled>
                    Plan de lecture SVG <IconeAtelier nom="telecharger" />
                  </button>
                )}
                <button type="button" className="button-secondary" onClick={() => onGoto(10)}>
                  Agrandir dans l’Atelier 10
                </button>
              </div>
              <div dangerouslySetInnerHTML={{ __html: view.html.levelTable }} />
            </section>
          )}
          {tab === "rooms" && (
            <section className="v62-card">
              <h2>Locaux : dessin, objectifs et lecture d’usage</h2>
              <label className="v62-select">
                Niveau
                <select value={roomLevel} onChange={(e) => setRoomLevel(e.target.value)}>
                  <option value="">Tous les niveaux</option>
                  {r.floors.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name}
                    </option>
                  ))}
                </select>
              </label>
              <p>
                Les contacts de portes / baies sont indicatifs (tolérance 0,65 m aux limites de zones), sans simulation de parcours ou de lumière. Les capacités sont celles des libellés, non un
                effectif contrôlé.
              </p>
              <div dangerouslySetInnerHTML={{ __html: view.html.rooms[roomLevel] ?? view.html.rooms[""] ?? "" }} />
            </section>
          )}
          {tab === "assumptions" && (
            <>
              <section className="v62-card">
                <h2>Hypothèses de travail, pas faits observés</h2>
                <div dangerouslySetInnerHTML={{ __html: view.html.assumptions }} />
              </section>
              <section className="v62-card">
                <h2>MapTiler — repérage et collecte</h2>
                {masquee ? (
                  <p data-position-masquee>{POSITION_MASQUEE}</p>
                ) : view.georeference ? (
                  <p>
                    Centre calculé : latitude <b>{fmt(view.georeference.latitude, 7)}</b>, longitude <b>{fmt(view.georeference.longitude, 7)}</b>
                    {view.georeference.projectNorth !== null ? <> · nord géographique à {fmt(view.georeference.projectNorth, 3)}° du +Y de la grille</> : null}. Référence source sous hypothèse. Une
                    carte chargée n’est pas une validation des limites.
                  </p>
                ) : (
                  <p>Géoréférencement à documenter dans Parcelle ou l’étude solaire.</p>
                )}
                {!masquee && <MapCollect projectId={projectId} view={view} onSaved={onSaved} />}
                {!masquee && <SiteObservationForm projectId={projectId} view={view} onSaved={onSaved} />}
              </section>
              <div dangerouslySetInnerHTML={{ __html: view.html.sources }} />
            </>
          )}
          {tab === "flow" && (
            <section className="v62-card">
              <h2>Contrôle de transmission du dossier actif</h2>
              <div dangerouslySetInnerHTML={{ __html: view.html.audit }} />
              <p>Ce tableau est un contrôle du dossier à la date de l’édition, pas un compte-rendu de tests indépendants du logiciel.</p>
              {view.review && (
                <p className="h7-muted">
                  Revue archivée : {view.review.name} · {new Date(view.review.at).toLocaleString(LOCALE)} · modèle {view.review.modelSignature} · {view.review.counts.rooms} zones ·{" "}
                  {accord(view.history.length, "revue antérieure.", "revues antérieures.")}
                </p>
              )}
              {view.conflicts.length > 0 && (
                <>
                  <h3>Textes manuels préservés</h3>
                  <p>Comparez les propositions et les champs conservés. L’acceptation remplace uniquement le champ choisi, avec archive.</p>
                  <TextConflictsTable projectId={projectId} conflicts={view.conflicts} />
                </>
              )}
              <h3>Derniers événements</h3>
              {view.events.length ? (
                <div className="v62-table-wrap">
                  <table className="v62-table v62-events">
                    <thead>
                      <tr>
                        <th scope="col">Date</th>
                        <th scope="col">Source</th>
                        <th scope="col">Transmission</th>
                      </tr>
                    </thead>
                    <tbody>
                      {view.events.map((e, i) => (
                        <tr key={`${e.at}-${i}`}>
                          <td>{new Date(e.at).toLocaleString(LOCALE)}</td>
                          <td>{EVENT_SOURCE[e.kind] ?? e.kind}</td>
                          <td>
                            {e.label}
                            <small className="h7-muted"> · {e.detail}</small>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="h7-muted">Aucun événement daté de transmission pour ce dossier.</p>
              )}
            </section>
          )}
        </div>
      </main>
    </section>
  );
}

/** `designHTML(p)` : le pli de l'étape, avec le bilan en ligne et les outils directionnels. */
export function DesignReviewFold({ projectId, roomsAction = false, request = null }: { projectId: string; roomsAction?: boolean; /** Demande venue du panneau de l'exemple (« Lire le bilan du bâtiment conçu », « Voir les capacités et ambiances ») : pli ouvert, bilan affiché sur l'onglet voulu. */ request?: { action: "building" | "rooms"; nonce: number } | null }) {
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const query = useQuery({ queryKey: ["design-review", projectId], queryFn: () => api.getDesignReview(projectId) });
  const [open, setOpen] = useState(false);
  const [report, setReport] = useState(false);
  const [reportTab, setReportTab] = useState<Tab>("synthesis");
  const foldRef = useRef<HTMLDetailsElement>(null);
  // La demande peut arriver avant le bilan (requête encore en cours, pli pas encore monté) : elle est traitée une fois, dès que le pli existe.
  const handledNonce = useRef<number | null>(null);
  const ready = Boolean(query.data);
  const requestedFromHome = searchParams.get("bilan") === "1";
  useEffect(() => {
    const nonce = request?.nonce ?? -1;
    if ((!request && !requestedFromHome) || !ready || handledNonce.current === nonce) return;
    setOpen(true);
    setReportTab(request?.action === "rooms" ? "rooms" : "synthesis");
    setReport(true);
    // Dans la sous-page « Harmonie du bâtiment », le bilan vit dans un pli (`#ah84-bilan`) : il s'ouvre aussi.
    const enclosing = foldRef.current?.closest<HTMLDetailsElement>("details.ah84-fold");
    if (enclosing && !enclosing.open) enclosing.open = true;
    const id = window.setTimeout(() => {
      handledNonce.current = nonce;
      foldRef.current?.scrollIntoView({ block: "start", behavior: "instant" });
      if (requestedFromHome) foldRef.current?.querySelector<HTMLElement>("summary")?.focus({ preventScroll: true });
    }, 50);
    return () => window.clearTimeout(id);
  }, [request, ready, requestedFromHome]);
  const [compass, setCompass] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const refresh = useMutation({
    mutationFn: () => api.refreshDesignReview(projectId),
    onSuccess: (next) => {
      queryClient.setQueryData(["design-review", projectId], next);
      void queryClient.invalidateQueries({ queryKey: ["design-review-status", projectId] });
      void queryClient.invalidateQueries({ queryKey: ["concept-preview", projectId] });
      void queryClient.invalidateQueries({ queryKey: ["project", projectId] });
      void queryClient.invalidateQueries({ queryKey: ["history"] });
      setToast("Bilan de conception actualisé sans lever les réserves.");
    },
    onError: () => setToast("La revue de conception n’a pas pu être actualisée."),
  });
  function adopt(next: DesignReviewView, text: string) {
    queryClient.setQueryData(["design-review", projectId], next);
    void queryClient.invalidateQueries({ queryKey: ["steps", projectId] });
    void queryClient.invalidateQueries({ queryKey: ["design-review-status", projectId] });
    void queryClient.invalidateQueries({ queryKey: ["concept-preview", projectId] });
    void queryClient.invalidateQueries({ queryKey: ["project", projectId] });
    setToast(text);
  }
  function goto(step: number) {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.set("etape", String(step));
      return next;
    });
  }
  const v = query.data;
  if (!v) return null;
  const r = v.analysis;
  return (
    <>
      <details className="h7-fold design-review-fold" open={open} onToggle={(e) => setOpen((e.target as HTMLDetailsElement).open)} ref={foldRef}>
        <summary tabIndex={0}>Bilan Harmonie du bâtiment conçu · modèle {r.nativeHash}</summary>
        <div className="h7-fold-body">
          <p>
            {r.floors.length} niveaux et {r.rooms.length} zones analysables depuis le modèle courant. Les réserves de la version précédente restent conservées ; les améliorations figurent dans les
            propositions de cette étape.
          </p>
          {r.stale && <p className="v62-alert">Une donnée analysée a changé depuis la revue archivée : revue à actualiser.</p>}
          <div className="h7-actions">
            <button
              type="button"
              className="button-secondary"
              aria-pressed={report}
              onClick={() => {
                setReportTab("synthesis");
                setReport((o) => !o);
              }}
            >
              Lire le bilan du bâtiment
            </button>
            {roomsAction && (
              <button
                type="button"
                className="button-secondary"
                onClick={() => {
                  setReportTab("rooms");
                  setReport(true);
                }}
              >
                Capacités & ambiances des espaces
              </button>
            )}
            <a className="button-secondary" href={api.designReportUrl(projectId)} download>
              Exporter le bilan HTML
            </a>
            <button type="button" className="button-secondary" aria-pressed={compass} onClick={() => setCompass((o) => !o)}>
              Outils directionnels documentés
            </button>
          </div>
          <p className="h7-muted">
            Ba Zhai et Étoiles Volantes ne sont pas utilisés pour noter le site. Les références insuffisantes suspendent les calculs directionnels, et aucune carte natale complète n’est inventée.
          </p>
          {compass && <CompassTools projectId={projectId} view={v} onSaved={adopt} />}
        </div>
      </details>
      {report && (
        <InlineReport
          key={reportTab}
          projectId={projectId}
          view={v}
          initialTab={reportTab}
          onClose={() => setReport(false)}
          onRefresh={() => refresh.mutate()}
          refreshing={refresh.isPending}
          onGoto={goto}
          onSaved={adopt}
        />
      )}
      <style>{v.css}</style>
      <HarmonieToast text={toast} onDone={() => setToast(null)} />
    </>
  );
}
