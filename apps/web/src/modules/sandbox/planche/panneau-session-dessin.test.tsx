/** Panneau « Session de dessin » : listes pliées avec leur résumé, session sans hôte (propriétaire, membre), clôture dite une fois. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { PanneauSessionDessin, type EtatPanneauSession, type PropsPanneauSession } from "./panneau-session-dessin";
import { ApiSessionsDessin, dateHeureSuisse, type ProjetDessin } from "./session-dessin";

const rien = vi.fn();
const rendu = (etat: EtatPanneauSession, annoncee: string | null = null) => renderToStaticMarkup(createElement(PanneauSessionDessin, {
  etat, couleurs: new Map(), projetChoisi: "", inviteChoisi: "", erreur: null, note: null, occupe: false, annoncee,
  onProjet: rien, onOuvrir: rien, onRejoindre: rien, onInvite: rien, onInviter: rien, onDroit: rien, onRetirer: rien, onArreter: rien, onQuitter: rien, onClore: rien,
} satisfies PropsPanneauSession));
const texte = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
const mien: ProjetDessin = { id: "p1", nom: "Maison Morel", ecrit: true, proprietaire: true };
const partage: ProjetDessin = { ...mien, proprietaire: false };
const hors = (x: Partial<Extract<EtatPanneauSession, { genre: "hors-session" }>>): EtatPanneauSession => ({ genre: "hors-session", projets: [mien], invitations: [], sansHote: [], closes: [], ...x });
const enSession = (projet: ProjetDessin, parti: boolean): EtatPanneauSession => ({
  genre: "en-session", projet, moi: "moi", membres: [], canal: "connecte",
  session: { id: "s1", plancheId: "a", nom: "Esquisse nord", hoteId: "h", seq: 0, statut: "ouverte" },
  participants: [{ userId: "h", nom: "Compte supprimé", droit: "dessine", hote: true, connecte: false, ...(parti ? { parti } : {}) }, { userId: "moi", nom: "Léa", droit: "dessine", hote: false, connecte: true }],
});
const orpheline = { projet: mien, session: { id: "s1", nom: "Esquisse nord", hote: "Compte supprimé", creeLe: "2026-12-04T08:12:00.000Z" } };
const close = (id: string) => ({ projet: partage, session: { id, nom: "Esquisse nord", par: "Marie Dupont", le: "2026-12-22T12:05:00.000Z" } });

describe("panneau « Session de dessin »", () => {
  it("hors session : listes pliées par défaut, résumé visible ; « Sessions sans hôte » au propriétaire seulement", () => {
    const html = rendu(hors({ sansHote: [orpheline] }));
    expect(html.match(/<details/g)).toHaveLength(3);
    // Propriétaire : la liste des clôtures faites par le propriétaire ne paraît que si elle a une ligne.
    expect(html).not.toContain('data-planche-session-liste="closes"');
    expect(rendu(hors({ closes: [close("s1")] }))).toContain('data-planche-session-liste="closes"');
    expect(texte(rendu(hors({ projets: [partage] })))).toContain("Sessions closes par le propriétaire du projet aucune");
    expect(html).not.toMatch(/<details[^>]*\sopen/);
    // L'explication est la dernière section, repliée ; elle est aussi là pendant une session.
    for (const h of [html, rendu(enSession(mien, false))]) expect(h).toMatch(/data-planche-session-liste="regles"><summary>.*?Règles d’une session.*?<\/summary><p[^>]*>La session s’ouvre sur la Planche/);
    expect(texte(html)).toContain("Sessions sans hôte 1 session à clore");
    expect(texte(html)).toContain("Sessions où vous êtes invité aucune");
    expect(texte(html)).toContain("Hôte : Compte supprimé · ouverte le 04.12.2026 à 09:12");
    expect(texte(rendu(hors({ sansHote: [orpheline, { ...orpheline, session: { ...orpheline.session, id: "s2" } }] })))).toContain("2 sessions à clore");
    expect(rendu(hors({ projets: [partage] }))).not.toContain("sans-hote");
  });

  it("session close par le propriétaire : par qui, quand, traits gardés ; jamais redite quand la note l'annonce", () => {
    const html = rendu(hors({ projets: [partage], closes: [close("s1")] }));
    expect(texte(html)).toContain("Close par Marie Dupont le 22.12.2026 à 13:05. Vos traits restent.");
    // Un absent peut lire ceci sur un autre appareil : rien n'y est dit de la Planche de ce navigateur.
    expect(html.match(/<li data-planche-session-close.*?<\/li>/)![0]).not.toContain("navigateur");
    expect(rendu(hors({ projets: [partage], closes: [close("s1")] }), "s1")).not.toContain("data-planche-session-close=");
  });

  it("en session sans hôte : le propriétaire a le bouton, un membre la phrase seule ; hôte présent, ni l'un ni l'autre", () => {
    const p = rendu(enSession(mien, true)), m = rendu(enSession(partage, true)), h = rendu(enSession(mien, false));
    expect(p).toContain("data-planche-session-clore=");
    expect(texte(p)).toContain("parti");
    expect(m).toContain("data-planche-session-orpheline");
    expect(m).not.toContain("data-planche-session-clore=");
    expect(h).not.toContain("data-planche-session-orpheline");
    expect(h).not.toContain("data-planche-session-clore=");
  });

  it("heure suisse, été comme hiver ; un ancien serveur sans les deux listes est lu", async () => {
    expect(dateHeureSuisse("2026-12-22T23:30:00.000Z")).toEqual({ date: "23.12.2026", heure: "00:30" });
    expect(dateHeureSuisse("2026-07-01T10:00:00.000Z")).toEqual({ date: "01.07.2026", heure: "12:00" });
    const api = new ApiSessionsDessin(async () => new Response(JSON.stringify({ sessions: [] }), { status: 200 }));
    expect(await api.sessions("p1")).toEqual({ genre: "ok", valeur: { actif: true, sessions: [], closes: [], sansHote: [] } });
  });
});

const rienB = () => {};
const props = (proprietesRetenues: number): PropsPanneauSession => ({
  etat: { genre: "hors-session", projets: [], invitations: [], sansHote: [], closes: [], position: null, proprietesRetenues },
  couleurs: new Map(), projetChoisi: "", inviteChoisi: "", erreur: null, note: null, occupe: false,
  onProjet: rienB, onOuvrir: rienB, onRejoindre: rienB, onInvite: rienB, onInviter: rienB, onDroit: rienB, onRetirer: rienB, onArreter: rienB, onQuitter: rienB, onClore: rienB,
} as unknown as PropsPanneauSession);

describe("ouverture d'une session de dessin", () => {
  it("l'hôte lit combien de propriétés IFC ne partent pas ; rien quand toutes partent", () => {
    const html = renderToStaticMarkup(<PanneauSessionDessin {...props(3)} />);
    expect(html).toContain("Propriétés IFC non partagées : 3.");
    expect(renderToStaticMarkup(<PanneauSessionDessin {...props(0)} />)).not.toContain("data-planche-session-proprietes");
  });
});
