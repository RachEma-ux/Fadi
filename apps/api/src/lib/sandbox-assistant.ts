/** Assistant intégré : contrat d'un port serveur borné, sans fournisseur, réseau ou clé dans la distribution. */
import { createHash, createHmac, randomBytes } from "node:crypto";
import { z } from "zod";
import { IDENTIFIANT_PLANCHE, lireDemandeProposition } from "@parcours/sandbox-planche-model";
import { studioControlerTransfert, type StudioPolitiqueTransfert } from "@parcours/atelier-model/studio-agents";

export const ASSISTANT_AUTORISATION_MS = 5 * 60_000; // Durée de vie de l'aperçu, jamais la rétention du fournisseur.
export const assistantPortee = z.object({
  planche: z.string().regex(IDENTIFIANT_PLANCHE),
  version: z.number().int().positive().safe(),
  incarnation: z.string().uuid(),
}).strict();
export const assistantDemande = assistantPortee.extend({
  projet: z.string().min(1).max(120),
  texte: z.string().min(1).max(700).refine(s => /\S/u.test(s) && !s.includes("\x00")),
  classification: z.enum(["publique", "interne"]), // Pas de source confidentielle ou de pièce jointe dans ce flux.
}).strict();
export const assistantAutoriser = assistantDemande.extend({
  apercu: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
  accord: z.literal(true),
}).strict();
const serviceId = z.string().regex(/^[a-z][a-z0-9_-]{0,63}$/);
const libelle = z.string().trim().min(1).max(180).refine(s => !/[\x00-\x1f\x7f]/.test(s));
const retention = z.number().int().min(1).max(5256000);
const centimes = z.number().int().min(0).max(2147483647);
const devise = z.string().regex(/^[A-Z]{3}$/);
export const assistantReglagesSchema = z.object({ service: serviceId, plafondCentimes: centimes, devise, retentionMinutes: retention }).strict();

export type DemandeAssistant = z.infer<typeof assistantDemande>;
export type PorteeAssistant = z.infer<typeof assistantPortee>;
export type ReglagesAssistant = z.infer<typeof assistantReglagesSchema> & { revision: string };
export type ProjetAssistant = { id: string; nom: string; interdit: boolean; revision: string | null; exportable: boolean };

const autorite = z.object({
  id: serviceId, revision: libelle, destinataire: libelle, contrat: libelle, version: libelle, droits: libelle, quotas: libelle,
  retentionMinutes: retention, coutCentimes: centimes, devise,
  accesAtteste: z.literal(true),
}).strict();
export type AutoriteAssistant = z.infer<typeof autorite>;
/** Toute sortie est relue. Aucun port générique par URL ; les arguments ne transportent que le texte et les bornes. */
export interface PortAssistant {
  readonly autorite: AutoriteAssistant;
  /** En-tête d’autorité préexistant issu du port interne, jamais fourni par le service ni par le navigateur.
   *  Le port doit produire cette valeur par une lecture locale uniquement ; il ne crée ni identité ni jeton. */
  readonly autorisationProposition?: (compte: string, planche: string, signal: AbortSignal) => Promise<string | undefined>;
  readonly generer: (demande: Readonly<{ texte: string; plafondCentimes: number; devise: string; retentionMinutes: number }>, signal: AbortSignal) => Promise<unknown>;
}
export function assistantPorts(ports: readonly PortAssistant[] = []): ReadonlyMap<string, Readonly<PortAssistant>> {
  const result = new Map<string, Readonly<PortAssistant>>();
  for (const port of ports) {
    const meta = autorite.safeParse(port.autorite);
    if (!meta.success || result.has(meta.data.id) || typeof port.generer !== "function") throw new Error("assistant_port_invalide");
    result.set(meta.data.id, Object.freeze({ autorite: Object.freeze(meta.data), generer: port.generer, ...(port.autorisationProposition ? { autorisationProposition: port.autorisationProposition } : {}) }));
  }
  return result;
}
/** Liste déployée volontairement vide. Un transport déjà approuvé doit être relié au point de composition, jamais par la BD. */
export const ASSISTANT_PORTS = assistantPorts();

export const assistantEmpreinte = (texte: string) => createHash("sha256").update(texte, "utf8").digest("hex");
export const nouvelApercuAssistant = () => randomBytes(32).toString("base64url");

export function assistantDisponible(reglages: ReglagesAssistant | null, ports: ReadonlyMap<string, Readonly<PortAssistant>>, politique: StudioPolitiqueTransfert) {
  const port = reglages && ports.get(reglages.service);
  const a = port && port.autorite;
  return reglages && port && a && a.devise === reglages.devise && a.coutCentimes <= reglages.plafondCentimes
    && reglages.retentionMinutes === a.retentionMinutes && a.contrat === politique.contrat
    && politique.transfertsExternes === "avec-consentement" && politique.fournisseursAutorises.includes(a.id)
    && politique.classificationsAdmises.some(c => c === "publique" || c === "interne")
    ? { port, reglages } : null;
}
export type AssistantDisponible = NonNullable<ReturnType<typeof assistantDisponible>>;

export function examinerAssistant(politique: StudioPolitiqueTransfert, service: AssistantDisponible | null, projet: ProjetAssistant, demande: DemandeAssistant, accord: boolean) {
  if (!projet.exportable || projet.interdit || !service) return false;
  const a = service.port.autorite;
  return studioControlerTransfert(politique, {
    fournisseur: {
      id: a.id, nature: "externe", active: true, cleFournie: a.accesAtteste, cout: { montant: a.coutCentimes / 100, devise: a.devise },
      version: a.version, droits: a.droits, quotas: a.quotas,
    },
    sources: [{ type: "texte-demande", empreinte: assistantEmpreinte(demande.texte), classification: demande.classification, provenanceConnue: true }],
    droitExport: projet.exportable,
    consentement: accord ? { transfertExterne: true, coutAccepte: { montant: service.reglages.plafondCentimes / 100, devise: a.devise } } : null,
  }).autorise;
}

export function lierAssistant(
  demande: DemandeAssistant, service: AssistantDisponible, projet: ProjetAssistant, politique: StudioPolitiqueTransfert, apercu: string,
): string {
  // Clé éphémère connue du demandeur, jamais stockée. Une sauvegarde SQL ne révèle pas les textes courts.
  return createHmac("sha256", apercu).update(JSON.stringify([
    demande.planche, demande.version, demande.incarnation, projet.id, projet.nom, projet.revision,
    demande.classification, assistantEmpreinte(demande.texte),
    service.reglages.revision, service.port.autorite, politique,
  ])).digest("hex");
}

const sortie = z.object({
  texte: z.string().trim().min(1).max(12000),
  hypotheses: z.array(z.string().trim().min(1).max(280)).max(10).default([]),
  coutCentimes: centimes, devise, retentionMinutes: retention,
  proposition: z.unknown().optional(),
}).strict();

export function lireSortieAssistant(brut: unknown, service: AssistantDisponible, version: number) {
  const s = sortie.safeParse(brut);
  const a = service.port.autorite;
  if (!s.success || s.data.devise !== a.devise || s.data.coutCentimes > a.coutCentimes || s.data.retentionMinutes > a.retentionMinutes) return null;
  const lot = lireDemandeProposition(s.data.proposition);
  // Aucune proposition sous forme de script ni coercition de la version : c'est le même lot validé que F23.3.
  return { texte: s.data.texte, hypotheses: s.data.hypotheses, proposition: lot && lot.script === undefined && lot.versionBase === version
    ? lot : null };
}

/** Encadre un port de confiance par un délai d’attente ; le port ne doit jamais continuer une transmission après abort. */
export function attendreAssistant<T>(appel: (signal: AbortSignal) => Promise<T>, delai: number): Promise<T> {
  const signal = AbortSignal.timeout(delai);
  return new Promise<T>((resolve, reject) => {
    const stop = () => reject(new Error("assistant_delai"));
    signal.addEventListener("abort", stop, { once: true });
    Promise.resolve().then(() => appel(signal)).then(resolve, reject).finally(() => signal.removeEventListener("abort", stop)).catch(() => {});
  });
}
