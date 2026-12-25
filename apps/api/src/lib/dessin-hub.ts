/**
 * Dessiner à plusieurs — répartiteur en mémoire du canal des sessions de dessin (cas 4, lot C1, étape 6). Mêmes règles
 * que le répartiteur du Studio (`temps-reel-hub.ts`) : la table des connexions n'est jamais une autorisation ; chaque
 * connexion relit son droit (compte, accès au projet, participation à une session ouverte) toutes les
 * `revalidationMs` et ne reçoit rien tant que ce droit n'est pas frais ; file d'envoi bornée ; battement. Dépendances
 * injectées : testé sans base ni réseau par `dessin-hub.test.ts`.
 */
import { randomUUID } from "node:crypto";
import { BORNES_TEMPS_REEL, FERMETURE, LimiteurDebit } from "./temps-reel-protocole.js";
import type { SignalTempsReel } from "./temps-reel-signaux.js";
import {
  lireMessageDessin, MESSAGES_ERREUR_DESSIN,
  type CodeErreurDessin, type DroitDessin, type MessageClientDessin, type MessageServeurDessin, type ParticipantDessin,
} from "./dessin-protocole.js";

export interface DependancesDessin {
  maintenant(): number;
  verifierCompte(jeton: string): Promise<{ userId: string } | null>;
  /** Droit de la personne dans la session : ouverte, participante, accès au projet ; sinon null. */
  droit(sessionId: string, userId: string): Promise<DroitDessin | null>;
  /** Participants enregistrés de la session (hôte compris), avec leur nom. */
  participants(sessionId: string): Promise<Omit<ParticipantDessin, "connecte">[]>;
  journal(niveau: "info" | "warn" | "error", message: string, details?: Record<string, unknown>): void;
}

export interface PriseDessin {
  envoyer(texte: string): void;
  fermer(code: number, raison: string): void;
  enAttente(): number;
  ping(): void;
}

interface ConnexionDessin {
  id: string;
  userId: string;
  jeton: string;
  prise: PriseDessin;
  salle: SalleDessin | null;
  droit: DroitDessin;
  droitRelu: number;
  vivant: boolean;
  fermee: boolean;
  limiteur: LimiteurDebit;
  revalidation: Promise<void> | null;
}

interface SalleDessin {
  sessionId: string;
  connexions: Set<ConnexionDessin>;
  seq: number;
}

const frais = (c: ConnexionDessin, maintenant: number) => c.droitRelu > 0 && maintenant - c.droitRelu <= BORNES_TEMPS_REEL.fraicheurDroitMs;

export class HubDessin {
  private readonly connexions = new Set<ConnexionDessin>();
  private readonly salles = new Map<string, SalleDessin>();

  constructor(private readonly d: DependancesDessin) {}

  get taille(): number { return this.connexions.size; }

  ouvrir(prise: PriseDessin, jeton: string, userId: string): ConnexionDessin | null {
    if ([...this.connexions].filter((c) => c.userId === userId).length >= BORNES_TEMPS_REEL.connexionsParCompte) {
      prise.fermer(FERMETURE.tropDeConnexions, "trop-de-connexions");
      return null;
    }
    const c: ConnexionDessin = { id: randomUUID(), userId, jeton, prise, salle: null, droit: "lecture", droitRelu: 0, vivant: true, fermee: false, limiteur: new LimiteurDebit(), revalidation: null };
    this.connexions.add(c);
    this.brut(c, { v: 1, type: "bienvenue", connexionId: c.id, userId, battementMs: BORNES_TEMPS_REEL.battementMs }, false);
    return c;
  }

  async recevoir(c: ConnexionDessin, brut: string | Buffer): Promise<void> {
    if (c.fermee) return;
    const lu = lireMessageDessin(brut);
    if (!lu.ok) {
      if (lu.motif === "trop-gros") return this.fermer(c, FERMETURE.fileSaturee, "message-trop-gros");
      return this.erreur(c, "message-invalide");
    }
    const m = lu.message;
    if (m.type !== "rejoindre" && m.type !== "quitter" && !c.limiteur.accepter(this.d.maintenant())) return;
    try {
      switch (m.type) {
        case "rejoindre": return await this.rejoindre(c, m.sessionId);
        case "quitter": return await this.sortir(c);
        case "ping": return this.brut(c, { v: 1, type: "pong" }, true);
        default: return this.ephemere(c, m);
      }
    } catch (e) {
      this.d.journal("error", "dessin : message non traité", { erreur: (e as Error).message, type: m.type });
      this.fermer(c, FERMETURE.protocole, "erreur-serveur");
    }
  }

  async fermee(c: ConnexionDessin): Promise<void> {
    if (!this.connexions.has(c)) return;
    c.fermee = true;
    this.connexions.delete(c);
    try { await this.sortir(c); }
    catch (e) { this.d.journal("warn", "dessin : sortie incomplète", { erreur: e instanceof Error ? e.message : String(e) }); }
  }

  battement(): void {
    for (const c of this.connexions) {
      if (!c.vivant) { this.fermer(c, FERMETURE.battementManque, "battement-manque"); continue; }
      c.vivant = false;
      try { c.prise.ping(); } catch { this.fermer(c, FERMETURE.battementManque, "battement-manque"); }
    }
  }

  pong(c: ConnexionDessin): void { c.vivant = true; }

  /** Relecture des droits (compte, projet, participation) de toutes les connexions, ou de celles d'une session. */
  async revalider(sessionId?: string): Promise<void> {
    await Promise.all([...this.connexions].filter((c) => !sessionId || c.salle?.sessionId === sessionId).map((c) => this.revaliderUne(c)));
  }

  /**
   * Accès ou compte changé par une route : plus rien n'est diffusé aux connexions concernées avant la relecture de leur
   * droit, sans attendre la relecture périodique. Une session ne dit pas son projet : un accès changé les relit toutes.
   */
  async signal(s: SignalTempsReel): Promise<void> {
    if (s.type === "studio-revision") return;
    const cibles = [...this.connexions].filter((c) => s.type === "session-compte" || !s.userId || c.userId === s.userId);
    for (const c of cibles) c.droitRelu = 0;
    await Promise.all(cibles.map(async (c) => {
      // Une relecture déjà partie a pu lire l'ancien droit : elle ne compte pas.
      if (c.revalidation) await c.revalidation;
      c.droitRelu = 0;
      await this.revaliderUne(c);
    }));
  }

  /** Opération enregistrée par la route : annoncée à toute la salle (chacun la relit par HTTP avec son droit). */
  operation(sessionId: string, seq: number, de: string): void {
    const salle = this.salles.get(sessionId);
    if (!salle) return;
    salle.seq = Math.max(salle.seq, seq);
    this.diffuser(salle, { v: 1, type: "operation", seq, de }, false);
  }

  /** Participants ou droits changés par une route : droits relus, puis liste diffusée ; une personne retirée est coupée. */
  async participantsChanges(sessionId: string): Promise<void> {
    const salle = this.salles.get(sessionId);
    if (!salle) return;
    for (const c of salle.connexions) c.droitRelu = 0;
    await this.revalider(sessionId);
    await this.diffuserParticipants(salle);
  }

  /** (F19, lot 4) Réservations changées par une route : annoncées à toute la salle. */
  reservations(sessionId: string): void {
    const salle = this.salles.get(sessionId);
    if (salle) this.diffuser(salle, { v: 1, type: "reservations" }, false);
  }

  /** Session close par une route : chacun est prévenu, puis coupé. */
  close(sessionId: string): void {
    const salle = this.salles.get(sessionId);
    if (!salle) return;
    for (const c of [...salle.connexions]) {
      this.brut(c, { v: 1, type: "session-close" }, false);
      this.fermer(c, FERMETURE.sessionIndisponible, "session-close");
    }
    this.salles.delete(sessionId);
  }

  connectes(sessionId: string): string[] {
    return [...new Set([...(this.salles.get(sessionId)?.connexions ?? [])].map((c) => c.userId))];
  }

  arreter(): void {
    for (const c of [...this.connexions]) this.fermer(c, FERMETURE.arretServeur, "arret-serveur");
  }

  // --- interne ---

  private async revaliderUne(c: ConnexionDessin): Promise<void> {
    if (c.revalidation) return c.revalidation;
    c.revalidation = (async () => {
      try {
        const compte = await this.d.verifierCompte(c.jeton);
        if (!compte || compte.userId !== c.userId) return this.fermer(c, FERMETURE.nonAuthentifie, "session-expiree");
        if (c.salle) {
          const droit = await this.d.droit(c.salle.sessionId, c.userId);
          if (!droit) return this.fermer(c, FERMETURE.accesRetire, "acces-retire");
          c.droit = droit;
        }
        if (!c.fermee) c.droitRelu = this.d.maintenant();
      } catch (e) {
        c.droitRelu = 0;
        this.d.journal("warn", "dessin : relecture des droits impossible", { erreur: (e as Error).message });
      } finally {
        c.revalidation = null;
      }
    })();
    return c.revalidation;
  }

  private async rejoindre(c: ConnexionDessin, sessionId: string): Promise<void> {
    if (c.salle) return this.erreur(c, "deja-en-session");
    const droit = await this.d.droit(sessionId, c.userId);
    // Même réponse pour une session inexistante, close ou sans participation : rien ne révèle son existence.
    if (!droit) return this.erreur(c, "session-indisponible");
    if (c.fermee) return;
    let salle = this.salles.get(sessionId);
    if (!salle) {
      salle = { sessionId, connexions: new Set(), seq: 0 };
      this.salles.set(sessionId, salle);
    }
    c.droit = droit;
    c.droitRelu = this.d.maintenant();
    c.salle = salle;
    salle.connexions.add(c);
    const participants = await this.liste(salle);
    this.brut(c, { v: 1, type: "etat", sessionId, seq: salle.seq, participants }, false);
    await this.diffuserParticipants(salle, c);
  }

  private async sortir(c: ConnexionDessin): Promise<void> {
    const salle = c.salle;
    if (!salle) return;
    c.salle = null;
    salle.connexions.delete(c);
    if (![...salle.connexions].some((x) => x.userId === c.userId)) {
      this.diffuser(salle, { v: 1, type: "curseur-masque", de: c.userId }, true);
      this.diffuser(salle, { v: 1, type: "trace-masque", de: c.userId }, true);
    }
    if (!salle.connexions.size) this.salles.delete(salle.sessionId);
    else await this.diffuserParticipants(salle);
  }

  private ephemere(c: ConnexionDessin, m: Exclude<MessageClientDessin, { type: "rejoindre" | "quitter" | "ping" }>): void {
    const salle = c.salle;
    if (!salle) return this.erreur(c, "pas-en-session");
    switch (m.type) {
      case "curseur":
        return this.diffuser(salle, { v: 1, type: "curseur", de: c.userId, point: m.point, ...(m.inference ? { inference: m.inference } : {}), ...(m.saisie ? { saisie: m.saisie } : {}), ...(m.outil ? { outil: m.outil } : {}) }, true);
      case "curseur-masque":
        return this.diffuser(salle, { v: 1, type: "curseur-masque", de: c.userId }, true);
      case "trace":
        // Le tracé en cours d'une personne en lecture n'est pas relayé : elle ne dessine pas.
        if (c.droit !== "dessine") return this.erreur(c, "lecture-seule");
        return this.diffuser(salle, { v: 1, type: "trace", de: c.userId, genre: m.genre, points: m.points }, true);
      case "trace-masque":
        return this.diffuser(salle, { v: 1, type: "trace-masque", de: c.userId }, true);
    }
  }

  private async liste(salle: SalleDessin): Promise<ParticipantDessin[]> {
    const connectes = new Set([...salle.connexions].map((c) => c.userId));
    return (await this.d.participants(salle.sessionId)).map((p) => ({ ...p, connecte: connectes.has(p.userId) }));
  }

  private async diffuserParticipants(salle: SalleDessin, sauf?: ConnexionDessin): Promise<void> {
    const participants = await this.liste(salle);
    const maintenant = this.d.maintenant();
    for (const c of salle.connexions) if (c !== sauf && frais(c, maintenant)) this.brut(c, { v: 1, type: "participants", participants }, false);
  }

  private diffuser(salle: SalleDessin, m: MessageServeurDessin, ephemere: boolean): void {
    const maintenant = this.d.maintenant();
    const auteur = "de" in m ? m.de : null;
    for (const c of salle.connexions) {
      // Rien à une connexion dont le droit n'est pas frais ; un éphémère n'est jamais renvoyé à son auteur.
      if (!frais(c, maintenant) || (ephemere && auteur === c.userId)) continue;
      this.brut(c, m, ephemere);
    }
  }

  private brut(c: ConnexionDessin, m: MessageServeurDessin, ephemere: boolean): void {
    if (c.fermee) return;
    const texte = JSON.stringify(m);
    if (c.prise.enAttente() + texte.length > BORNES_TEMPS_REEL.fileEnvoiOctets) {
      if (ephemere) return;
      return this.fermer(c, FERMETURE.fileSaturee, "file-saturee");
    }
    try { c.prise.envoyer(texte); } catch { this.fermer(c, FERMETURE.fileSaturee, "envoi-impossible"); }
  }

  private erreur(c: ConnexionDessin, code: CodeErreurDessin): void {
    this.brut(c, { v: 1, type: "erreur", code, message: MESSAGES_ERREUR_DESSIN[code] }, false);
  }

  private fermer(c: ConnexionDessin, code: number, raison: string): void {
    if (c.fermee) return;
    c.fermee = true;
    c.droitRelu = 0;
    try { c.prise.fermer(code, raison); } catch { /* déjà fermée */ }
    void this.fermee(c);
  }
}

export type { ConnexionDessin };
