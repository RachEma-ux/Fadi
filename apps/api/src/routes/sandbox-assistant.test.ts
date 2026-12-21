import express from "express";
import request from "supertest";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { SessionUser } from "../lib/auth.js";
import { assistantPorts, type DemandeAssistant, type ProjetAssistant, type ReglagesAssistant } from "../lib/sandbox-assistant.js";
import { type BancAssistant, type ConsentementAssistant } from "../lib/sandbox-assistant-stockage.js";
import type { StudioPolitiqueTransfert } from "@parcours/atelier-model/studio-agents";

// Pas de pool, capture réseau externe, secret, service fournisseur ni e/s. Les middlewares d'autorité sont réels.
vi.mock("../db/client.js", () => ({ db: {}, pool: {} }));
vi.mock("../lib/sandbox-agents.js", () => ({ gestionnairesMcpPlanche: vi.fn(), resoudreJetonAgentPlanche: vi.fn() }));
let creer: typeof import("./sandbox-assistant.js")["creerSandboxAssistantRouter"];
beforeAll(async () => { creer = (await import("./sandbox-assistant.js")).creerSandboxAssistantRouter; });
afterEach(() => vi.unstubAllEnvs());

const demande: DemandeAssistant = { planche: "planche-temoin", projet: "projet-temoin", version: 8,
  incarnation: "b29237f8-f477-4e12-b811-3db3f87549b0", classification: "interne", texte: "  Une légende\nfaçade nord.  " };
const reglages = { service: "service-temoin", revision: "r1", plafondCentimes: 450, devise: "CHF", retentionMinutes: 37 };
const politique: StudioPolitiqueTransfert = { transfertsExternes: "avec-consentement", classificationsAdmises: ["interne"],
  contrat: "contrat-temoin", fournisseursAutorises: ["service-temoin"] };
const sortie = { texte: "Un texte seulement.", hypotheses: ["Station sèche"], coutCentimes: 40, devise: "CHF", retentionMinutes: 37 };
const autorite = { id: "service-temoin", version: "v1", revision: "s1", contrat: "contrat-temoin", droits: "usage indiqué",
  quotas: "bornés", devise: "CHF", destinataire: "Traitement témoin à Zurich", retentionMinutes: 37, coutCentimes: 420, accesAtteste: true as const };
function banc(configure = true, portPresent = true) {
  const projet: ProjetAssistant = { id: demande.projet, nom: "Bâtiment témoin", interdit: false, revision: null, exportable: true };
  const data = { version: demande.version, configuration: configure ? { ...reglages } : null as ReglagesAssistant | null, politique: { ...politique } };
  const apercus = new Map<string, ConsentementAssistant>();
  // Suivi de #877 (P1-1) : le port ne doit jamais être appelé pendant la transaction verrouillée de `verifier`.
  const etat = { enTransaction: false, appelsSousVerrou: 0 };
  const generer = vi.fn(async (_: unknown, _signal: AbortSignal): Promise<unknown> => {
    if (etat.enTransaction) etat.appelsSousVerrou++;
    return sortie;
  });
  const proposer = vi.fn(async (_compte: string, _planche: string, _incarnation: string, _port: unknown, _lot: unknown) => true);
  const preparer: BancAssistant["preparer"] = async (c, id, p) =>
    c === "c1" && id === projet.id && p.planche === demande.planche && p.version === data.version && p.incarnation === demande.incarnation
      ? { reglages: data.configuration, projet } : null;
  const retirer: BancAssistant["retirer"] = async (n, c, s) => {
    const a = apercus.get(n);
    if (a?.compte === c && a.session === s) apercus.delete(n);
  };
  const depot: BancAssistant = {
    lire: async () => data.configuration,
    sauver: async r => { data.configuration = r && { ...r, revision: "r2" }; },
    preparer, retirer,
    inscrire: async a => {
      for (const [k, v] of apercus) if (v.compte === a.compte && v.planche === a.planche) apercus.delete(k);
      apercus.set(a.identite, a);
    },
    prendre: async (n, c, s) => {
      const a = apercus.get(n);
      if (!a || a.compte !== c || a.session !== s || a.expireLe.getTime() <= Date.now()) return null;
      apercus.delete(n); return a.engagement;
    },
    verifier: async (c, id, p, f) => {
      etat.enTransaction = true;
      try {
        const s = await preparer(c, id, p); return s ? await f(s) : null;
      } finally { etat.enTransaction = false; }
    },
  };
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    const role = req.header("x-temoin");
    if (role !== "anonyme") {
      req.user = { id: role === "autre" ? "c2" : "c1", platformRole: role?.startsWith("admin") ? "admin" : "user",
        status: "active", mfaEnabled: role !== "admin-sans-mfa", mfaVerified: role !== "admin-session-faible" } as SessionUser;
      req.sessionToken = req.header("x-session-temoin") ?? "session-a";
    }
    next();
  });
  app.use(creer({ banc: depot, ports: assistantPorts(portPresent ? [{ autorite, generer }] : []), politique: () => data.politique, proposer }));
  const api = request(app);
  const revoir = (d: object = demande) => api.post("/apercu").send(d);
  const consentir = (apercu: string, options: object = {}) => api.post("/generer").send({ ...demande, apercu, accord: true, ...options });
  return { projet, api, data, revoir, consentir, generer, proposer, apercus, etat };
}

describe("Assistant intégré : autorité et consentement indivisible", () => {
  it("sans configuration, sans port ou sans contrat : aucun aperçu et aucun appel", async () => {
    const sans = banc(false), sansPort = banc(true, false), sansContrat = banc();
    sansContrat.data.politique.contrat = null;
    for (const c of [sans, sansPort, sansContrat]) {
      expect((await c.api.get("/etat")).body).toEqual({ configure: false, administration: false });
      expect((await c.revoir()).body).toEqual({ error: "assistant_non_configure" });
      expect(c.generer).not.toHaveBeenCalled();
    }
  });
  it("réserve les réglages attestés à une session administrateur avec MFA", async () => {
    const c = banc(); vi.stubEnv("FADI_ADMIN_ENABLED", "true");
    for (const role of ["utilisateur", "autre", "anonyme"]) {
      expect((await c.api.get("/reglages").query({ admin: true }).set("x-temoin", role)).status).toBe(404);
      expect((await c.api.put("/reglages").set("x-temoin", role).send({ reglages: null })).status).toBe(404);
    }
    for (const role of ["admin-sans-mfa", "admin-session-faible"])
      expect((await c.api.get("/reglages").set("x-temoin", role)).status).toBe(403);
    expect((await c.api.get("/reglages").set("x-temoin", "admin")).body.services).toEqual([{ devise: "CHF", id: "service-temoin", retentionMinutes: 37, destinataire: autorite.destinataire }]);
    const { revision: _, ...configuration } = reglages;
    for (const incorrect of [{ retentionMinutes: 15 }, { devise: "USD" }, { plafondCentimes: 0 }, { service: "autre" }])
      expect((await c.api.put("/reglages").set("x-temoin", "admin").send({ reglages: { ...configuration, ...incorrect } })).status).toBe(422);
    expect((await c.api.put("/reglages").set("x-temoin", "admin").send({ reglages: { ...configuration, url: "non" } })).status).toBe(400);
    expect((await c.api.put("/reglages").set("x-temoin", "admin").send({ reglages: configuration })).status).toBe(204);
    expect((await c.api.put("/reglages").set("x-temoin", "admin").send({ reglages: null })).status).toBe(204);
    expect(c.generer).not.toHaveBeenCalled();
  });
  it("montre les données exactes et exige un accord explicite, sans données cachées transmises", async () => {
    const c = banc();
    expect((await c.api.post("/apercu").set("x-temoin", "anonyme").send(demande)).status).toBe(401);
    const a = await c.revoir();
    expect(a.status).toBe(200);
    expect(a.body).toMatchObject({ texte: demande.texte, projet: c.projet.nom, classification: demande.classification, destinataire: autorite.destinataire, retentionMinutes: 37, plafondCentimes: 450, devise: "CHF" });
    expect(c.generer).not.toHaveBeenCalled();
    expect((await c.consentir(a.body.apercu, { accord: false })).status).toBe(400);
    expect(c.generer).not.toHaveBeenCalled();
    const [x,y] = await Promise.all([c.consentir(a.body.apercu), c.consentir(a.body.apercu)]);
    expect([x.status,y.status].sort()).toEqual([200,409]);
    expect((x.status === 200 ? x : y).body).toEqual({ texte: sortie.texte, hypotheses: sortie.hypotheses, nature: "genere_non_contractuel", propositionEnAttente: false });
    expect(c.generer).toHaveBeenCalledExactlyOnceWith({ texte: demande.texte, retentionMinutes: 37, plafondCentimes: 450, devise: "CHF" }, expect.any(AbortSignal));
    expect(c.proposer).not.toHaveBeenCalled();
  });
  it("autre session, autre compte, altération, refus explicite et expiration ne transmettent rien", async () => {
    const c = banc();
    expect((await c.api.post("/apercu").set("x-temoin", "autre").send(demande)).status).toBe(404);
    const a = (await c.revoir()).body.apercu as string;
    expect((await c.consentir(a).set("x-session-temoin", "session-b")).status).toBe(409);
    expect((await c.consentir(a).set("x-temoin", "autre")).status).toBe(409);
    expect((await c.consentir(a, { texte: "Texte modifié" })).status).toBe(409);
    expect((await c.consentir(a)).status).toBe(409);
    const b = (await c.revoir()).body.apercu as string;
    expect((await c.api.post("/refuser").send({ apercu: b })).status).toBe(204);
    expect((await c.consentir(b)).status).toBe(409);
    const d = (await c.revoir()).body.apercu as string;
    for (const v of c.apercus.values()) v.expireLe = new Date(0);
    expect((await c.consentir(d)).status).toBe(409);
    expect(c.generer).not.toHaveBeenCalled();
  });
  it("revérifie l'incarnation, la configuration et le blocage du projet après aperçu", async () => {
    for (const change of [(c: ReturnType<typeof banc>) => c.projet.interdit = true,
      (c: ReturnType<typeof banc>) => c.data.configuration = { ...reglages, revision: "autre" },
      (c: ReturnType<typeof banc>) => c.data.version += 1, (c: ReturnType<typeof banc>) => c.projet.exportable = false]) {
      const c = banc(), a = (await c.revoir()).body.apercu;
      change(c);
      expect((await c.consentir(a)).status).toBe(409);
      expect(c.generer).not.toHaveBeenCalled();
    }
    const c = banc(); c.projet.interdit = true;
    expect((await c.revoir()).body.error).toBe("assistant_projet_interdit");
  });
  it("n’envoie au guichet de propositions que l’enveloppe structurée et la version vérifiée", async () => {
    const c = banc();
    const lot = { versionBase: demande.version, portee: { genre: "selection", ids: ["f9"] }, demande: "Déplacer la face",
      proposition: { contrat: "planche-actions/1", nom: "Déplacement", actions: [{ action: "deplacer", params: { vecteur: [0, 0, 1], elements: ["f9"] } }] } };
    for (const invalide of [{ ...lot, versionBase: 7 }, { ...lot, script: "planche.modifier()" }, { ...lot, acteur: "faux" }]) {
      c.generer.mockResolvedValueOnce({ ...sortie, proposition: invalide });
      const r = await c.consentir((await c.revoir()).body.apercu);
      expect(r.status).toBe(200); expect(r.body.propositionEnAttente).toBe(false); expect(r.body).not.toHaveProperty("proposition");
    }
    expect(c.proposer).not.toHaveBeenCalled();
    c.generer.mockResolvedValueOnce({ ...sortie, proposition: lot });
    const r = await c.consentir((await c.revoir()).body.apercu);
    expect(r.body.propositionEnAttente).toBe(true);
    expect(c.proposer).toHaveBeenCalledExactlyOnceWith("c1", demande.planche, demande.incarnation, expect.anything(),
      expect.objectContaining({ versionBase: demande.version, portee: lot.portee }));
  });
  it("bloque une classification non attestée et refuse une sortie hors coût ou durée sans réessai", async () => {
    const c = banc();
    expect((await c.revoir({ ...demande, classification: "publique" })).status).toBe(422);
    expect((await c.revoir({ ...demande, classification: "confidentielle" })).status).toBe(400);
    expect((await c.revoir({ ...demande, piece: "image" })).status).toBe(400);
    for (const alt of [{ coutCentimes: 421 }, { retentionMinutes: 38 }, { devise: "USD" }]) {
      const a = (await c.revoir()).body.apercu;
      c.generer.mockResolvedValueOnce({ ...sortie, ...alt });
      expect((await c.consentir(a)).status).toBe(424);
      expect((await c.consentir(a)).status).toBe(409);
    }
    expect(c.generer).toHaveBeenCalledTimes(3);
    expect(c.proposer).not.toHaveBeenCalled();
  });
  it("appelle le port hors de la transaction verrouillée, puis relit la Planche avant de rendre ou proposer (suivi de #877)", async () => {
    const lot = { versionBase: demande.version, portee: { genre: "selection", ids: ["f9"] }, demande: "Déplacer la face",
      proposition: { contrat: "planche-actions/1", nom: "Déplacement", actions: [{ action: "deplacer", params: { vecteur: [0, 0, 1], elements: ["f9"] } }] } };
    const ok = banc();
    ok.generer.mockImplementationOnce(async () => { if (ok.etat.enTransaction) ok.etat.appelsSousVerrou++; return { ...sortie, proposition: lot }; });
    expect((await ok.consentir((await ok.revoir()).body.apercu)).body.propositionEnAttente).toBe(true);
    expect(ok.etat.appelsSousVerrou).toBe(0);
    // Pendant la génération : nouvelle version de la Planche, projet interdit, réglages changés ou droits perdus.
    for (const change of [(c: ReturnType<typeof banc>) => { c.data.version += 1; }, (c: ReturnType<typeof banc>) => { c.projet.interdit = true; },
      (c: ReturnType<typeof banc>) => { c.data.configuration = { ...reglages, revision: "autre" }; },
      (c: ReturnType<typeof banc>) => { c.data.configuration = null; }]) {
      const c = banc(), a = (await c.revoir()).body.apercu;
      c.generer.mockImplementationOnce(async () => { change(c); return { ...sortie, proposition: lot }; });
      const r = await c.consentir(a);
      expect([r.status, r.body.error]).toEqual([409, "assistant_apercu_perime"]);
      expect(r.body).not.toHaveProperty("texte");
      expect(c.generer).toHaveBeenCalledTimes(1);
      expect(c.proposer).not.toHaveBeenCalled();
    }
  });
});
