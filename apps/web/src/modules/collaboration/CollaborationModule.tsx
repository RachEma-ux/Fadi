import { ProjectAssistantPolicy } from "./ProjectAssistantPolicy";
/**
 * Module Collaboration — accès et partage (propriétaire, votre rôle, membres
 * invités par leur adresse : lecteur ou éditeur, droits vérifiés par le
 * serveur à chaque requête), état de synchronisation du modèle (révision,
 * écritures), journal des révisions relu depuis les dates portées par les
 * données, et fil de commentaires du projet (par étape ou général). Rien
 * n'est simulé : ce qui n'existe pas (verrou d'édition, résolution assistée
 * des conflits) est annoncé tel quel.
 */
import { useEffect, useState, type FormEvent } from "react";
import { useMutation, useMutationState, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "react-router-dom";
import { accountApi, api, ApiError, canComment, ROLE_LABEL, type CommentAudience, type InvitationCreated, type MemberRole, type ProjectComment, type ProjectMember } from "../../lib/api";
import { useProjectAccess } from "../../lib/access";
import { useOnline } from "../../components/SyncIndicator";
import { apiMessage, ConfirmDialog, CopyLink } from "../../components/comptes/ComptesUI";
import { MUTATION_KEYS, adoptComment, type CommentVars } from "../../lib/mutations";
import { LOCALE, NOMBRES } from "../../lib/i18n";
import { SectionPliable } from "../../components/SectionPliable";
import { brouillonGarde, cleBrouillonGarde, confierBrouillonGarde, viderBrouillonGarde } from "../../lib/saisie-gardee";
import { useBrouillonGarde } from "../../lib/use-saisie-gardee";
import { cheminVarianteStudio } from "../studio/routes-studio";
import { declenche, propsRaccourci, type CommandeCollaboration } from "./commandes-collaboration";
import { IconeCollaboration, RaccourciCollaboration } from "./IconeCollaboration";
import { ParticipantsSection } from "./Participants";
import { RevuesExternes } from "./RevuesExternes";
import { HistoriqueProjet } from "./HistoriqueProjet";
import { InvitationProjet } from "./InvitationProjet";
import { rolesLisibles } from "./participants-api";
import { CommunicationPanel } from "./communication/CommunicationPanel";
import { DemandesPanel, ResponsabilitesPanel } from "./communication/DemandesPanel";
import { ActivitePanel, RevuesPanel } from "./communication/ActivitePanel";
import { accord } from "@parcours/atelier-model";

const pad2 = (n: number) => String(n).padStart(2, "0");
const KIND_LABEL: Record<string, string> = {
  projet: "Projet",
  harmonie: "Harmonie",
  programme: "Programme",
  modele: "Modèle",
  parcelle: "Parcelle",
  revue: "Revue",
  maptiler: "MapTiler",
  document: "Document",
  commentaire: "Commentaire",
};

/** Droit par lequel un compte voit la position du terrain. */
const PAR_QUEL_DROIT = { concepteur: "éditeur", export: "export accordé", documents: "documents qui lui sont remis" } as const;

/** Dit au propriétaire ce que le retrait efface chez le membre, et ce qu'il ne peut pas reprendre. */
const COPIES = "Les copies gardées par son navigateur s’effacent à sa prochaine ouverture du projet, dans la minute s’il est ouvert ; un fichier déjà téléchargé ne peut pas être repris.";

const NOUVEAU_COMMENTAIRE = { texte: "", lecteurs: false };
const cleCommentaire = (projectId: string, stepNumber: number | null) => cleBrouillonGarde(projectId, "commentaire", stepNumber);
const cleReponse = (projectId: string, parentId: string | null) => cleBrouillonGarde(projectId, "reponse", parentId);
const cleDuCommentaire = (v: CommentVars) => (v.parentId ? cleReponse(v.projectId, v.parentId) : cleCommentaire(v.projectId, v.stepNumber));

/**
 * Fil de commentaires (projet entier ou une étape) : liste en fils (réponses rattachées à leur commentaire d'origine), ajout, réponse, suppression par l'auteur.
 * Audience (écart E1) : un nouveau commentaire est réservé à l'équipe (propriétaire et éditeurs) sauf « Visible par les lecteurs » ;
 * l'auteur ou le propriétaire change l'audience d'un fil. Le serveur filtre ce que chacun reçoit : un lecteur n'a jamais un fil de l'équipe.
 */
export function CommentThread({ projectId, stepNumber, comments, compact = false, onErreur }: { projectId: string; stepNumber: number | null; comments: ProjectComment[]; compact?: boolean;
  /** Dernier refus (publication, audience, suppression), ou `null` : la section repliée le dit dans son résumé. */
  onErreur?: (message: string | null) => void }) {
  const queryClient = useQueryClient();
  const [{ texte: draft, lecteurs: visibleToReaders }, setNouveau] = useBrouillonGarde(cleCommentaire(projectId, stepNumber), NOUVEAU_COMMENTAIRE, (v) => v.texte.trim() !== "");
  // Une réponse commencée avant de quitter l'écran se retrouve ouverte, sous son commentaire.
  const [choisi, setReplyTo] = useState<string | null | undefined>(undefined);
  const replyTo = choisi === undefined ? comments.find((c) => brouillonGarde(cleReponse(projectId, c.id)))?.id ?? null : choisi;
  const [replyDraft, setReplyDraft] = useBrouillonGarde(cleReponse(projectId, replyTo), "");
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { onErreur?.(error); }, [error, onErreur]);
  // Accès support (D-2) : lecture seule, sans commentaire — ni formulaire, ni bouton « Répondre ».
  const access = useProjectAccess(projectId);
  const mayComment = canComment(access.role);
  // Propriétaire et éditeurs choisissent l'audience ; un lecteur écrit toujours pour tout le projet.
  const inTeam = access.known && (access.role === "proprietaire" || access.role === "editeur");
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ["collaboration", projectId] });
    void queryClient.invalidateQueries({ queryKey: ["comments", projectId] });
  };
  const add = useMutation({
    mutationKey: MUTATION_KEYS.comment,
    mutationFn: (v: CommentVars) => {
      // L'envoi part : la file ne garde qu'une publication suspendue, recharger maintenant perdrait le texte.
      confierBrouillonGarde(cleDuCommentaire(v), false);
      return api.addComment(v.projectId, v.body, v.stepNumber, v.parentId ?? null, null, v.audience);
    },
    onSuccess: (created, v) => {
      // Afficher uniquement le commentaire réellement accepté par l'API, puis relire les fils après l'écriture
      // (une lecture partie avant la publication est annulée, `adoptComment`).
      // Seul le texte envoyé est retiré, l'écran affiché ou non ; un message commencé pendant l'envoi reste, dans son fil.
      const { parentId } = v;
      if (parentId) {
        if (viderBrouillonGarde<string>(cleReponse(v.projectId, parentId), (t) => t.trim() === v.body)) setReplyTo((r) => (r === undefined || r === parentId ? null : r));
      } else viderBrouillonGarde<typeof NOUVEAU_COMMENTAIRE>(cleCommentaire(v.projectId, v.stepNumber), (n) => n.texte.trim() === v.body);
      setError(null);
      void adoptComment(queryClient, created, v);
    },
    // Hors ligne, la publication attend dans une file qui survit au rechargement.
    onMutate: (v) => confierBrouillonGarde(cleDuCommentaire(v), true),
    onError: (err, v) => {
      confierBrouillonGarde(cleDuCommentaire(v), false);
      setError(err instanceof ApiError && err.serverMessage ? err.serverMessage : "Le commentaire n’a pas pu être enregistré.");
    },
  });
  // Publication déjà partie, ou en attente du réseau, avant que l'écran ne soit quitté : le même texte ne repart pas.
  const partis = useMutationState({ filters: { mutationKey: MUTATION_KEYS.comment, status: "pending" }, select: (m) => ({ v: m.state.variables as CommentVars | undefined, attend: m.state.isPaused }) });
  const parti = (body: string, parentId: string | null) => partis.find(({ v }) => v?.projectId === projectId && v.body === body.trim() && (v.parentId ?? null) === parentId && (parentId !== null || v.stepNumber === stepNumber));
  const nouveauParti = parti(draft, null);
  const audience = useMutation({
    mutationFn: ({ id, next }: { id: string; next: CommentAudience }) => api.setCommentAudience(projectId, id, next),
    onSuccess: () => {
      setError(null);
      refresh();
    },
    onError: (err) => setError(err instanceof ApiError && err.serverMessage ? err.serverMessage : "L’audience n’a pas pu être modifiée."),
  });
  // Audience d'un fil : bouton, icône propre et raccourci (règle d'or, `commandes-collaboration.ts`).
  const mayToggle = (c: ProjectComment) => !c.parentId && inTeam && (c.mine || access.isOwner);
  const bascule = (c: ProjectComment): CommandeCollaboration => (c.audience === "projet" ? "reserver-equipe" : "rendre-visible");
  const toggle = (c: ProjectComment) => { if (!audience.isPending) audience.mutate({ id: c.id, next: c.audience === "projet" ? "equipe" : "projet" }); };
  const remove = useMutation({
    mutationFn: (id: string) => api.deleteComment(projectId, id),
    onSuccess: refresh,
    onError: (err) => setError(err instanceof ApiError && err.serverMessage ? err.serverMessage : "Suppression refusée."),
  });
  // Fils : les commentaires de premier niveau (ordre reçu), leurs réponses par ordre chronologique.
  const roots = comments.filter((c) => !c.parentId || !comments.some((x) => x.id === c.parentId));
  const repliesOf = (id: string) => comments.filter((c) => c.parentId === id).sort((x, y) => (x.createdAt < y.createdAt ? -1 : x.createdAt > y.createdAt ? 1 : 0));
  const meta = (c: ProjectComment) => (
    <div className="comment-meta">
      <b>{c.authorEmail}</b> · {new Date(c.createdAt).toLocaleString(LOCALE)}
      {c.stepNumber !== null && stepNumber === null && !c.parentId && (
        <>
          {" · "}
          <Link to={`/projets/${projectId}?module=parcours&etape=${c.stepNumber}`}>étape {pad2(c.stepNumber)}</Link>
        </>
      )}
      {c.atelierRevision != null && !c.parentId && (
        <>
          {" · "}
          <Link to={`/projets/${projectId}?module=atelier`}>Atelier, révision {c.atelierRevision}</Link>
        </>
      )}
      {!c.parentId && (
        <>
          {" · "}
          <span className="h7-chip comment-audience" data-audience={c.audience}>
            {c.audience === "projet" ? "Visible par les lecteurs" : "Équipe"}
          </span>
          {mayToggle(c) && (
            <button
              type="button"
              className="comment-audience-toggle"
              data-audience-toggle={c.id}
              disabled={audience.isPending}
              title={c.audience === "projet" ? "Réserver ce fil au propriétaire et aux éditeurs" : "Rendre ce fil lisible par les lecteurs du projet"}
              {...propsRaccourci(bascule(c))}
              onClick={() => toggle(c)}
            >
              <IconeCollaboration commande={c.audience === "projet" ? "reserver-equipe" : "rendre-visible"} />
              {c.audience === "projet" ? "Réserver à l’équipe" : "Rendre visible aux lecteurs"}
              <RaccourciCollaboration commande={bascule(c)} />
            </button>
          )}
        </>
      )}
      {c.mine && (
        <button type="button" className="comment-delete" disabled={remove.isPending} onClick={() => remove.mutate(c.id)}>
          Supprimer
        </button>
      )}
    </div>
  );
  return (
    <div className={`comment-thread${compact ? " compact" : ""}`}>
      {comments.length ? (
        <ul className="comment-list">
          {roots.map((c) => (
            <li
              key={c.id}
              className="comment"
              data-comment={c.id}
              onKeyDown={(e) => {
                // Règle d'or : Alt+Maj+2 bascule l'audience du fil où se trouve le focus (même commande que le bouton).
                if (mayToggle(c) && declenche(e, bascule(c))) {
                  e.preventDefault();
                  toggle(c);
                }
              }}
            >
              {meta(c)}
              <p>{c.body}</p>
              {repliesOf(c.id).length > 0 && (
                <ul className="comment-replies">
                  {repliesOf(c.id).map((r) => (
                    <li key={r.id} className="comment comment-reply" data-comment={r.id} data-parent={c.id}>
                      {meta(r)}
                      <p>{r.body}</p>
                    </li>
                  ))}
                </ul>
              )}
              {replyTo === c.id ? (
                <form
                  className="comment-form comment-reply-form"
                  onSubmit={(e: FormEvent) => {
                    e.preventDefault();
                    if (replyDraft.trim()) add.mutate({ projectId, body: replyDraft.trim(), stepNumber: c.stepNumber, parentId: c.id });
                  }}
                >
                  <label>
                    Répondre à {c.authorEmail}
                    <textarea value={replyDraft} maxLength={4000} rows={2} autoFocus onChange={(e) => setReplyDraft(e.target.value)} />
                  </label>
                  <div className="h7-actions">
                    <button type="submit" className="button-primary" disabled={(add.isPending && !add.isPaused) || !replyDraft.trim() || !!parti(replyDraft, c.id)}>
                      Publier la réponse
                    </button>
                    <button type="button" className="button-secondary" onClick={() => { setReplyDraft(""); setReplyTo(null); }}>
                      Annuler
                    </button>
                  </div>
                </form>
              ) : mayComment ? (
                <button type="button" className="comment-reply-button" onClick={() => setReplyTo(c.id)}>
                  Répondre
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <p className="h7-muted">Aucun commentaire{stepNumber !== null ? " sur cette étape" : ""}.</p>
      )}
      {mayComment ? <form
        className="comment-form"
        onKeyDown={(e) => {
          // Règle d'or : Alt+Maj+1 coche ou décoche « Visible par les lecteurs » depuis le formulaire.
          if (inTeam && declenche(e, "visible-lecteurs")) {
            e.preventDefault();
            setNouveau((n) => ({ ...n, lecteurs: !n.lecteurs }));
          }
        }}
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          if (draft.trim()) add.mutate({ projectId, body: draft.trim(), stepNumber, ...(inTeam ? { audience: visibleToReaders ? "projet" : "equipe" } : {}) });
        }}
      >
        <label>
          {stepNumber !== null ? `Commentaire sur l'étape ${pad2(stepNumber)}` : "Nouveau commentaire"}
          <textarea value={draft} maxLength={4000} rows={compact ? 2 : 3} placeholder="Question, remarque, décision à tracer…" onChange={(e) => setNouveau((n) => ({ ...n, texte: e.target.value }))} />
        </label>
        {inTeam ? (
          <label className="comment-audience-choice">
            <input type="checkbox" checked={visibleToReaders} onChange={(e) => setNouveau((n) => ({ ...n, lecteurs: e.target.checked }))} data-comment-audience {...propsRaccourci("visible-lecteurs")} />
            <IconeCollaboration commande="visible-lecteurs" />
            Visible par les lecteurs
            <RaccourciCollaboration commande="visible-lecteurs" />
            <small className="h7-muted"> — sinon réservé au propriétaire et aux éditeurs</small>
          </label>
        ) : (
          <p className="h7-muted">Votre commentaire sera lisible par tous les membres du projet.</p>
        )}
        <div className="h7-actions">
          <button type="submit" className="button-primary" disabled={(add.isPending && !add.isPaused) || !draft.trim() || !!nouveauParti}>
            Publier le commentaire
          </button>
          {(add.isPaused || nouveauParti?.attend) && <span className="h7-muted">Commentaire en attente du réseau : il sera publié au retour de la connexion.</span>}
        </div>
      </form> : <p className="h7-muted">Accès support en lecture seule : les commentaires ne sont pas ouverts.</p>}
      {error && (
        <p className="h7-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

/** Pli « Commentaires (n) » d'une étape du Parcours. */
export function StepComments({ projectId, stepNumber }: { projectId: string; stepNumber: number }) {
  const query = useQuery({ queryKey: ["comments", projectId, stepNumber], queryFn: () => api.listComments(projectId, stepNumber) });
  const comments = query.data ?? [];
  const n = comments.length;
  const [erreur, setErreur] = useState<string | null>(null);
  return (
    <SectionPliable nom="commentaires" classe="step-comments" titre="Commentaires" alerte={erreur !== null}
      resume={erreur !== null ? <><span>Erreur</span>{" · "}<span>{erreur}</span></> : query.isPending ? null : query.isError ? "Commentaires indisponibles pour le moment." : n === 0 ? "Aucun commentaire" : `${n.toLocaleString(NOMBRES)} ${n > 1 ? "commentaires" : "commentaire"}`}>
      <div className="fold-card-body">
        <CommentThread projectId={projectId} stepNumber={stepNumber} comments={comments} compact onErreur={setErreur} />
      </div>
    </SectionPliable>
  );
}


const errorText = (err: unknown, fallback: string) => (err instanceof ApiError && err.serverMessage ? err.serverMessage : fallback);

/** Partage du projet : membres et rôles. Le propriétaire invite, change, retire ; un membre peut quitter le projet. */
export function MembersPanel({ projectId }: { projectId: string }) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const query = useQuery({ queryKey: ["members", projectId], queryFn: () => api.listMembers(projectId) });
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [inviteLink, setInviteLink] = useState<string | null>(null);
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ["members", projectId] });
    void queryClient.invalidateQueries({ queryKey: ["collaboration", projectId] });
    void queryClient.invalidateQueries({ queryKey: ["participants", projectId] });
  };
  // Phase 3 (OP-D2 a) : toute adresse reçoit une invitation à accepter, compte existant compris ; un compte déjà membre
  // voit seulement son rôle changé. Lien à transmettre si le courriel n'a pas pu partir (D-1).
  const sent = (m: ProjectMember | InvitationCreated) => {
    setError(null);
    if ("invitation" in m) {
      setInviteLink(m.mail.link ?? null);
      const verb = m.resent ? "renvoyée" : "envoyée";
      setNotice(m.accountExists
        ? `Invitation ${verb} à ${m.invitation.email} : ce compte doit l’accepter (lien du courriel ou notification) ; rien n’est accordé avant.`
        : `Invitation ${verb} à ${m.invitation.email} : la personne rejoindra le projet après avoir créé son compte et accepté.`);
    } else {
      setInviteLink(null);
      setNotice(`${m.email} est déjà membre : son rôle est maintenant ${ROLE_LABEL[m.role]}.`);
    }
    refresh();
  };
  const change = useMutation({
    mutationFn: ({ userId, next }: { userId: string; next: MemberRole }) => api.setMemberRole(projectId, userId, next),
    onSuccess: (m) => {
      setError(null);
      setNotice(`${m.email} est maintenant ${ROLE_LABEL[m.role]}.${m.canExport ? "" : ` ${COPIES}`}`);
      refresh();
    },
    onError: (err) => setError(errorText(err, "Le rôle n’a pas pu être modifié.")),
  });
  const exportRight = useMutation({
    mutationFn: ({ userId, next }: { userId: string; next: boolean }) => api.setMemberExport(projectId, userId, next),
    onSuccess: (m) => {
      setError(null);
      setNotice(m.canExport ? `${m.email} peut maintenant exporter le projet et voir la position du terrain.` : `${m.email} ne peut plus exporter le projet ni voir la position du terrain. ${COPIES}`);
      refresh();
    },
    onError: (err) => setError(errorText(err, "Le droit d’export n’a pas pu être modifié.")),
  });
  const transfer = useMutation({
    mutationFn: (userId: string) => api.transferOwnership(projectId, userId),
    onSuccess: (v) => {
      setError(null);
      setNotice(`${v.owner.email} est maintenant propriétaire du projet ; vous en restez éditeur.`);
      refresh();
      void queryClient.invalidateQueries({ queryKey: ["project", projectId] });
      void queryClient.invalidateQueries({ queryKey: ["projects"] });
    },
    onError: (err) => setError(errorText(err, "Le transfert n’a pas pu être enregistré.")),
  });
  const remove = useMutation({
    mutationFn: (userId: string) => api.removeMember(projectId, userId),
    onSuccess: (_v, userId) => {
      setError(null);
      if (userId === query.data?.you.userId) {
        // Vous avez quitté le projet : il n'est plus accessible.
        void queryClient.invalidateQueries({ queryKey: ["projects"] });
        void navigate("/projets", { state: { notice: "Vous avez quitté le projet partagé." } });
        return;
      }
      setNotice("Accès retiré. Sa réservation d’édition et ses verrous ont été libérés ; ses observations et tâches ouvertes restent à réattribuer. " + COPIES);
      refresh();
    },
    onError: (err) => setError(errorText(err, "Le retrait n’a pas pu être enregistré.")),
  });
  const cancelInvitation = useMutation({
    mutationFn: (id: string) => accountApi.cancelProjectInvitation(projectId, id),
    onSuccess: () => { setNotice("Invitation annulée : le lien ne donne plus accès."); refresh(); },
    onError: (err) => setError(errorText(err, "L’annulation n’a pas pu être enregistrée.")),
  });
  if (query.isLoading) return <p role="status">Lecture des membres…</p>;
  if (!query.data) return <p role="alert">Impossible de lire les membres du projet.</p>;
  const v = query.data;
  const isOwner = v.you.role === "proprietaire";
  const voient = v.voientPosition ?? [];
  const busy = change.isPending || remove.isPending || transfer.isPending || exportRight.isPending;
  return (
    <div className="members-panel">
      {isOwner && (
        <details className="h7-fold members-position" data-position-visible>
          <summary>
            <span>Qui voit la position du terrain aujourd’hui</span> · <span>{voient.length ? `${voient.length + 1} comptes, dont vous` : "vous seul"}</span>
          </summary>
          <ul>
            <li>Vous</li>
            {voient.map((m) => (
              <li key={m.email}><span className="collab-email" translate="no">{m.email}</span> · <span>{PAR_QUEL_DROIT[m.par]}</span></li>
            ))}
          </ul>
          <p className="h7-muted">Les autres lecteurs et l’accès support ne la voient pas. Pour la cacher à un lecteur, retirez-lui l’export.</p>
        </details>
      )}
      <div className="table-scroll" tabIndex={0} role="region" aria-label="Membres du projet">
      <table className="programme-table members-table">
        <thead>
          <tr>
            <th>Compte</th>
            <th>Rôle</th>
            <th>Export et position</th>
            <th>Depuis</th>
            <th>{isOwner ? "Action" : ""}</th>
          </tr>
        </thead>
        <tbody>
          <tr data-member="owner">
            <td>
              <b className="collab-email">{v.owner.email}</b>
              {v.owner.userId === v.you.userId ? " (vous)" : ""}
            </td>
            <td>propriétaire</td>
            <td><span className="members-telephone">Export et position : </span>oui</td>
            <td className="members-ordinateur">—</td>
            <td className="members-ordinateur" />
          </tr>
          {v.members.map((m) => (
            <tr
              key={m.userId}
              data-member={m.email}
              onKeyDown={(e) => {
                // Règle d'or : Alt+Maj+3 accorde ou retire l'export du lecteur de la ligne où se trouve le focus.
                if (isOwner && m.role === "lecteur" && !busy && declenche(e, "export-lecteur")) {
                  e.preventDefault();
                  exportRight.mutate({ userId: m.userId, next: !m.canExport });
                }
              }}
            >
              <td>
                <span className="collab-email">{m.email}</span>
                {m.userId === v.you.userId ? " (vous)" : ""}
                <small className="h7-muted"> · invité par {m.invitedBy}</small>
              </td>
              <td>
                {isOwner ? (
                  <select aria-label={`Rôle de ${m.email}`} value={m.role} disabled={busy} onChange={(e) => change.mutate({ userId: m.userId, next: e.target.value as MemberRole })}>
                    <option value="lecteur">lecteur</option>
                    <option value="editeur">éditeur</option>
                  </select>
                ) : (
                  ROLE_LABEL[m.role]
                )}
              </td>
              <td data-member-export={m.canExport ? "oui" : "non"}>
                {isOwner && m.role === "lecteur" ? (
                  <label className="member-export">
                    <input type="checkbox" checked={m.canExport} disabled={busy} aria-label={`Exporter et voir la position du terrain : ${m.email}`} {...propsRaccourci("export-lecteur")} onChange={(e) => exportRight.mutate({ userId: m.userId, next: e.target.checked })} />
                    <IconeCollaboration commande="export-lecteur" />
                    Exporter et voir la position du terrain
                    <RaccourciCollaboration commande="export-lecteur" />
                  </label>
                ) : m.role === "editeur" ? (
                  <><span className="members-telephone">Export et position : </span>oui</>
                ) : m.canExport ? (
                  <><span className="members-telephone">Export et position : </span>accordé</>
                ) : (
                  <><span className="members-telephone">Export et position : </span>non</>
                )}
              </td>
              <td data-member-acces={m.accessExpired ? "expire" : m.accessExpiresAt ? "echeance" : "permanent"}>
                <span className="members-telephone">Depuis le </span>{new Date(m.createdAt).toLocaleDateString(LOCALE)}
                {m.accessExpiresAt && (
                  <small className={m.accessExpired ? "h7-error" : "h7-muted"}>
                    {m.accessExpired ? ` · accès expiré le ${new Date(m.accessExpiresAt).toLocaleDateString(LOCALE)}` : ` · accès jusqu’au ${new Date(m.accessExpiresAt).toLocaleDateString(LOCALE)}`}
                  </small>
                )}
              </td>
              <td>
                {isOwner ? (
                  <>
                    <button type="button" className="button-secondary" disabled={busy} onClick={() => remove.mutate(m.userId)}>
                      Retirer
                    </button>{" "}
                    <button
                      type="button"
                      className="button-secondary"
                      disabled={busy}
                      title="Ce compte devient propriétaire (partage, libération, suppression) ; vous restez éditeur."
                      onClick={() => {
                        if (confirm(`Transférer la propriété du projet à ${m.email} ? Vous en resterez éditeur.`)) transfer.mutate(m.userId);
                      }}
                    >
                      Transférer la propriété
                    </button>
                  </>
                ) : m.userId === v.you.userId ? (
                  <button type="button" className="button-secondary" disabled={busy} onClick={() => remove.mutate(m.userId)}>
                    Quitter le projet
                  </button>
                ) : null}
              </td>
            </tr>
          ))}
          {v.members.length === 0 && (
            <tr>
              <td colSpan={5} className="h7-muted">
                Aucun membre invité : ce projet n’est visible que par son propriétaire.
              </td>
            </tr>
          )}
        </tbody>
      </table>
      </div>
      {isOwner && (v.invitations?.length ?? 0) > 0 && (
        <div className="members-invitations" data-project-invitations>
          <h3>Invitations en attente</h3>
          <p className="h7-muted">Avant d’inviter, vérifiez ici et dans « Équipe et participants » : une adresse déjà invitée reçoit la même invitation, renvoyée, jamais un doublon.</p>
          <ul className="sessions-list">
            {v.invitations!.map((i) => (
              <li key={i.id} data-invitation={i.email} data-invitation-etat={i.awaiting ?? "acceptation"}>
                <span>
                  <span className="collab-email">{i.email}</span>{" "}
                  <span className="badge">{i.awaiting === "creation-compte" ? "En attente de création du compte" : "En attente d’acceptation"}</span>
                  {i.representedOrganizationName ? <small data-invitation-partie>{"représentant de "}<span translate="no">{i.representedOrganizationName}</span></small> : null}
                  <small>{` · ${i.roles?.length ? rolesLisibles(i.roles) : i.projectRole ? ROLE_LABEL[i.projectRole] : ""} · valable jusqu’au ${new Date(i.expiresAt).toLocaleDateString(LOCALE)}`}{i.accessExpiresAt ? ` · accès jusqu’au ${new Date(i.accessExpiresAt).toLocaleDateString(LOCALE)}` : ""}</small>
                </span>
                <button type="button" className="button-secondary" disabled={busy || cancelInvitation.isPending} onClick={() => cancelInvitation.mutate(i.id)}>Annuler l’invitation</button>
              </li>
            ))}
          </ul>
        </div>
      )}
      {isOwner && (v.aReattribuer?.length ?? 0) > 0 && (
        <div className="members-invitations" data-a-reattribuer>
          <h3>Responsabilités à réattribuer</h3>
          <p className="h7-muted">Ces observations et tâches Studio sont encore confiées à une personne qui n’a plus accès au projet. Rien n’est réattribué d’office : ouvrez la variante et réattribuez-les ; leur auteur et leur historique restent inchangés.</p>
          <ul className="sessions-list">
            {v.aReattribuer!.map((r) => (
              <li key={`${r.nature}-${r.id}`} data-responsabilite={r.nature}>
                <span>
                  <b>{r.nature === "observation" ? "Observation" : "Tâche"}</b> <span translate="no">« {r.libelle.length > 80 ? `${r.libelle.slice(0, 79)}…` : r.libelle} »</span>{" "}
                  <small>· <span className="collab-email">{r.responsable.email}</span></small>
                </span>
                <Link className="button-secondary" to={cheminVarianteStudio(projectId, r.studyId, r.variantId)}>Ouvrir dans Studio</Link>
              </li>
            ))}
          </ul>
        </div>
      )}
      {isOwner && <InvitationProjet projectId={projectId} onSent={sent} />}
      {inviteLink && <CopyLink link={inviteLink} />}
      {notice && (
        <p className="h7-muted members-notice" role="status">
          {notice}
        </p>
      )}
      {error && (
        <p className="h7-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

const DEMANDE_SUPPORT = { adminId: "", hours: 24, purpose: "" };
/**
 * Accès support (D-2) : le propriétaire accorde à un administrateur nommé un accès en lecture seule (sans commentaire
 * ni export), pour une durée de 72 h au plus, avec un motif ; révocable à tout moment, chaque lecture journalisée.
 */
export function SupportAccessPanel({ projectId }: { projectId: string }) {
  const online = useOnline();
  const queryClient = useQueryClient();
  const q = useQuery({ queryKey: ["support-grants", projectId], queryFn: () => accountApi.supportGrants(projectId), retry: false });
  const [{ adminId, hours, purpose }, setDemande] = useBrouillonGarde(cleBrouillonGarde(projectId, "acces-support"), DEMANDE_SUPPORT, (d) => d.purpose.trim() !== "");
  const [confirm, setConfirm] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const refresh = () => void queryClient.invalidateQueries({ queryKey: ["support-grants", projectId] });
  const grant = useMutation({
    mutationFn: () => accountApi.grantSupport(projectId, { adminId, hours, purpose: purpose.trim() }),
    onSuccess: () => { setConfirm(false); setDemande((d) => ({ ...d, purpose: "" })); setMsg({ ok: true, text: "Accès support accordé." }); refresh(); },
    onError: (err) => { setConfirm(false); setMsg({ ok: false, text: apiMessage(err, "L’accès n’a pas pu être accordé.") }); },
  });
  const revoke = useMutation({
    mutationFn: (id: string) => accountApi.revokeSupport(projectId, id),
    onSuccess: () => { setMsg({ ok: true, text: "Accès support révoqué." }); refresh(); },
    onError: (err) => setMsg({ ok: false, text: apiMessage(err, "La révocation a échoué.") }),
  });
  if (!q.data || q.data.you !== "owner") return null;
  const v = q.data;
  const admin = v.admins.find((a) => a.id === adminId);
  return (
    <section className="biz-card" aria-labelledby="collab-support" data-support-panel>
      <h2 id="collab-support">Accès support</h2>
      <p className="biz-sub">{`Un administrateur de la plateforme n’a jamais accès à votre projet par défaut. Vous pouvez lui accorder un accès en lecture seule (ni commentaire, ni modification, ni export, ni position du terrain), au plus ${v.maxHours} heures, révocable à tout moment ; chaque consultation est journalisée.`}</p>
      {v.admins.length === 0 ? <p className="h7-muted">Aucun administrateur actif sur la plateforme.</p> : (
        <form className="account-form" onSubmit={(e: FormEvent) => { e.preventDefault(); if (adminId && purpose.trim().length >= 3) setConfirm(true); }}>
          <label>Administrateur
            <select value={adminId} onChange={(e) => setDemande((d) => ({ ...d, adminId: e.target.value }))} required>
              <option value="">— choisir —</option>
              {v.admins.map((a) => <option key={a.id} value={a.id}>{a.displayName ? `${a.displayName} (${a.email})` : a.email}</option>)}
            </select>
          </label>
          <label>{`Durée (heures, ${v.maxHours} au plus)`}
            <input type="number" min={1} max={v.maxHours} value={hours} onChange={(e) => setDemande((d) => ({ ...d, hours: Math.max(1, Math.min(v.maxHours, Number(e.target.value) || 1)) }))} />
          </label>
          <label>Motif
            <textarea rows={2} maxLength={500} required value={purpose} onChange={(e) => setDemande((d) => ({ ...d, purpose: e.target.value }))} placeholder="Diagnostic demandé, numéro de ticket…" />
          </label>
          <button type="submit" className="button-primary" disabled={!online || !adminId || purpose.trim().length < 3}>Accorder l’accès support</button>
        </form>
      )}
      {msg && <p role={msg.ok ? "status" : "alert"} className={msg.ok ? "h7-muted" : "form-error"}>{msg.text}</p>}
      {v.grants.length > 0 && (
        <div className="table-scroll" tabIndex={0} role="region" aria-label="Historique des accès support">
          <table className="programme-table">
            <thead><tr><th>Administrateur</th><th>Motif</th><th>Accordé</th><th>Jusqu’au</th><th>Dernier accès</th><th>État</th></tr></thead>
            <tbody>
              {v.grants.map((g) => (
                <tr key={g.id} data-support-grant={g.active ? "active" : "inactive"}>
                  <td className="collab-email">{g.adminEmail}</td>
                  <td translate="no">{g.purpose}</td>
                  <td>{new Date(g.grantedAt).toLocaleString(LOCALE)}</td>
                  <td>{new Date(g.expiresAt).toLocaleString(LOCALE)}</td>
                  <td>{g.lastAccessAt ? new Date(g.lastAccessAt).toLocaleString(LOCALE) : "—"}</td>
                  <td>{g.active ? <button type="button" className="button-secondary" disabled={!online || revoke.isPending} onClick={() => revoke.mutate(g.id)}>Révoquer</button> : g.revokedAt ? "révoqué" : "expiré"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {confirm && admin && (
        <ConfirmDialog title="Accorder un accès support" confirmLabel="Accorder" busy={grant.isPending} onClose={() => setConfirm(false)} onConfirm={() => grant.mutate()}>
          <p><span translate="no">{admin.email}</span>{` pourra consulter ce projet en lecture seule pendant ${accord(hours, "heure")}. Vous serez prévenu de sa première consultation et pourrez révoquer l’accès à tout moment.`}</p>
        </ConfirmDialog>
      )}
    </section>
  );
}

export function CollaborationModule({ projectId }: { projectId: string }) {
  const query = useQuery({ queryKey: ["collaboration", projectId], queryFn: () => api.getCollaboration(projectId) });
  const [filter, setFilter] = useState("tous");
  if (query.isLoading) return <p role="status">Lecture du journal…</p>;
  if (!query.data) return <p role="alert">Impossible de lire la collaboration du projet.</p>;
  const v = query.data;
  const kinds = [...new Set(v.journal.map((e) => e.kind))];
  const journal = filter === "tous" ? v.journal : v.journal.filter((e) => e.kind === filter);
  return (
    <div className="collaboration-module">
      <section className="biz-card" aria-labelledby="collab-access">
        <h2 id="collab-access">Accès</h2>
        <div className="biz-kpis">
          <div className="biz-kpi">
            <span>Propriétaire</span>
            <b className="collab-email">{v.access.ownerEmail}</b>
            <small>{v.access.you === v.access.ownerEmail ? "c'est vous" : `vous : ${v.access.you}`}</small>
          </div>
          <div className="biz-kpi">
            <span>Votre rôle</span>
            <b className="collab-role" data-role={v.access.role}>
              {ROLE_LABEL[v.access.role]}
            </b>
            <small>{v.access.role === "proprietaire" ? "partage, édition, suppression" : v.access.role === "editeur" ? "lecture, commentaires, édition" : v.access.role === "support" ? "lecture seule, sans commentaire, export ni position du terrain" : v.access.canExport ? "lecture et commentaires, export et position du terrain" : "lecture et commentaires, sans export ni position du terrain"}</small>
          </div>
          <div className="biz-kpi">
            <span>Édition</span>
            <b className="collab-lock">{v.access.lock ? `réservée par ${v.access.lock.email === v.access.you ? "vous" : v.access.lock.email}` : "libre"}</b>
            <small>
              {v.access.lock
                ? `jusqu’à ${new Date(v.access.lock.expiresAt).toLocaleTimeString(LOCALE, { hour: "2-digit", minute: "2-digit" })} · depuis ${new Date(v.access.lock.since).toLocaleTimeString(LOCALE, { hour: "2-digit", minute: "2-digit" })}`
                : "réservation optionnelle, 30 min prolongeables"}
            </small>
          </div>
          <div className="biz-kpi">
            <span>Partage</span>
            <b>{accord(v.access.members.length, "membre")}</b>
            <small>
              {accord(v.access.members.filter((m) => m.role === "editeur").length, "éditeur")} · {accord(v.access.members.filter((m) => m.role === "lecteur").length, "lecteur")}
            </small>
          </div>
          <div className="biz-kpi">
            <span>Modèle</span>
            <b>Révision {v.sync.modelRevision}</b>
            <small>
              {v.sync.lastModelWrite ? `dernière écriture ${new Date(v.sync.lastModelWrite).toLocaleString(LOCALE)}` : "aucune écriture"} · {accord(v.sync.journalEntries, "modification au journal", "modifications au journal")}
            </small>
          </div>
          <div className="biz-kpi">
            <span>Hors-ligne</span>
            <b>{v.sync.offline.available ? "Atelier, saisies, lecture" : "Non disponible"}</b>
            <small>files locales et cache (IndexedDB)</small>
          </div>
        </div>
        <p className="programme-note">{v.access.sharing.reason}</p>
        <p className="programme-note">{v.sync.offline.reason}</p>
        {v.access.role === "proprietaire" && <ProjectAssistantPolicy key={projectId} projectId={projectId} />}
      </section>

      <section className="biz-card" aria-labelledby="collab-communication">
        <h2 id="collab-communication">Communication</h2>
        <p className="biz-sub">Fils sur un élément du projet, conversations directes et de groupe. Chaque conversation a une audience affichée avant l’envoi ; une mention ou un lien n’ouvre aucun accès.</p>
        <CommunicationPanel projectId={projectId} />
      </section>

      <section className="biz-card" aria-labelledby="collab-activite">
        <h2 id="collab-activite">Activité du projet</h2>
        <p className="biz-sub">Événements que vous êtes autorisé à voir : messages, demandes, observations, tâches, décisions, revues et diffusions. Chaque entrée mène à son enregistrement d’origine, qui reste la référence.</p>
        <ActivitePanel projectId={projectId} />
      </section>

      <section className="biz-card" aria-labelledby="collab-demandes">
        <h2 id="collab-demandes">Demandes et revues</h2>
        <p className="biz-sub">Question, répondant désigné, échéance, réponse et clôture tracées. La demande est l’enregistrement de référence : une conversation n’en affiche que l’état.</p>
        <DemandesPanel projectId={projectId} />
        <RevuesPanel projectId={projectId} />
      </section>

      <ResponsabilitesPanel projectId={projectId} />

      <section className="biz-card" aria-labelledby="collab-members">
        <h2 id="collab-members">Membres du projet</h2>
        <MembersPanel projectId={projectId} />
      </section>

      <ParticipantsSection projectId={projectId} />

      <RevuesExternes projectId={projectId} />

      <SupportAccessPanel projectId={projectId} />

      <HistoriqueProjet projectId={projectId} />

      <section className="biz-card" aria-labelledby="collab-comments">
        <h2 id="collab-comments">Commentaires ({v.comments.length})</h2>
        <CommentThread projectId={projectId} stepNumber={null} comments={v.comments} />
      </section>

      <section className="biz-card" aria-labelledby="collab-journal">
        <h2 id="collab-journal">Journal des révisions ({v.journal.length})</h2>
        <p className="biz-sub">
          Relu depuis les dates portées par les données : arbitrages Harmonie et états antérieurs conservés, variantes de programme, transferts, revues de conception, écritures du modèle et des
          parcelles, documents produits, commentaires.
        </p>
        <nav className="h7-tabs" aria-label="Filtrer le journal">
          <button type="button" className={filter === "tous" ? "sel" : ""} aria-pressed={filter === "tous"} onClick={() => setFilter("tous")}>
            Tous
          </button>
          {kinds.map((k) => (
            <button key={k} type="button" className={filter === k ? "sel" : ""} aria-pressed={filter === k} onClick={() => setFilter(k)}>
              {KIND_LABEL[k] ?? k}
            </button>
          ))}
        </nav>
        <div className="table-scroll" tabIndex={0}>
          <table className="programme-table journal-table">
            <thead>
              <tr>
                <th>Date</th>
                <th>Nature</th>
                <th>Événement</th>
                <th>Détail</th>
                <th>Étape</th>
              </tr>
            </thead>
            <tbody>
              {journal.map((e, i) => (
                <tr key={`${e.at}-${e.kind}-${i}`} data-kind={e.kind}>
                  <td>{new Date(e.at).toLocaleString(LOCALE)}</td>
                  <td>
                    <span className="h7-chip">{KIND_LABEL[e.kind] ?? e.kind}</span>
                  </td>
                  <td>
                    <b>{e.label}</b>
                  </td>
                  <td>{e.detail}</td>
                  <td>{e.stepNumber !== null ? <Link to={`/projets/${projectId}?module=parcours&etape=${e.stepNumber}`}>{pad2(e.stepNumber)}</Link> : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
