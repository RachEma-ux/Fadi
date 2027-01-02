/**
 * Invitation à un projet (Issue #262, phase 3, OP-D2 a) : plus aucun ajout direct — toute adresse, compte existant
 * compris, reçoit une invitation à accepter par l'identité visée. Le propriétaire choisit la fiche (contact de
 * l'annuaire, ou fiche créée à l'envoi), les rôles à la portée projet, l'échéance de l'invitation et celle de l'accès
 * (indépendantes), puis lit l'**aperçu de l'accès résultant** avant l'envoi : l'envoi n'est possible qu'après un aperçu
 * des valeurs saisies, sans motif bloquant. Le serveur refait tous les contrôles à l'envoi et à l'acceptation.
 * Règle d'or : « Aperçu de l'accès » a son icône, sa barre (le formulaire d'invitation) et son raccourci Ctrl+Alt+Maj+'.
 *
 * Représentant mandaté (reliquat de la phase 5) : avec `representative`, le même formulaire invite le représentant d'un
 * mandat actif d'une organisation partie au projet — ni adresse (celle de son compte, jamais montrée), ni fiche à choisir ;
 * mêmes rôles, mêmes échéances, même aperçu, même commande (aucune commande nouvelle : plus aucun raccourci libre).
 */
import { useMemo, useState, type FormEvent } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { api, ROLE_LABEL, type BusinessRole, type InvitationCreated, type InvitationInput, type InvitationPreview, type MandateInvitationInput, type ProjectMember } from "../../lib/api";
import { apiMessage } from "../../components/comptes/ComptesUI";
import { cleBrouillonGarde } from "../../lib/saisie-gardee";
import { useBrouillonGarde } from "../../lib/use-saisie-gardee";
import { LOCALE } from "../../lib/i18n";
import { declenche, propsRaccourci } from "./commandes-collaboration";
import { IconeCollaboration, RaccourciCollaboration } from "./IconeCollaboration";
import { BUSINESS_ROLE_LABEL, participantsApi, rolesLisibles } from "./participants-api";

const EXTRA_ROLES: readonly BusinessRole[] = ["relecteur", "coordinateur", "approbateur", "diffuseur"];
const date = (iso: string) => new Date(iso).toLocaleDateString(LOCALE);

const TARGET_LABEL: Record<InvitationPreview["target"]["kind"], string> = {
  membre: "compte déjà membre : son rôle sera changé directement",
  participation: "fiche existante de l’annuaire du projet",
  "nouvelle-fiche": "nouvelle fiche créée à l’envoi (contact, sans droit avant l’acceptation)",
};

/** Représentant mandaté à inviter (reliquat de la phase 5) : mandat, nom d'affichage, organisation représentée. */
export interface RepresentantAInviter { mandateId: string; name: string | null; organizationName: string }

interface InvitationSaisie { email: string; base: "lecteur" | "concepteur"; extras: BusinessRole[]; participationId: string; displayName: string; days: number; accessUntil: string }
const NOUVELLE_INVITATION: InvitationSaisie = { email: "", base: "lecteur", extras: [], participationId: "", displayName: "", days: 7, accessUntil: "" };
const cleInvitation = (projectId: string, r: RepresentantAInviter | undefined) => cleBrouillonGarde(projectId, "invitation", r?.mandateId ?? null);

export function InvitationProjet({ projectId, onSent, representative }: { projectId: string; onSent: (r: ProjectMember | InvitationCreated) => void; representative?: RepresentantAInviter }) {
  const [{ email, base, extras, participationId, displayName, days, accessUntil }, setSaisie] = useBrouillonGarde(cleInvitation(projectId, representative), NOUVELLE_INVITATION);
  const poser = (suite: Partial<InvitationSaisie>) => setSaisie((s) => ({ ...s, ...suite }));
  const [preview, setPreview] = useState<{ key: string; value: InvitationPreview } | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Contacts de l'annuaire (participations `contact` de personnes) proposables comme fiche visée.
  const participants = useQuery({ queryKey: ["participants", projectId], queryFn: () => participantsApi.list(projectId), enabled: !representative });
  const contacts = (participants.data?.participants ?? []).filter((p) => p.kind === "personne" && p.status === "contact" && !p.person?.erased);

  const input: InvitationInput = useMemo(() => ({
    email: email.trim(),
    roles: [{ role: base }, ...extras.map((role) => ({ role }))],
    participationId: participationId || null,
    displayName: displayName.trim() || null,
    accessExpiresAt: accessUntil || null,
    invitationDays: days,
  }), [email, base, extras, participationId, displayName, accessUntil, days]);
  const key = JSON.stringify(input);
  const current = preview?.key === key ? preview.value : null;
  // Représentant mandaté : ni adresse, ni fiche, ni nom — le serveur les tire du mandat.
  const mandateInput: MandateInvitationInput = { roles: input.roles, accessExpiresAt: input.accessExpiresAt ?? null, ...(input.invitationDays ? { invitationDays: input.invitationDays } : {}) };

  const look = useMutation({
    mutationFn: () => (representative ? api.previewMandateInvitation(projectId, representative.mandateId, mandateInput) : api.previewInvitation(projectId, input)),
    onSuccess: (r) => { setError(null); setPreview({ key, value: r.preview }); },
    onError: (err) => { setPreview(null); setError(apiMessage(err, "L’aperçu n’a pas pu être calculé.")); },
  });
  const send = useMutation({
    mutationFn: () => (representative ? api.inviteRepresentative(projectId, representative.mandateId, mandateInput) : api.inviteMember(projectId, input)),
    onSuccess: (r) => {
      setError(null); setPreview(null); poser({ email: "", displayName: "", participationId: "", extras: [], accessUntil: "" });
      onSent(r);
    },
    onError: (err) => setError(apiMessage(err, "L’invitation n’a pas pu être enregistrée.")),
  });
  const busy = look.isPending || send.isPending;
  const canPreview = (!!representative || !!email.trim()) && !busy;
  const canSend = !!current && !current.blocking && !busy;

  return (
    <form
      className="members-invite"
      data-invitation-form
      data-invitation-representant={representative?.mandateId}
      aria-label={representative ? `Inviter ${representative.name ?? "le représentant"} au projet` : undefined}
      onSubmit={(e: FormEvent) => { e.preventDefault(); if (canSend) send.mutate(); }}
      onKeyDown={(e) => {
        // Règle d'or : Ctrl+Alt+Maj+' calcule l'aperçu de l'accès depuis n'importe quel champ du formulaire.
        if (declenche(e, "apercu-invitation")) { e.preventDefault(); if (canPreview) look.mutate(); }
      }}
    >
      {representative ? (
        <div data-representant-invite>
          <p>{"Partie représentée : "}<b translate="no">{representative.organizationName}</b></p>
          <p className="h7-muted">L’invitation part à l’adresse du compte du représentant, qui l’accepte lui-même ; la participation acceptée représentera cette organisation. Le mandat seul n’ouvre aucun accès.</p>
        </div>
      ) : (
        <label>
          Adresse à inviter
          <input type="email" value={email} required maxLength={254} placeholder="prenom.nom@exemple.fr" autoComplete="off" onChange={(e) => poser({ email: e.target.value })} />
        </label>
      )}
      <label>
        Rôle au projet
        <select value={base} onChange={(e) => poser({ base: e.target.value as "lecteur" | "concepteur" })}>
          <option value="lecteur">Lecteur — lire et commenter</option>
          <option value="concepteur">Concepteur — modifier le projet et exporter</option>
        </select>
      </label>
      <fieldset className="invitation-extra-roles">
        <legend>Rôles complémentaires (portée projet)</legend>
        {EXTRA_ROLES.map((r) => (
          <label key={r} className="h7-checkbox">
            <input type="checkbox" checked={extras.includes(r)} onChange={(e) => poser({ extras: e.target.checked ? [...extras, r] : extras.filter((x) => x !== r) })} />
            {BUSINESS_ROLE_LABEL[r]}
          </label>
        ))}
      </fieldset>
      {!representative && contacts.length > 0 && (
        <label>
          Fiche de l’annuaire (facultatif)
          <select value={participationId} onChange={(e) => poser({ participationId: e.target.value })}>
            <option value="">Trouver par l’adresse, ou créer la fiche</option>
            {contacts.map((c) => <option key={c.id} value={c.id}>{c.person?.displayName ?? c.person?.account?.email ?? c.id}</option>)}
          </select>
        </label>
      )}
      {!representative && (
        <label>
          Nom de la personne (fiche nouvelle, facultatif)
          <input type="text" value={displayName} maxLength={200} autoComplete="off" onChange={(e) => poser({ displayName: e.target.value })} />
        </label>
      )}
      <label>
        Invitation valable (jours)
        <input type="number" min={1} max={30} value={days} onChange={(e) => poser({ days: Math.min(30, Math.max(1, Number(e.target.value) || 7)) })} />
      </label>
      <label>
        Accès jusqu’au (facultatif)
        <input type="date" value={accessUntil} onChange={(e) => poser({ accessUntil: e.target.value })} />
      </label>
      <div className="h7-actions">
        <button type="button" className="button-secondary" disabled={!canPreview} {...propsRaccourci("apercu-invitation")} onClick={() => look.mutate()}>
          <IconeCollaboration commande="apercu-invitation" /> Aperçu de l’accès <RaccourciCollaboration commande="apercu-invitation" />
        </button>
        <button type="submit" className="button-primary" disabled={!canSend}>Envoyer l’invitation</button>
      </div>
      {!current && <p className="h7-muted">Lisez l’aperçu de l’accès avant l’envoi. Rien n’est accordé avant que la personne accepte l’invitation, compte existant compris.</p>}
      {current && (
        <div className="invitation-apercu" data-invitation-apercu role="region" aria-label="Aperçu de l’accès">
          <dl>
            {current.representative ? (
              <>
                <dt>Représentant</dt><dd translate="no">{current.representative.name ?? "—"}</dd>
                <dt>Partie représentée</dt><dd translate="no" data-apercu-partie>{current.representative.organization.name}</dd>
              </>
            ) : <><dt>Adresse</dt><dd translate="no">{current.email}</dd></>}
            <dt>Compte</dt><dd>{current.accountExists ? "compte existant : il acceptera depuis le lien ou sa notification" : "aucun compte : il le créera depuis le lien"}</dd>
            <dt>Fiche visée</dt><dd>{TARGET_LABEL[current.target.kind]}</dd>
            <dt>Invitation en attente</dt><dd>{current.pendingInvitation ? `oui : elle sera renvoyée (même invitation, nouveau lien), valable jusqu’au ${date(current.invitationExpiresAt)}` : "aucune"}</dd>
            <dt>Rôles proposés</dt><dd>{rolesLisibles(current.roles)}</dd>
            <dt>Accès après acceptation</dt>
            <dd data-apercu-acces>{current.access ? `${ROLE_LABEL[current.access.role]} · export et position du terrain ${current.access.canExport ? "oui" : "non"} · approbation ${current.access.canApprove ? "oui" : "non"} · diffusion ${current.access.canPublish ? "oui" : "non"}` : "aucun"}</dd>
            <dt>Échéance de l’invitation</dt><dd>{date(current.invitationExpiresAt)}</dd>
            <dt>Échéance de l’accès</dt><dd>{current.accessExpiresAt ? date(current.accessExpiresAt) : "aucune"}</dd>
          </dl>
          {current.warnings.map((w) => <p key={w} className="h7-muted">{w}</p>)}
          {current.blocking && <p className="h7-error" role="alert" data-apercu-bloquant>{current.blocking}</p>}
        </div>
      )}
      {error && <p className="h7-error" role="alert">{error}</p>}
    </form>
  );
}
