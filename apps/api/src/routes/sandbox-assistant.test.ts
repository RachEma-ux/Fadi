import express from "express";
import request from "supertest";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { SessionUser } from "../lib/auth.js";
import { assistantPorts, type DemandeAssistant, type ProjetAssistant, type ReglagesAssistant } from "../lib/sandbox-assistant.js";
import { type BancAssistant, type ConsentementAssistant, type Tx } from "../lib/sandbox-assistant-stockage.js";
import type { ContexteGeneration, QuotaAssistant, QuotaDeps } from "../lib/sandbox-assistant-quota.js";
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
function banc(configure = true, portPresent = true, regle: QuotaAssistant | null = { max: 100, fenetreMinutes: 60 }) {
  const projet: ProjetAssistant = { id: demande.projet, nom: "Bâtiment témoin", interdit: false, revision: null, exportable: true };
  const data = { version: demande.version, configuration: configure ? { ...reglages } : null as ReglagesAssistant | null, politique: { ...politique } };
  const apercus = new Map<string, ConsentementAssistant>();
  // Suivi de #877 (P1-1) : le port ne doit jamais être appelé pendant la transaction verrouillée de `verifier`.
  const etat = { enTransaction: false, appelsSousVerrou: 0 };
  const transaction = {} as Tx;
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
        const s = await preparer(c, id, p); return s ? await f(s, transaction) : null;
      } finally { etat.enTransaction = false; }
    },
  };
  // Doublure du quota (F23.6-Q) : réservations en mémoire ; la preuve en base est dans sandbox-assistant-quota.test.ts.
  const quota = { regle, reservations: [] as ContexteGeneration[], controles: [] as ContexteGeneration[], avantReservation: null as (() => void) | null, sousVerrou: [] as boolean[] };
  const quotaDeps: QuotaDeps = {
    regle: () => quota.regle,
    controler: async (c, r, reserver, tx) => {
      quota.controles.push(c);
      if (reserver) { quota.sousVerrou.push(etat.enTransaction && tx === transaction); quota.avantReservation?.(); }
      const n = quota.reservations.filter((x) => x.compte === c.compte).length;
      if (n >= r.max) return { limite: r.max, fenetreMinutes: r.fenetreMinutes, reessayerDansS: 42 };
      if (reserver) quota.reservations.push(c);
      return null;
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
  app.use(creer({ banc: depot, ports: assistantPorts(portPresent ? [{ autorite, generer }] : []), politique: () => data.politique, proposer, quota: quotaDeps }));
  const api = request(app);
  const revoir = (d: object = demande) => api.post("/apercu").send(d);
  const consentir = (apercu: string, options: object = {}) => api.post("/generer").send({ ...demande, apercu, accord: true, ...options });
  return { projet, api, data, revoir, consentir, generer, proposer, apercus, etat, quota };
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

describe("Assistant intégré : quota par compte (F23.6-Q)", () => {
  it("lit la règle de l'environnement sans valeur par défaut : les deux variables, entières et positives", async () => {
    const { lireQuotaAssistant, corpsQuotaAssistant } = await import("../lib/sandbox-assistant-quota.js");
    expect(lireQuotaAssistant({})).toBeNull();
    expect(lireQuotaAssistant({ ASSISTANT_QUOTA_GENERATIONS: "20" })).toBeNull();
    expect(lireQuotaAssistant({ ASSISTANT_QUOTA_FENETRE_MINUTES: "60" })).toBeNull();
    for (const [n, f] of [["0", "60"], ["-1", "60"], ["2.5", "60"], ["20", "0"], ["20", "44641"], ["vingt", "60"], ["", "60"]])
      expect(lireQuotaAssistant({ ASSISTANT_QUOTA_GENERATIONS: n, ASSISTANT_QUOTA_FENETRE_MINUTES: f }), `${n}/${f}`).toBeNull();
    expect(lireQuotaAssistant({ ASSISTANT_QUOTA_GENERATIONS: " 20 ", ASSISTANT_QUOTA_FENETRE_MINUTES: "44640" })).toEqual({ max: 20, fenetreMinutes: 44640 });
    expect(lireQuotaAssistant({ ASSISTANT_QUOTA_GENERATIONS: "2147483647", ASSISTANT_QUOTA_FENETRE_MINUTES: "60" })).toEqual({ max: 2147483647, fenetreMinutes: 60 });
    expect(lireQuotaAssistant({ ASSISTANT_QUOTA_GENERATIONS: "2147483648", ASSISTANT_QUOTA_FENETRE_MINUTES: "60" })).toBeNull();
    expect(corpsQuotaAssistant({ limite: 20, fenetreMinutes: 60, reessayerDansS: 7 })).toMatchObject({ error: "quota_exceeded", retryAfterSeconds: 7 });
  });

  it("sans règle de quota, l'assistant reste fermé : aucun aperçu, aucune génération, aperçu existant intact", async () => {
    vi.stubEnv("FADI_ADMIN_ENABLED", "true");
    const c = banc(true, true, null);
    expect((await c.api.get("/etat")).body).toEqual({ configure: false, administration: false });
    expect((await c.revoir()).body).toEqual({ error: "assistant_quota_non_configure" });
    const ouvert = banc();
    const a = (await ouvert.revoir()).body.apercu as string;
    // L'administrateur lit que le quota manque, même quand le service et les réglages sont prêts.
    expect((await ouvert.api.get("/reglages").set("x-temoin", "admin")).body.quotaConfigure).toBe(true);
    ouvert.quota.regle = null;
    expect((await ouvert.api.get("/reglages").set("x-temoin", "admin")).body).toMatchObject({ quotaConfigure: false, services: [{ id: "service-temoin" }] });
    expect((await ouvert.api.get("/etat").set("x-temoin", "admin")).body).toEqual({ configure: false, administration: true });
    const r = await ouvert.consentir(a);
    expect([r.status, r.body]).toEqual([422, { error: "assistant_quota_non_configure" }]);
    expect(ouvert.generer).not.toHaveBeenCalled();
    ouvert.quota.regle = { max: 1, fenetreMinutes: 60 };
    expect((await ouvert.consentir(a)).status).toBe(200);
  });

  it("au-delà de la limite : 429 avec Retry-After, rien n'est envoyé et l'aperçu n'est pas consommé", async () => {
    const c = banc(true, true, { max: 2, fenetreMinutes: 60 });
    for (let i = 0; i < 2; i++) expect((await c.consentir((await c.revoir()).body.apercu)).status).toBe(200);
    expect(c.quota.reservations.map((x) => [x.compte, x.projet, x.planche, x.service])).toEqual([
      ["c1", demande.projet, demande.planche, "service-temoin"], ["c1", demande.projet, demande.planche, "service-temoin"]]);
    // La réservation se fait dans la phase sous verrou, par la même transaction ; le port est appelé après, hors transaction (suivi de #877).
    expect(c.quota.sousVerrou).toEqual([true, true]);
    expect(c.etat.appelsSousVerrou).toBe(0);
    const a = (await c.revoir()).body.apercu as string;
    const r = await c.consentir(a);
    expect(r.status).toBe(429);
    expect(r.headers["retry-after"]).toBe("42");
    expect(r.body).toMatchObject({ error: "quota_exceeded", limite: 2, fenetreMinutes: 60, retryAfterSeconds: 42 });
    expect(c.generer).toHaveBeenCalledTimes(2);
    expect(c.apercus.size).toBe(1);
    // Une place se libère : le même aperçu sert encore.
    c.quota.reservations.length = 0;
    expect((await c.consentir(a)).status).toBe(200);
  });

  it("refus à la réservation (demande concurrente) : 429 sans appel du service ; une demande refusée avant l'appel ne compte pas", async () => {
    const c = banc(true, true, { max: 1, fenetreMinutes: 10 });
    const a = (await c.revoir()).body.apercu as string;
    // Le contrôle à blanc passe, puis une autre demande du compte prend la dernière place avant la réservation.
    c.quota.avantReservation = () => { c.quota.avantReservation = null; c.quota.reservations.push({ ...c.quota.controles[0]!, planche: "autre-planche" }); };
    const r = await c.consentir(a);
    expect([r.status, r.headers["retry-after"]]).toEqual([429, "42"]);
    expect(c.generer).not.toHaveBeenCalled();
    const d = banc(true, true, { max: 1, fenetreMinutes: 10 });
    const b = (await d.revoir()).body.apercu as string;
    expect((await d.consentir(b, { texte: "Texte modifié" })).status).toBe(409);
    expect(d.quota.reservations).toEqual([]);
  });
});
