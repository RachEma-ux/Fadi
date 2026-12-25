import { Router, type Request, type Response } from "express";
import { z } from "zod";
import { type StudioPolitiqueTransfert } from "@parcours/atelier-model/studio-agents";
import { dansPorteeJeton } from "@parcours/sandbox-planche-model";
import { requireAuth } from "../middleware/require-auth.js";
import { adminEnabled, platformRefusal, requirePlatformRole } from "../lib/platform-access.js";
import { projectOr404 } from "../lib/owned-project.js";
import { clientIp } from "../lib/audit.js";
import { politiqueTransfert } from "../lib/studio-illustration-externe.js";
import { gestionnairesMcpPlanche, resoudreJetonAgentPlanche } from "../lib/sandbox-agents.js";
import {
  ASSISTANT_AUTORISATION_MS, ASSISTANT_PORTS, assistantAutoriser, assistantDemande, assistantDisponible, assistantEmpreinte,
  assistantReglagesSchema, attendreAssistant, examinerAssistant, lierAssistant, lireSortieAssistant, nouvelApercuAssistant, type PortAssistant,
} from "../lib/sandbox-assistant.js";
import { corpsQuotaAssistant, quotaAssistant, type DepassementAssistant, type QuotaDeps } from "../lib/sandbox-assistant-quota.js";
import { bancAssistant, fixerPolitiqueProjetAssistant, lirePolitiqueProjetAssistant, type BancAssistant } from "../lib/sandbox-assistant-stockage.js";

export const sandboxAssistantProjetRouter = Router({ mergeParams: true });
sandboxAssistantProjetRouter.use(requireAuth, (_req, res, next) => { res.setHeader("Cache-Control", "private, no-store"); next(); });
sandboxAssistantProjetRouter.get("/", async (req, res) => {
  const p = await projectOr404(req, res, "owner"); if (!p) return;
  res.json({ interdit: (await lirePolitiqueProjetAssistant(p.id)).interdit });
});
sandboxAssistantProjetRouter.put("/", async (req, res) => {
  const p = await projectOr404(req, res, "owner"); if (!p) return;
  const r = z.object({ interdit: z.boolean() }).strict().safeParse(req.body);
  if (!r.success) { res.status(400).json({ error: "invalid_input" }); return; }
  const refus = await fixerPolitiqueProjetAssistant(p.id, req.user!.id, r.data.interdit, clientIp(req));
  if (refus) { res.status(refus.status).json(refus.body); return; }
  res.json(r.data);
});

type Deps = {
  banc: BancAssistant;
  ports: ReadonlyMap<string, Readonly<PortAssistant>>;
  politique: () => StudioPolitiqueTransfert;
  // Traverse le validateur et la file existante. N'expose jamais /accepter et ne calcule aucune commande en direct.
  proposer: (compte: string, planche: string, incarnation: string, port: Readonly<PortAssistant>, lot: unknown) => Promise<boolean>;
  // F23.6-Q : quota par compte des générations (variables d'environnement ; absent : assistant fermé).
  quota: QuotaDeps;
};
const refusQuota = (res: Response, d: DepassementAssistant) => { res.setHeader("Retry-After", String(d.reessayerDansS)); res.status(429).json(corpsQuotaAssistant(d)); };
const empreinteSession = (req: Request) => req.sessionToken ? assistantEmpreinte(req.sessionToken) : null;

async function proposerParLaFile(compte: string, planche: string, incarnation: string, port: Readonly<PortAssistant>, lot: unknown): Promise<boolean> {
  const a = await attendreAssistant(async signal => port.autorisationProposition?.(compte, planche, signal), 3_000);
  if (!a) return false;
  const ctx = await resoudreJetonAgentPlanche(a);
  if (!ctx || ctx.proprietaireId !== compte || !dansPorteeJeton(ctx.portee, planche)) return false;
  const r = await gestionnairesMcpPlanche(ctx, incarnation).appelerOutil("planche_proposer", { plancheId: planche, lot });
  return !r.erreur && (r.contenu as { etat?: string }).etat === "attente";
}

// La composition déployée installe zéro port. Les tests passent un banc et une doublure sans I/O externe.
export function creerSandboxAssistantRouter(d: Deps) {
  const router = Router();
  router.use((_req, res, next) => { res.setHeader("Cache-Control", "private, no-store"); next(); });
  router.get("/reglages", requirePlatformRole("admin"), async (_req, res) => {
    const politique = d.politique();
    res.json({ reglages: await d.banc.lire(), services: [...d.ports.values()].flatMap(p => {
      const { id, destinataire, retentionMinutes, devise, coutCentimes } = p.autorite;
      const recevable = assistantDisponible({ service: id, revision: "", plafondCentimes: coutCentimes, devise, retentionMinutes }, d.ports, politique);
      return recevable ? [{ id, destinataire, retentionMinutes, devise }] : [];
    }),
    // Condition d'ouverture : sans quota réglé sur le serveur, l'assistant reste fermé et l'administrateur le lit ici.
    quotaConfigure: d.quota.regle() !== null });
  });
  router.put("/reglages", requirePlatformRole("admin"), async (req, res) => {
    const r = z.object({ reglages: assistantReglagesSchema.nullable() }).strict().safeParse(req.body);
    if (!r.success) { res.status(400).json({ error: "invalid_input" }); return; }
    if (r.data.reglages) {
      const service = assistantDisponible({ ...r.data.reglages, revision: "" }, d.ports, d.politique());
      if (!service) { res.status(422).json({ error: "assistant_non_configure" }); return; }
    }
    await d.banc.sauver(r.data.reglages, { compte: req.user!.id, ip: clientIp(req) });
    res.status(204).end();
  });

  router.use(requireAuth);
  router.get("/etat", async (req, res) => {
    const p = d.politique();
    res.json({
      configure: assistantDisponible(await d.banc.lire(), d.ports, p) !== null && d.quota.regle() !== null,
      administration: platformRefusal(req.user, "admin", adminEnabled()) === null,
    });
  });
  router.post("/apercu", async (req, res) => {
    const r = assistantDemande.safeParse(req.body), session = empreinteSession(req);
    if (!r.success || !session) { res.status(400).json({ error: "invalid_input" }); return; }
    const p = d.politique(), demande = r.data, compte = req.user!.id;
    const s = await d.banc.preparer(compte, demande.projet, demande);
    if (!s) { res.status(404).json({ error: "not_found" }); return; }
    if (s.projet.interdit) { res.status(422).json({ error: "assistant_projet_interdit" }); return; }
    const service = assistantDisponible(s.reglages, d.ports, p);
    if (!service) { res.status(422).json({ error: "assistant_non_configure" }); return; }
    if (!d.quota.regle()) { res.status(422).json({ error: "assistant_quota_non_configure" }); return; }
    // On vérifie qu'un accord pourrait être recevable. Il n'est ni supposé ni enregistré lors de l'aperçu.
    if (!examinerAssistant(p, service, s.projet, demande, true)) { res.status(422).json({ error: "assistant_transfert_refuse" }); return; }
    const apercu = nouvelApercuAssistant(), expireLe = new Date(Date.now() + ASSISTANT_AUTORISATION_MS);
    await d.banc.inscrire({ compte, projet: s.projet.id, planche: demande.planche, identite: assistantEmpreinte(apercu), session,
      engagement: lierAssistant(demande, service, s.projet, p, apercu), expireLe });
    res.json({ apercu, expireLe: expireLe.toISOString(), texte: demande.texte, classification: demande.classification,
      projet: s.projet.nom, destinataire: service.port.autorite.destinataire, retentionMinutes: service.reglages.retentionMinutes,
      plafondCentimes: service.reglages.plafondCentimes, devise: service.reglages.devise });
  });
  router.post("/refuser", async (req, res) => {
    const r = z.object({ apercu: z.string().regex(/^[A-Za-z0-9_-]{43}$/) }).strict().safeParse(req.body), session = empreinteSession(req);
    if (!r.success || !session) { res.status(400).json({ error: "invalid_input" }); return; }
    await d.banc.retirer(assistantEmpreinte(r.data.apercu), req.user!.id, session);
    res.status(204).end();
  });
  router.post("/generer", async (req, res) => {
    const r = assistantAutoriser.safeParse(req.body), session = empreinteSession(req);
    if (!r.success || !session) { res.status(400).json({ error: "invalid_input" }); return; }
    const { apercu, accord, ...demande } = r.data, compte = req.user!.id;
    // Quota (F23.6-Q) : fermé sans règle ; un compte au-delà de sa limite est refusé avant de consommer l'aperçu.
    const regle = d.quota.regle();
    if (!regle) { res.status(422).json({ error: "assistant_quota_non_configure" }); return; }
    const contexte = { compte, projet: demande.projet, planche: demande.planche, ip: clientIp(req) };
    const avant = await d.quota.controler({ ...contexte, service: null }, regle, false);
    if (avant) { refusQuota(res, avant); return; }
    const engagement = await d.banc.prendre(assistantEmpreinte(apercu), compte, session);
    if (!engagement) { res.status(409).json({ error: "assistant_apercu_perime" }); return; }
    // 1. Décision sous verrou (projet, droits, Planche, réglages, engagement), transaction aussitôt validée. Aucun appel
    //    externe n'est fait pendant que le verrou du projet et une connexion du pool sont tenus (suivi de #877, P1-1).
    const decide = await d.banc.verifier(compte, demande.projet, demande, async (s, tx) => {
      const p = d.politique(), service = assistantDisponible(s.reglages, d.ports, p);
      if (!service || !examinerAssistant(p, service, s.projet, demande, accord) || lierAssistant(demande, service, s.projet, p, apercu) !== engagement)
        return { sorte: "refus" } as const;
      // Réservation du quota (F23.6-Q) sous ce verrou, juste avant l'appel : la génération compte dès qu'elle est
      // décidée. Même transaction : ni seconde connexion, ni réservation gardée si la décision n'est pas validée.
      const depasse = await d.quota.controler({ ...contexte, service: service.port.autorite.id }, regle, true, tx);
      if (depasse) return { sorte: "quota", depasse } as const;
      return { sorte: "decide", service, projet: s.projet } as const;
    });
    if (!decide || decide.sorte === "refus") { res.status(409).json({ error: "assistant_apercu_perime" }); return; }
    if (decide.sorte === "quota") { refusQuota(res, decide.depasse); return; }
    const { service } = decide;
    // 2. Appel du port, hors transaction.
    let sortie: ReturnType<typeof lireSortieAssistant>;
    try {
      const brut = await attendreAssistant(signal => service.port.generer(Object.freeze({
        texte: demande.texte, plafondCentimes: service.reglages.plafondCentimes,
        devise: service.reglages.devise, retentionMinutes: service.reglages.retentionMinutes,
      }), signal), 12_000);
      sortie = lireSortieAssistant(brut, service, demande.version);
    } catch {
      // Aucune URL, clé, sortie ni erreur du port ne fuit dans le journal ou la réponse. Jamais de nouvelle tentative.
      sortie = null;
    }
    if (!sortie) { res.status(424).json({ error: "assistant_service_indisponible" }); return; }
    // 3. Relecture après la génération : même version et incarnation de la Planche, droits encore tenus, projet non
    //    interdit entre-temps, mêmes réglages et même port. Sinon rien n'est rendu ni proposé (résultat périmé).
    const apres = await d.banc.preparer(compte, demande.projet, demande);
    const encore = apres && assistantDisponible(apres.reglages, d.ports, d.politique());
    if (!apres || !encore || apres.projet.interdit || apres.projet.revision !== decide.projet.revision
      || encore.port !== service.port || encore.reglages.revision !== service.reglages.revision) {
      res.status(409).json({ error: "assistant_apercu_perime" }); return;
    }
    const { texte, hypotheses, proposition } = sortie;
    // Rien d'externe ici. La file historique relit elle-même l'incarnation consentie et la version.
    const propositionEnAttente = proposition
      ? await d.proposer(compte, demande.planche, demande.incarnation, service.port, proposition).catch(() => false)
      : false;
    res.json({ texte, hypotheses, propositionEnAttente, nature: "genere_non_contractuel" });
  });
  return router;
}
export const sandboxAssistantRouter = creerSandboxAssistantRouter({
  banc: bancAssistant, ports: ASSISTANT_PORTS, politique: politiqueTransfert, proposer: proposerParLaFile, quota: quotaAssistant,
});
