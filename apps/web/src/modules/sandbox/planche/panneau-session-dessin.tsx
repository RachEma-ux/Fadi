/**
 * Dessiner à plusieurs (cas 4, lot C1, étape 6, D1-F19-034 ; option 11a ; maquettes `cas-4/maquettes/c1-etape-6a-a-plusieurs.png`
 * et `c1-etape-6b-session.png`) : panneau « Session de dessin » et bandeau de présence.
 *
 * Hors session : ouvrir une session sur la Planche, rattachée à un projet dont on modifie le dessin, ou rejoindre une
 * session où l'on est invité. En session : participants (droit : dessine ou lecture ; état), inviter un membre du projet,
 * donner ou retirer le droit de dessiner, retirer, arrêter la session (hôte) ; quitter (invité).
 *
 * Hôte parti (compte supprimé, ou plus d'accès au projet) : le propriétaire du projet clôt la session, après confirmation ;
 * les participants lisent qui l'a close et quand. Hors session, les listes sont pliées, leur résumé reste visible.
 */
import { useState, type ReactNode } from "react";
import { t } from "../messages";
import { dateHeureSuisse, type EtatCanal, type FicheSessionDessin, type MembreProjet, type ParticipantDessin, type ProjetDessin, type ReservationVue, type SessionClose, type SessionSansHote } from "./session-dessin";
import type { PositionAnnoncee } from "@parcours/sandbox-planche-model";

export interface SessionInvitee {
  readonly projet: ProjetDessin;
  readonly session: FicheSessionDessin;
}

export interface SessionOrpheline { readonly projet: ProjetDessin; readonly session: SessionSansHote }
export interface SessionTerminee { readonly projet: ProjetDessin; readonly session: SessionClose }

export type EtatPanneauSession =
  | { readonly genre: "chargement" }
  | { readonly genre: "inactif" }
  | { readonly genre: "hors-session"; readonly projets: readonly ProjetDessin[]; readonly invitations: readonly SessionInvitee[]; readonly sansHote: readonly SessionOrpheline[]; readonly closes: readonly SessionTerminee[]; readonly position?: PositionAnnoncee; readonly proprietesRetenues?: number }
  | {
      readonly genre: "en-session";
      readonly projet: ProjetDessin;
      readonly session: FicheSessionDessin;
      readonly participants: readonly (ParticipantDessin & { readonly connecte: boolean })[];
      readonly moi: string;
      readonly membres: readonly MembreProjet[] | null;
      readonly canal: EtatCanal;
      readonly proprietesRetenues?: number;
    };

export interface PropsPanneauSession {
  readonly etat: EtatPanneauSession;
  readonly couleurs: ReadonlyMap<string, string>;
  readonly projetChoisi: string;
  readonly inviteChoisi: string;
  readonly erreur: string | null;
  readonly note: string | null;
  readonly occupe: boolean;
  readonly onProjet: (id: string) => void;
  readonly onOuvrir: () => void;
  readonly onRejoindre: (s: SessionInvitee) => void;
  readonly onInvite: (userId: string) => void;
  readonly onInviter: () => void;
  readonly onDroit: (userId: string, droit: "dessine" | "lecture") => void;
  readonly onRetirer: (userId: string) => void;
  readonly onArreter: () => void;
  readonly onQuitter: () => void;
  /** Clore une session sans hôte, depuis la liste (propriétaire du projet). */
  readonly onClore: (s: SessionOrpheline) => void;
  /** Session dont la note dit déjà la clôture : absente de la liste, pour ne pas le dire deux fois. */
  readonly annoncee: string | null;
  /** (F19, lot 4) Réservations de la session : nom de l'objet ou de la balise, heure. */
  readonly reservations?: readonly (ReservationVue & { readonly nom: string; readonly heure: string })[];
  readonly onLiberer?: (r: ReservationVue) => void;
}

const texteEtatCanal = (e: EtatCanal) => t(`planche.session.canal.${e}`);

const nomSession = (nom: string, projet: ProjetDessin) => t("planche.session.de", { nom, projet: projet.nom || projet.id });
const nombreDe = (cle: "planche.session.nombre" | "planche.session.a-clore", n: number) => (n === 0 ? t("planche.session.nombre.aucune") : t(n === 1 ? `${cle}.un` : cle, { nombre: String(n) }));

/** Liste pliée par défaut ; son résumé reste visible. */
function ListePliee({ cle, titre, resume, vide, children }: { readonly cle: string; readonly titre: string; readonly resume: string; readonly vide: string | null; readonly children: ReactNode }) {
  return (
    <details className="planche-session-liste" data-planche-session-liste={cle}>
      <summary><span className="planche-session-liste-titre">{titre}</span> <span className="planche-session-liste-resume">{resume}</span></summary>
      {vide === null ? <ul className="planche-session-invitations">{children}</ul> : <p className="planche-session-note">{vide}</p>}
    </details>
  );
}

/** Ce que garantit une session : replié, son titre dit ce qu'on y trouve. */
function ReglesSession() {
  return (
    <details className="planche-session-liste" data-planche-session-liste="regles">
      <summary><span className="planche-session-liste-titre">{t("planche.session.regles")}</span> <span className="planche-session-liste-resume">{t("planche.session.regles.resume")}</span></summary>
      <p className="planche-session-note">{t("planche.session.explication")}</p>
    </details>
  );
}

/** Confirmation sur place : ce que la clôture arrête et ce qui reste. */
function ConfirmerCloture({ nom, occupe, onClore, onAnnuler }: { readonly nom: string; readonly occupe: boolean; readonly onClore: () => void; readonly onAnnuler: () => void }) {
  return (
    <div role="group" aria-label={t("planche.session.clore")} data-planche-session-confirmer="">
      <p className="planche-session-note">{t("planche.session.clore.confirmer", { nom })}</p>
      <div className="planche-session-actions">
        <button type="button" className="planche-bouton-texte" autoFocus disabled={occupe} onClick={onAnnuler} data-planche-session-clore-annuler="">{t("planche.session.clore.annuler")}</button>
        <button type="button" className="planche-bouton-texte" disabled={occupe} onClick={onClore} data-planche-session-clore-confirmer="">{t("planche.session.clore")}</button>
      </div>
    </div>
  );
}

export function PanneauSessionDessin(p: PropsPanneauSession) {
  const e = p.etat;
  /** Session dont on confirme la clôture. */
  const [aClore, setAClore] = useState<string | null>(null);
  if (e.genre === "chargement") return <div className="planche-controle planche-session" data-planche-session="chargement"><p className="planche-session-note">{t("planche.session.chargement")}</p></div>;
  if (e.genre === "inactif") return <div className="planche-controle planche-session" data-planche-session="inactif"><p className="planche-session-note">{t("planche.session.inactif")}</p></div>;
  if (e.genre === "hors-session") {
    const ecrits = e.projets.filter((x) => x.ecrit);
    const closes = e.closes.filter((s) => s.session.id !== p.annoncee);
    const orpheline = e.sansHote.find((s) => s.session.id === aClore);
    return (
      <div className="planche-controle planche-session" data-planche-session="hors-session">
        <label className="planche-session-champ">
          <span>{t("planche.session.projet")}</span>
          <select value={p.projetChoisi} onChange={(ev) => p.onProjet(ev.target.value)} data-planche-session-projet="">
            <option value="">{t("planche.session.projet.choisir")}</option>
            {ecrits.map((x) => <option key={x.id} value={x.id}>{x.nom || x.id}</option>)}
          </select>
        </label>
        {e.position && <p className="planche-session-note" data-planche-session-position={e.position}>{t(`planche.session.position.${e.position}`)}</p>}
        {!!e.proprietesRetenues && <p className="planche-session-note" data-planche-session-proprietes={e.proprietesRetenues}>{t("planche.session.proprietes-ifc", { nombre: String(e.proprietesRetenues) })}</p>}
        <div className="planche-session-actions">
          <button type="button" className="planche-bouton-texte" disabled={!p.projetChoisi || p.occupe} onClick={p.onOuvrir} data-planche-session-ouvrir="">{t("planche.session.ouvrir")}</button>
        </div>
        {ecrits.length === 0 && <p className="planche-session-note">{t("planche.session.aucun-projet")}</p>}
        <ListePliee cle="invitations" titre={t("planche.session.invitations")} resume={nombreDe("planche.session.nombre", e.invitations.length)} vide={e.invitations.length ? null : t("planche.session.invitations.aucune")}>
          {e.invitations.map((s) => (
            <li key={s.session.id}>
              <span translate="no">{t("planche.session.invitation", { nom: s.session.nom, projet: s.projet.nom || s.projet.id })}</span>
              <button type="button" className="planche-bouton-texte" disabled={p.occupe} onClick={() => p.onRejoindre(s)} data-planche-session-rejoindre={s.session.id}>{t("planche.session.rejoindre")}</button>
            </li>
          ))}
        </ListePliee>
        {e.projets.some((x) => x.proprietaire) && (
          <ListePliee cle="sans-hote" titre={t("planche.session.sans-hote")} resume={nombreDe("planche.session.a-clore", e.sansHote.length)} vide={e.sansHote.length ? null : t("planche.session.sans-hote.aucune")}>
            {e.sansHote.map((s) => (
              <li key={s.session.id} data-planche-session-sans-hote={s.session.id}>
                <span>{nomSession(s.session.nom, s.projet)}<br /><span className="planche-session-hote">{t("planche.session.sans-hote.detail", { hote: s.session.hote, ...dateHeureSuisse(s.session.creeLe) })}</span></span>
                {s !== orpheline && <button type="button" className="planche-bouton-texte" disabled={p.occupe} aria-label={t("planche.session.clore.nom", { nom: s.session.nom })} onClick={() => setAClore(s.session.id)} data-planche-session-clore={s.session.id}>{t("planche.session.clore.court")}</button>}
              </li>
            ))}
          </ListePliee>
        )}
        {orpheline && <ConfirmerCloture nom={orpheline.session.nom} occupe={p.occupe} onAnnuler={() => setAClore(null)} onClore={() => { setAClore(null); p.onClore(orpheline); }} />}
        {/* Ce qu'un autre a clos parmi les sessions suivies : vide, elle contredirait la clôture que le propriétaire vient de faire. */}
        {(closes.length > 0 || !e.projets.some((x) => x.proprietaire)) && (
          <ListePliee cle="closes" titre={t("planche.session.closes")} resume={nombreDe("planche.session.nombre", closes.length)} vide={closes.length ? null : t("planche.session.closes.aucune")}>
            {closes.map((s) => (
              <li key={s.session.id} data-planche-session-close={s.session.id}>
                <span>{nomSession(s.session.nom, s.projet)}<br /><span className="planche-session-hote">{t("planche.session.closes.detail", { par: s.session.par, ...dateHeureSuisse(s.session.le) })}</span></span>
              </li>
            ))}
          </ListePliee>
        )}
        {p.erreur && <p className="planche-session-erreur" role="alert">{p.erreur}</p>}
        {p.note && <p className="planche-session-note" role="status">{p.note}</p>}
        <ReglesSession />
      </div>
    );
  }
  const hote = e.session.hoteId === e.moi;
  const sansHote = e.participants.some((x) => x.hote && x.parti);
  const etatDe = (x: (typeof e.participants)[number]) => (x.parti ? t("planche.session.parti") : x.connecte || x.userId === e.moi ? t("planche.session.connecte") : t("planche.session.absent"));
  const dejaLa = new Set(e.participants.map((x) => x.userId));
  const invitables = (e.membres ?? []).filter((m) => !dejaLa.has(m.userId));
  return (
    <div className="planche-controle planche-session" data-planche-session="en-session" data-planche-session-canal={e.canal}>
      <p className="planche-session-note" translate="no">{t("planche.session.de", { nom: e.session.nom, projet: e.projet.nom || e.projet.id })} · {texteEtatCanal(e.canal)}</p>
      {!!e.proprietesRetenues && <p className="planche-session-note" data-planche-session-proprietes={e.proprietesRetenues}>{t("planche.session.proprietes-ifc", { nombre: String(e.proprietesRetenues) })}</p>}
      <table className="planche-session-participants">
        <thead>
          <tr>
            <th>{t("planche.session.participant")}</th>
            <th>{t("planche.session.droit")}</th>
            <th className="planche-session-etat">{t("planche.session.etat")}</th>
            {hote && <th aria-label={t("planche.session.actions")} />}
          </tr>
        </thead>
        <tbody>
          {e.participants.map((x) => {
            const moi = x.userId === e.moi;
            return (
              <tr key={x.userId} className={moi ? "sel" : undefined} data-planche-session-participant={x.userId} data-planche-session-droit={x.droit}>
                <td>
                  <span className={`planche-session-pastille${moi ? " planche-session-pastille-moi" : ""}`} style={moi ? undefined : { ["--planche-participant" as string]: p.couleurs.get(x.userId) ?? "" }}>{moi ? t("planche.session.vous") : x.nom}</span>
                  {x.hote && <span className="planche-session-hote"> {t("planche.session.hote")}</span>}
                  <span className="planche-session-etat-dessous">{etatDe(x)}</span>
                </td>
                <td>{t(`planche.session.droit.${x.droit}`)}</td>
                <td className="planche-session-etat">{etatDe(x)}</td>
                {hote && (
                  <td className="planche-session-gestes">
                    {!x.hote && (
                      <>
                        <button type="button" className="planche-bouton-texte" disabled={p.occupe} onClick={() => p.onDroit(x.userId, x.droit === "dessine" ? "lecture" : "dessine")} data-planche-session-changer-droit={x.userId}>
                          {x.droit === "dessine" ? t("planche.session.donner.lecture") : t("planche.session.donner.dessine")}
                        </button>
                        <button type="button" className="planche-bouton-texte" disabled={p.occupe} onClick={() => p.onRetirer(x.userId)} data-planche-session-retirer={x.userId}>{t("planche.session.retirer")}</button>
                      </>
                    )}
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
      <h4 className="planche-session-sous-titre">{t("planche.reservation.titre", { nombre: String((p.reservations ?? []).length) })}</h4>
      {(p.reservations ?? []).length === 0 ? (
        <p className="planche-session-note" data-planche-session-reservations="0">{t("planche.reservation.aucune")}</p>
      ) : (
        <table className="planche-session-reservations" data-planche-session-reservations={(p.reservations ?? []).length}>
          <thead>
            <tr>
              <th>{t("planche.reservation.objet")}</th>
              <th>{t("planche.reservation.par")}</th>
              <th>{t("planche.reservation.depuis")}</th>
              <th aria-label={t("planche.session.actions")} />
            </tr>
          </thead>
          <tbody>
            {(p.reservations ?? []).map((r) => {
              const mienne = r.auteurId === e.moi;
              return (
                <tr key={`${r.genre}:${r.cible}`} data-planche-session-reservation={`${r.genre}:${r.cible}`} data-planche-session-reservation-auteur={r.auteurId}>
                  <td translate="no">{r.nom}</td>
                  <td>
                    <span className={`planche-session-pastille${mienne ? " planche-session-pastille-moi" : ""}`} style={mienne ? undefined : { ["--planche-participant" as string]: p.couleurs.get(r.auteurId) ?? "" }}>{mienne ? t("planche.session.vous") : r.auteur || r.auteurId}</span>
                  </td>
                  <td>{r.heure}</td>
                  <td>
                    {(mienne || hote) && (
                      <button type="button" className="planche-bouton-texte" disabled={p.occupe} onClick={() => p.onLiberer?.(r)} data-planche-session-liberer={`${r.genre}:${r.cible}`}>
                        {mienne ? t("planche.reservation.liberer-court") : t("planche.reservation.retirer")}
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      <p className="planche-session-note">{t(hote ? "planche.reservation.aide-hote" : "planche.reservation.aide")}</p>
      {hote ? (
        <>
          <div className="planche-session-actions">
            <select value={p.inviteChoisi} onChange={(ev) => p.onInvite(ev.target.value)} aria-label={t("planche.session.membre")} data-planche-session-membre="">
              <option value="">{e.membres === null ? t("planche.session.membres.chargement") : invitables.length ? t("planche.session.membre.choisir") : t("planche.session.membres.aucun")}</option>
              {invitables.map((m) => <option key={m.userId} value={m.userId}>{m.email || m.userId}{m.ecrit ? "" : ` · ${t("planche.session.droit.lecture")}`}</option>)}
            </select>
            <button type="button" className="planche-bouton-texte" disabled={!p.inviteChoisi || p.occupe} onClick={p.onInviter} data-planche-session-inviter="">{t("planche.session.inviter")}</button>
            <button type="button" className="planche-bouton-texte" disabled={p.occupe} onClick={p.onArreter} data-planche-session-arreter="">{t("planche.session.arreter")}</button>
          </div>
        </>
      ) : (
        <>
          {sansHote && <p className="planche-session-note" data-planche-session-orpheline="">{t(e.projet.proprietaire ? "planche.session.sans-hote.proprietaire" : "planche.session.sans-hote.membre")}</p>}
          {sansHote && e.projet.proprietaire && aClore === e.session.id ? (
            <ConfirmerCloture nom={e.session.nom} occupe={p.occupe} onAnnuler={() => setAClore(null)} onClore={() => { setAClore(null); p.onArreter(); }} />
          ) : (
            <div className="planche-session-actions">
              <button type="button" className="planche-bouton-texte" disabled={p.occupe} onClick={p.onQuitter} data-planche-session-quitter="">{t("planche.session.quitter")}</button>
              {sansHote && e.projet.proprietaire && <button type="button" className="planche-bouton-texte" disabled={p.occupe} onClick={() => setAClore(e.session.id)} data-planche-session-clore={e.session.id}>{t("planche.session.clore")}</button>}
            </div>
          )}
        </>
      )}
      {p.erreur && <p className="planche-session-erreur" role="alert">{p.erreur}</p>}
      {p.note && <p className="planche-session-note" role="status">{p.note}</p>}
      <ReglesSession />
    </div>
  );
}

/** Bandeau de présence dans la vue (maquette 6a) : participants colorés, état de la connexion. */
export function BandeauSessionDessin(p: { readonly participants: readonly (ParticipantDessin & { readonly connecte: boolean })[]; readonly moi: string; readonly couleurs: ReadonlyMap<string, string>; readonly canal: EtatCanal; readonly lecture: boolean; readonly onOuvrir: () => void }) {
  const presents = p.participants.filter((x) => x.connecte || x.userId === p.moi);
  return (
    <div className="planche-session-bandeau" role="status" data-planche-session-bandeau={p.canal} data-planche-session-presents={presents.length}>
      <button type="button" className="planche-session-bandeau-titre" onClick={p.onOuvrir}>{t("planche.session.titre")}</button>
      {presents.map((x) => (
        <span key={x.userId} className={`planche-session-pastille${x.userId === p.moi ? " planche-session-pastille-moi" : ""}`} style={x.userId === p.moi ? undefined : { ["--planche-participant" as string]: p.couleurs.get(x.userId) ?? "" }} data-planche-session-present={x.userId}>
          {x.userId === p.moi ? t("planche.session.vous") : x.nom}
        </span>
      ))}
      <span className="planche-session-bandeau-etat">· {t(`planche.session.canal.${p.canal}`)}{p.lecture ? ` · ${t("planche.session.lecture-seule")}` : ""}</span>
    </div>
  );
}
