/**
 * Panneau « Modifications et problèmes » (cahier §5.7, UX3) : file des lots avec leur état (local, envoi,
 * synchronisé, conflit, refusé) et la décision attendue, journal du projet, problèmes du modèle (références à
 * réparer, ouvertures sans hôte, écarts d'import), et le bilan du serveur (réserves Harmonie, revue périmée,
 * documents à régénérer). Les problèmes ne sont jamais corrigés en silence : chaque ligne mène à l'objet.
 */
import { useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { champsEnConflit, interferences, nomSaisi, objetsEnPenteNonEvalues, reprendreChamps, type ChampEnConflit, type Commande, type Enveloppe, type Interference, type LotEnAttente, type ModeleAtelier, type TypeProbleme, accord } from "@parcours/atelier-model";
import { libelleChamp, uniteDe, valeurLisible, volumeEcrit } from "./libelles-champs";
import { api, type ProjectComment } from "../../../../lib/api";
import { useProjectAccess } from "../../../../lib/access";
import { declenche, propsRaccourci } from "../../../collaboration/commandes-collaboration";
import { IconeCollaboration, RaccourciCollaboration } from "../../../collaboration/IconeCollaboration";
import type { InstantaneClient } from "../../bus/atelier-client";
import { LOCALE } from "../../../../lib/i18n";
import { MotifRefus, NomObjet } from "../../../../components/NomObjet";
import { viderSiInchange } from "../../../../lib/saisie-gardee";
import { repriseDuLot } from "./modification/reprise";

export interface PropsModifications {
  projectId: string;
  instantane: InstantaneClient;
  readOnly: boolean;
  onDecider: (requestId: string, decision: "rejouer" | "abandonner") => void;
  onAller: (objetId: string) => void;
  /** Ouvre l'état du modèle à une révision passée, en lecture seule. */
  onConsulterRevision?: (revision: number) => void;
  /** Reprise champ par champ d'un lot en conflit (D-128) : le lot est abandonné, les champs choisis repartent. */
  onReprendre?: (requestId: string, commandes: Commande[], label: string) => void;
  /** Saisie d'une fiche remise dans cette fiche : elle y montre les valeurs des deux côtés, puis le lot est abandonné. */
  onReprendreFiche?: (lot: LotEnAttente) => void;
}

const ETATS_LOT: Record<string, string> = { local: "En attente d'envoi", synchronisation: "Envoi…", synchronise: "Enregistré", conflit: "Conflit", refuse: "Refusé" };
const TYPES: Record<TypeProbleme, string> = {
  "hote-introuvable": "Ouverture sans mur hôte",
  "niveau-arrivee-absent": "Niveau d'arrivée absent",
  "aire-ecart": "Écart d'aire à l'import",
  "role-inconnu": "Rôle inconnu",
  "reference-a-reparer": "Référence à réparer",
  "sans-correspondance": "Sans correspondance à l'import",
  "piece-non-fermee": "Pièce non fermée",
  import: "Import",
  "collision-mecanique": "Collision pièce / bâtiment",
  regle: "Règle de conception non tenue",
  reseau: "Connexion de réseau incompatible",
};

export function Modifications({ projectId, instantane, readOnly, onDecider, onAller, onConsulterRevision, onReprendre, onReprendreFiche }: PropsModifications) {
  const etat: ModeleAtelier = instantane.etat;
  const bilan = useQuery({ queryKey: ["atelier-problemes", projectId, instantane.revisionServeur], queryFn: () => api.getAtelierProblemes(projectId), retry: false, enabled: instantane.chargement === "pret" });
  const lots = [...instantane.lots].reverse();
  const problemes = Object.values(etat.problemes);
  const parType = new Map<string, typeof problemes>();
  for (const p of problemes) parType.set(p.type, [...(parType.get(p.type) ?? []), p]);
  const journal = [...instantane.journal].reverse().slice(0, 30);
  // Commentaires attachés aux entrées du journal (D-055) : lus à l'ouverture du journal.
  const [journalOuvert, setJournalOuvert] = useState(false);
  const commentaires = useQuery({ queryKey: ["comments", projectId, "atelier"], queryFn: () => api.listComments(projectId, null), enabled: journalOuvert, retry: false });
  const parRevision = new Map<number, ProjectComment[]>();
  for (const c of commentaires.data ?? []) if (c.atelierRevision != null) parRevision.set(c.atelierRevision, [...(parRevision.get(c.atelierRevision) ?? []), c]);

  return (
    <section className="modifications" aria-label="Modifications et problèmes">
      <h3>Modifications</h3>
      <p className="mod-revision">
        Révision {instantane.revisionServeur}
        {instantane.revision !== instantane.revisionServeur && <> · {instantane.revision - instantane.revisionServeur} en attente</>}
        {instantane.envoiEnCours && <> · envoi…</>}
      </p>
      {lots.length > 0 && (
        <ul className="mod-lots" aria-label="Lots en attente">
          {lots.map((l) => (
            <li key={l.enveloppe.requestId} className={`lot lot-${l.etat}`}>
              <span className="lot-label">{l.enveloppe.label}</span>
              <span className="lot-etat">{ETATS_LOT[l.etat] ?? l.etat}</span>
              {(l.etat === "conflit" || l.etat === "refuse") && (
                <>
                  {l.detail && typeof l.detail["message"] === "string" && <span className="lot-detail"><MotifRefus nomDe={(id) => nomDans(etat, id)} message={l.detail["message"]} /></span>}
                  <span className="lot-actions">
                    {l.etat === "conflit" && !(onReprendreFiche && repriseDuLot(etat, l)) && <button type="button" disabled={readOnly} onClick={() => onDecider(l.enveloppe.requestId, "rejouer")}>Rejouer sur la version actuelle</button>}
                    <button type="button" disabled={readOnly} onClick={() => onDecider(l.enveloppe.requestId, "abandonner")}>Abandonner</button>
                  </span>
                  {l.etat === "conflit" && onReprendreFiche && !readOnly && repriseDuLot(etat, l) && <button type="button" data-reprendre-fiche onClick={() => onReprendreFiche(l)}>Reprendre dans la fiche</button>}
                  {l.etat === "conflit" && onReprendre && !readOnly && !repriseDuLot(etat, l) && <ResolutionChamps etat={etat} enveloppe={l.enveloppe} onReprendre={onReprendre} />}
                </>
              )}
            </li>
          ))}
        </ul>
      )}
      <details className="mod-journal" onToggle={(e) => setJournalOuvert(e.currentTarget.open)}>
        <summary>Journal ({instantane.journal.length})</summary>
        <a className="lien journal-export" href={`/projects/${projectId}/atelier/journal.csv`} download data-export-journal>
          Exporter l'historique (CSV)
        </a>
        <ol>
          {journal.map((j) => (
            <li key={j.id}>
              <span className={`journal-kind journal-${j.kind}`}>{j.kind === "annulation" ? "Annulé" : j.kind === "retablissement" ? "Rétabli" : "Fait"}</span> {j.label} <span className="nav-detail">r{j.resultRevision}</span>
              {onConsulterRevision && j.resultRevision < instantane.revisionServeur && (
                <button type="button" className="lien journal-consulter" data-consulter-revision={j.resultRevision} onClick={() => onConsulterRevision(j.resultRevision)}>
                  Consulter
                </button>
              )}
              <FilEntree projectId={projectId} revision={j.resultRevision} commentaires={parRevision.get(j.resultRevision) ?? []} />
            </li>
          ))}
        </ol>
      </details>

      <h3>Problèmes</h3>
      {problemes.length === 0 ? (
        <p className="nav-vide">Aucun problème dans le modèle.</p>
      ) : (
        [...parType].map(([type, liste]) => (
          <details key={type} className="mod-problemes">
            <summary>
              {TYPES[type as TypeProbleme] ?? type} <span className="nav-detail">{liste.length}</span>
            </summary>
            <ul>
              {liste.slice(0, 100).map((p) => (
                <li key={p.id}>
                  {p.objetId && etat.objets[p.objetId] ? (
                    <button type="button" className="lien" onClick={() => onAller(p.objetId!)}>{p.message}</button>
                  ) : (
                    p.message
                  )}
                </li>
              ))}
            </ul>
          </details>
        ))
      )}
      {!!bilan.data?.collisions?.length && (
        <details className="mod-problemes mod-collisions" open>
          <summary>
            Collisions d'architecture <span className="nav-detail">{bilan.data.collisions.length}</span>
          </summary>
          <ul>
            {bilan.data.collisions.slice(0, 100).map((c) => (
              <li key={`${c.type}:${c.objets.join(",")}`} data-collision={c.type}>
                {etat.objets[c.objets[0]!] ? <button type="button" className="lien" onClick={() => onAller(c.objets[0]!)}>{c.message}</button> : c.message}
              </li>
            ))}
          </ul>
        </details>
      )}
      <ControleInterferences etat={etat} onAller={onAller} />
      {bilan.data?.classesIfc && bilan.data.classesIfc.length > 0 && (
        <details className="mod-problemes" open data-classes-ifc={bilan.data.classesIfc.length}>
          <summary>
            Classes IFC à vérifier (annexe C) <span className="nav-detail">{bilan.data.classesIfc.length}</span>
          </summary>
          <ul>
            {bilan.data.classesIfc.slice(0, 100).map((c) => (
              <li key={c.objetId}>{etat.objets[c.objetId] ? <button type="button" className="lien" onClick={() => onAller(c.objetId)}>{c.message}</button> : c.message}</li>
            ))}
          </ul>
        </details>
      )}
      {bilan.data && (
        <div className="mod-bilan">
          <h4>Revue et documents</h4>
          <ul>
            <li>Réserves Harmonie : {bilan.data.bilan.reserves}{bilan.data.bilan.reservesPrioritaires ? ` dont ${accord(bilan.data.bilan.reservesPrioritaires, "prioritaire")}` : ""}</li>
            <li>Écarts d'audit : {bilan.data.bilan.ecartsAudit}</li>
            {bilan.data.bilan.reviewStale && <li className="mod-alerte">La revue de conception est à relancer : le modèle a changé depuis.</li>}
            {bilan.data.documentsPerimes.map((d) => <li key={d.kind} className="mod-alerte">Document à régénérer : {d.label}</li>)}
          </ul>
        </div>
      )}
    </section>
  );
}

/** Fil de commentaires d'une entrée du journal (D-055) : lecture pour tous, écriture pour qui peut commenter. */
function FilEntree({ projectId, revision, commentaires }: { projectId: string; revision: number; commentaires: ProjectComment[] }) {
  const queryClient = useQueryClient();
  const [ouvert, setOuvert] = useState(false);
  const [texte, setTexte] = useState("");
  const [erreur, setErreur] = useState<string | null>(null);
  const [envoi, setEnvoi] = useState(false);
  // Audience (écart E1) : réservé à l'équipe par défaut ; un lecteur écrit toujours pour tout le projet (serveur).
  const acces = useProjectAccess(projectId);
  const equipe = acces.known && (acces.role === "proprietaire" || acces.role === "editeur");
  const [lecteurs, setLecteurs] = useState(false);
  const texteCourant = useRef(texte);
  texteCourant.current = texte;
  const envoyer = async () => {
    const corps = texte.trim();
    if (!corps) return;
    setEnvoi(true);
    setErreur(null);
    try {
      await api.addComment(projectId, corps, null, null, revision, equipe && lecteurs ? "projet" : undefined);
      if (viderSiInchange(corps)(texteCourant.current) === "") { setTexte(""); setLecteurs(false); }
      await queryClient.invalidateQueries({ queryKey: ["comments", projectId] });
    } catch (err) {
      setErreur(err instanceof Error ? err.message : "Commentaire non enregistré.");
    } finally {
      setEnvoi(false);
    }
  };
  return (
    <>
      <button type="button" className="lien journal-commenter" data-commenter-revision={revision} aria-expanded={ouvert} onClick={() => setOuvert(!ouvert)}>
        {commentaires.length ? `Commentaires (${commentaires.length})` : "Commenter"}
      </button>
      {ouvert && (
        <div className="journal-fil" data-fil-revision={revision}>
          {commentaires.length > 0 && (
            <ul>
              {commentaires.map((c) => (
                <li key={c.id}>
                  <span className="nav-detail">{c.authorEmail} · {new Date(c.createdAt).toLocaleString(LOCALE, { dateStyle: "short", timeStyle: "short" })}</span> {c.body}
                </li>
              ))}
            </ul>
          )}
          <form onSubmit={(e) => { e.preventDefault(); void envoyer(); }}>
            <label className="sr-only" htmlFor={`fil-${revision}`}>Commentaire sur la révision {revision}</label>
            <textarea id={`fil-${revision}`} rows={2} maxLength={4000} value={texte} onChange={(e) => setTexte(e.target.value)} onKeyDown={(e) => {
              e.stopPropagation();
              // Règle d'or : Alt+Maj+1 coche ou décoche « Visible par les lecteurs » depuis le champ.
              if (equipe && declenche(e, "visible-lecteurs")) { e.preventDefault(); setLecteurs((v) => !v); }
            }} placeholder={`Commentaire sur la révision ${revision}`} />
            {equipe && (
              <label className="journal-audience">
                <input type="checkbox" checked={lecteurs} onChange={(e) => setLecteurs(e.target.checked)} data-comment-audience {...propsRaccourci("visible-lecteurs")} />
                <IconeCollaboration commande="visible-lecteurs" /> Visible par les lecteurs <RaccourciCollaboration commande="visible-lecteurs" />
              </label>
            )}
            <button type="submit" disabled={envoi || !texte.trim()}>Publier</button>
            {erreur && <p className="ver-erreur" role="alert">{erreur}</p>}
          </form>
        </div>
      )}
    </>
  );
}

/**
 * Contrôle d'interférence à la demande (D-124, DA-03-12) : corps (solides, poteaux, murs, dalles) qui occupent un
 * même volume — un solide contre tout corps, deux poteaux. Le résultat vaut pour l'état contrôlé ; rien n'est corrigé.
 */
function ControleInterferences({ etat, onAller }: { etat: ModeleAtelier; onAller: (objetId: string) => void }) {
  const [controle, setControle] = useState<{ liste: Interference[]; enPente: string[] } | null>(null);
  const resultat = controle?.liste ?? null;
  const enPente = controle?.enPente ?? [];
  // Un nom porté par plusieurs objets s'écrit une fois, avec leur nombre ; chacun reste atteignable sous ce nom.
  const enPenteParNom = new Map<string, string[]>();
  for (const id of enPente) {
    const o = etat.objets[id];
    const nom = o && "nom" in o.params && o.params.nom ? o.params.nom : id;
    enPenteParNom.set(nom, [...(enPenteParNom.get(nom) ?? []), id]);
  }
  const lienVers = (id: string, texte: string) => (etat.objets[id] ? <button type="button" className="lien" onClick={() => onAller(id)}>{texte}</button> : texte);
  return (
    <details className="mod-problemes" data-interferences>
      <summary>
        Interférences entre corps {resultat && <span className="nav-detail">{resultat.length}</span>}
      </summary>
      <button type="button" className="lien" data-interferences-controler onClick={() => setControle({ liste: interferences(etat), enPente: objetsEnPenteNonEvalues(etat) })}>
        {resultat ? "Contrôler à nouveau" : "Contrôler les interférences"}
      </button>
      {enPente.length > 0 && (
        <details data-interferences-en-pente>
          <summary className="mod-alerte">{accord(enPente.length, "objet en pente n'est pas évalué", "objets en pente ne sont pas évalués")}</summary>
          <ul>
            {[...enPenteParNom].map(([nom, ids]) => (
              <li key={nom} translate="no">
                {ids.length === 1 ? lienVers(ids[0]!, nom) : (
                  <details>
                    <summary>{`${nom}, ${ids.length}`}</summary>
                    <ul>{ids.map((id) => <li key={id}>{lienVers(id, id)}</li>)}</ul>
                  </details>
                )}
              </li>
            ))}
          </ul>
        </details>
      )}
      {resultat && resultat.length === 0 && <p className="nav-detail" data-interferences-aucune>Aucun volume commun entre corps contrôlés.</p>}
      {resultat && resultat.length > 0 && (
        <ul>
          {resultat.slice(0, 300).map((i) => (
            <li key={i.objets.join("|")} data-interference={i.objets.join("|")}>
              {i.objets.map((id, k) => (
                <span key={id}>
                  {k > 0 && " et "}
                  {etat.objets[id] ? <button type="button" className="lien" onClick={() => onAller(id)}>{id}</button> : id}
                </span>
              ))}
              {` : ${volumeEcrit(i.volume)} m³ en commun`}
            </li>
          ))}
        </ul>
      )}
    </details>
  );
}

const nomDans = (etat: ModeleAtelier, id: string): string | null => { const o = etat.objets[id]; return o ? nomSaisi(o) : null; };

/** Une valeur en présence, dans la langue de l'inspecteur ; un champ absent d'un côté se voit comme tel. */
const valeurDe = (classe: string, c: ChampEnConflit, v: unknown, params: Record<string, unknown>) =>
  v === undefined ? "—" : v === null ? "non renseigné" : <>{valeurLisible(classe, c.champ, v)}{typeof v === "number" ? ` ${uniteDe(classe, c.champ, params)}`.trimEnd() : ""}</>;

/**
 * Aide à la résolution champ par champ (D-128, DA-21-02) : pour un lot de modifications d'objets en conflit, chaque
 * champ voulu face à la valeur actuelle ; les champs qui s'appliquent encore sont cochés ; « Reprendre » abandonne le
 * lot et envoie les seuls champs cochés. Rien n'est fusionné sans ce choix.
 */
function ResolutionChamps({ etat, enveloppe, onReprendre }: { etat: ModeleAtelier; enveloppe: Enveloppe; onReprendre: NonNullable<PropsModifications["onReprendre"]> }) {
  const champs = champsEnConflit(etat, enveloppe);
  const [choisis, setChoisis] = useState<Set<string> | null>(null);
  if (!champs?.length) return null;
  const classeDe = (c: ChampEnConflit) => etat.objets[c.objetId]?.classe ?? "";
  const paramsDe = (c: ChampEnConflit) => (etat.objets[c.objetId]?.params ?? {}) as unknown as Record<string, unknown>;
  const actifs = choisis ?? new Set(champs.filter((c) => c.applicable).map((c) => c.cle));
  const commandes = reprendreChamps(enveloppe, actifs);
  return (
    <details className="lot-champs" data-resolution-champs={champs.length}>
      <summary>Résoudre champ par champ</summary>
      <ul>
        {champs.map((c) => (
          <li key={c.cle} data-champ-conflit={c.cle}>
            <label className="case">
              <input type="checkbox" disabled={!c.objetPresent} checked={actifs.has(c.cle)} onChange={(e) => { const n = new Set(actifs); if (e.target.checked) n.add(c.cle); else n.delete(c.cle); setChoisis(n); }} />
              <NomObjet id={c.objetId} nom={nomDans(etat, c.objetId)} /> · <span>{`${libelleChamp(classeDe(c), c.champ)} : le mien`}</span> {valeurDe(classeDe(c), c, c.mien, paramsDe(c))}, actuel {c.objetPresent ? valeurDe(classeDe(c), c, c.serveur, paramsDe(c)) : "objet supprimé"}
              {!c.applicable && c.objetPresent && <span className="nav-detail"> — ne s'applique plus</span>}
            </label>
          </li>
        ))}
      </ul>
      <button type="button" disabled={!commandes.length} data-reprendre-champs onClick={() => onReprendre(enveloppe.requestId, commandes, `${enveloppe.label} (champs repris)`)}>
        Reprendre les champs cochés
      </button>
    </details>
  );
}
