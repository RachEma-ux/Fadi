/**
 * Dessiner à plusieurs — répartiteur du canal des sessions de dessin (cas 4, lot C1, étape 6) : prises et base
 * simulées, horloge maîtrisée. La recette `apps/web/e2e/planche-a-plusieurs.mjs` rejoue ces scénarios sur l'API réelle.
 */
import { describe, expect, it } from "vitest";
import { HubDessin, type DependancesDessin, type PriseDessin } from "./dessin-hub.js";
import { lireMessageDessin, type DroitDessin, type MessageServeurDessin } from "./dessin-protocole.js";
import { BORNES_TEMPS_REEL, FERMETURE } from "./temps-reel-protocole.js";

class FaussePrise implements PriseDessin {
  recus: MessageServeurDessin[] = [];
  fermeture: { code: number; raison: string } | null = null;
  envoyer(t: string) { this.recus.push(JSON.parse(t) as MessageServeurDessin); }
  fermer(code: number, raison: string) { this.fermeture = { code, raison }; }
  enAttente() { return 0; }
  ping() {}
  de<T extends MessageServeurDessin["type"]>(type: T) { return this.recus.filter((m): m is Extract<MessageServeurDessin, { type: T }> => m.type === type); }
}

function monde() {
  let t = 1_000_000;
  const droits = new Map<string, DroitDessin | null>([["hote", "dessine"], ["alice", "dessine"], ["bob", "lecture"], ["tiers", null]]);
  const traces: string[] = [];
  const d: DependancesDessin = {
    maintenant: () => t,
    verifierCompte: async (jeton) => ({ userId: jeton.split(":")[0]! }),
    droit: async (sessionId, userId) => (sessionId === "sd_1" ? droits.get(userId) ?? null : null),
    participants: async () => [...droits.entries()].filter(([, v]) => v).map(([userId, droit]) => ({ userId, nom: `Nom ${userId}`, droit: droit!, hote: userId === "hote" })),
    journal: (niveau, message) => { traces.push(`${niveau} ${message}`); },
  };
  const hub = new HubDessin(d);
  let n = 0;
  const connecter = (userId: string) => {
    const prise = new FaussePrise();
    const c = hub.ouvrir(prise, `${userId}:${n++}`, userId)!;
    const envoyer = (m: Record<string, unknown>) => hub.recevoir(c, JSON.stringify({ v: 1, ...m }));
    return { prise, c, envoyer };
  };
  return { hub, d, traces, droits, connecter, avancer: (ms: number) => { t += ms; } };
}

describe("dessiner à plusieurs — canal", () => {
  it("les participants rejoignent et se voient ; un tiers reçoit la même réponse qu'une session inexistante", async () => {
    const m = monde();
    const h = m.connecter("hote"), a = m.connecter("alice"), x = m.connecter("tiers");
    await h.envoyer({ type: "rejoindre", sessionId: "sd_1" });
    await a.envoyer({ type: "rejoindre", sessionId: "sd_1" });
    await x.envoyer({ type: "rejoindre", sessionId: "sd_1" });
    const y = m.connecter("tiers");
    await y.envoyer({ type: "rejoindre", sessionId: "sd_inconnue" });
    expect(h.prise.de("etat")[0]!.participants.find((p) => p.userId === "hote")).toMatchObject({ hote: true, connecte: true, droit: "dessine" });
    expect(h.prise.de("participants").at(-1)!.participants.find((p) => p.userId === "alice")!.connecte).toBe(true);
    expect(x.prise.de("erreur")[0]!.code).toBe("session-indisponible");
    expect(y.prise.de("erreur")[0]).toEqual(x.prise.de("erreur")[0]);
    expect(m.hub.connectes("sd_1").sort()).toEqual(["alice", "hote"]);
  });

  it("curseur nommé, inférence et saisie relayés aux autres, jamais à l'auteur ; tracé en cours refusé en lecture", async () => {
    const m = monde();
    const h = m.connecter("hote"), a = m.connecter("alice"), b = m.connecter("bob");
    for (const p of [h, a, b]) await p.envoyer({ type: "rejoindre", sessionId: "sd_1" });
    await a.envoyer({ type: "curseur", point: { x: 1, y: 2, z: 0 }, inference: "Extrémité", saisie: "4,20", outil: "ligne" });
    expect(h.prise.de("curseur")).toEqual([{ v: 1, type: "curseur", de: "alice", point: { x: 1, y: 2, z: 0 }, inference: "Extrémité", saisie: "4,20", outil: "ligne" }]);
    expect(a.prise.de("curseur")).toHaveLength(0);
    await a.envoyer({ type: "trace", genre: "trait", points: [{ x: 0, y: 0, z: 0 }, { x: 4.2, y: 0, z: 0 }] });
    expect(b.prise.de("trace")[0]!.points).toHaveLength(2);
    await b.envoyer({ type: "trace", genre: "trait", points: [{ x: 0, y: 0, z: 0 }] });
    expect(b.prise.de("erreur").at(-1)!.code).toBe("lecture-seule");
    expect(h.prise.de("trace").filter((t) => t.de === "bob")).toHaveLength(0);
    // Une sortie efface curseur et tracé chez les autres.
    await a.envoyer({ type: "quitter" });
    expect(h.prise.de("curseur-masque").map((x) => x.de)).toContain("alice");
    expect(h.prise.de("trace-masque").map((x) => x.de)).toContain("alice");
  });

  it("accès retiré dans le projet : plus rien ne part dès le signal, puis la connexion est coupée ; les autres continuent", async () => {
    const m = monde();
    const h = m.connecter("hote"), a = m.connecter("alice"), b = m.connecter("bob");
    for (const p of [h, a, b]) await p.envoyer({ type: "rejoindre", sessionId: "sd_1" });
    m.droits.set("bob", null);
    const relu = m.hub.signal({ type: "acces", projectId: "p" });
    await h.envoyer({ type: "curseur", point: { x: 1, y: 2, z: 0 } });
    expect(b.prise.de("curseur")).toHaveLength(0);
    await relu;
    expect(b.prise.fermeture).toEqual({ code: FERMETURE.accesRetire, raison: "acces-retire" });
    await h.envoyer({ type: "curseur", point: { x: 3, y: 2, z: 0 } });
    expect([a.prise.de("curseur").length, a.prise.fermeture]).toEqual([1, null]);
  });

  it("une relecture commencée avant le retrait ne rend pas le droit", async () => {
    const m = monde(), b = m.connecter("bob"), h = m.connecter("hote");
    for (const p of [h, b]) await p.envoyer({ type: "rejoindre", sessionId: "sd_1" });
    const avant = m.hub.revalider();
    m.droits.set("bob", null);
    await Promise.all([avant, m.hub.signal({ type: "acces", projectId: "p", userId: "bob" })]);
    expect(b.prise.fermeture?.raison).toBe("acces-retire");
  });

  it("opération annoncée à toute la salle ; personne retirée coupée ; session close : chacun prévenu", async () => {
    const m = monde();
    const h = m.connecter("hote"), a = m.connecter("alice");
    for (const p of [h, a]) await p.envoyer({ type: "rejoindre", sessionId: "sd_1" });
    m.hub.operation("sd_1", 3, "alice");
    expect(h.prise.de("operation")).toEqual([{ v: 1, type: "operation", seq: 3, de: "alice" }]);
    expect(a.prise.de("operation")).toHaveLength(1);
    m.droits.set("alice", null);
    await m.hub.participantsChanges("sd_1");
    expect(a.prise.fermeture?.code).toBe(FERMETURE.accesRetire);
    m.hub.close("sd_1");
    expect(h.prise.de("session-close")).toHaveLength(1);
    expect(h.prise.fermeture?.code).toBe(FERMETURE.sessionIndisponible);
  });

  it("un droit qui n'est plus frais ne reçoit rien ; débit borné ; message forgé refusé", async () => {
    const m = monde();
    const h = m.connecter("hote"), a = m.connecter("alice");
    for (const p of [h, a]) await p.envoyer({ type: "rejoindre", sessionId: "sd_1" });
    m.avancer(BORNES_TEMPS_REEL.fraicheurDroitMs + 1);
    await a.envoyer({ type: "curseur", point: { x: 0, y: 0, z: 0 } });
    expect(h.prise.de("curseur")).toHaveLength(0);
    await m.hub.revalider();
    for (let i = 0; i < 20; i++) await a.envoyer({ type: "curseur", point: { x: i, y: 0, z: 0 } });
    // Le curseur envoyé avant la relecture a pris une place de la seconde en cours.
    expect(h.prise.de("curseur").length).toBe(BORNES_TEMPS_REEL.messagesEphemeresParSeconde - 1);
    expect(lireMessageDessin(JSON.stringify({ v: 1, type: "curseur", point: { x: 0, y: 0, z: 0 }, de: "hote" })).ok).toBe(false);
    expect(lireMessageDessin(JSON.stringify({ v: 1, type: "trace", genre: "trait", points: Array.from({ length: 201 }, () => ({ x: 0, y: 0, z: 0 })) })).ok).toBe(false);
  });

  it("sortie pendant une lecture en échec : une trace, rien de levé", async () => {
    const m = monde();
    const h = m.connecter("hote"), a = m.connecter("alice");
    for (const p of [h, a]) await p.envoyer({ type: "rejoindre", sessionId: "sd_1" });
    m.d.participants = async () => { throw new Error("base indisponible"); };
    await expect(m.hub.fermee(a.c)).resolves.toBeUndefined();
    expect(m.traces).toEqual(["warn dessin : sortie incomplète"]);
    expect(m.hub.connectes("sd_1")).toEqual(["hote"]);
  });
});

it("±0,00 transmis à l'ouverture d'une session : altitude, système vertical et statut, rien d'autre", async () => {
  const { ZERO_SESSION } = await import("./dessin-protocole.js");
  const zero = { altitude: 42.84, systemeVertical: "EGM2008", statut: "estimee" };
  for (const z of [zero, { altitude: 0, systemeVertical: "", statut: null }, { altitude: null, systemeVertical: "", statut: null }]) expect(ZERO_SESSION.parse(z)).toEqual(z);
  for (const z of [{ ...zero, e: 1 }, { ...zero, nord: 0 }, { ...zero, latitude: 33 }, { ...zero, altitude: "42" }, { ...zero, altitude: Number.NaN }, { ...zero, altitude: null }, { ...zero, statut: "verifiee" }, { ...zero, systemeVertical: "x".repeat(41) }, {}]) expect(ZERO_SESSION.safeParse(z).success).toBe(false);
});
