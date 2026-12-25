/**
 * Dépôt en base des extensions du dépôt de Fadi (28 novembre 2026) : au démarrage de l'API, chaque paquet livré avec
 * elle (`extensions-depot.ts`) est rangé dans `addon_packages`, de sorte que l'administrateur n'a plus rien à importer.
 *
 *  - absente de la base : ajoutée, état « disponible », **non installée d'origine** (chaque compte l'installe d'un clic
 *    dans « Disponibles », comme le prévoyait la proposition du 25 novembre) ;
 *  - présente mais différente (nouvelle version) : remplacée ; l'état, « installée d'origine » et l'origine réglés par
 *    l'administrateur sont gardés ;
 *  - identique : rien n'est écrit ;
 *  - retirée par l'administrateur (`addon_packages_retirees`) : jamais remise d'office ; un import du même paquet la
 *    rétablit ;
 *  - refusée par les règles d'import face aux extensions déjà en base (raccourci pris…) : écartée et nommée au bilan.
 *
 * Chaque ajout ou remplacement est journalisé (`platform.addon.package.deposited`, acteur : la livraison) dans la
 * transaction de l'écriture. `EXTENSIONS_DEPOT_AUTO=non` coupe le dépôt (recettes qui posent leurs propres paquets).
 */
import { eq, sql } from "drizzle-orm";
import { jugerImportPaquet } from "@parcours/sandbox-planche-model";
import { db } from "../db/client.js";
import { addonPackages, addonPackagesRetirees } from "../db/schema.js";
import { paquetsDeLignes } from "./addon-paquets.js";
import { audit } from "./audit.js";
import { canonique, extensionsDuDepot, type PaquetDepot } from "./extensions-depot.js";
import { accord } from "@parcours/atelier-model";

export interface BilanDepot {
  readonly ajoutees: readonly string[];
  readonly remplacees: readonly string[];
  readonly inchangees: readonly string[];
  readonly retirees: readonly string[];
  readonly refusees: readonly { readonly id: string; readonly detail: string }[];
}

/** Range les paquets du dépôt en base ; une seule transaction, verrou de la table comme un import. */
export async function deposerExtensionsDuDepot(depot: readonly PaquetDepot[]): Promise<BilanDepot> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`LOCK TABLE addon_packages IN SHARE ROW EXCLUSIVE MODE`);
    const retirees = new Set((await tx.select({ id: addonPackagesRetirees.addonId }).from(addonPackagesRetirees)).map((r) => r.id));
    let lignes = await tx.select().from(addonPackages);
    const bilan = { ajoutees: [] as string[], remplacees: [] as string[], inchangees: [] as string[], retirees: [] as string[], refusees: [] as { id: string; detail: string }[] };
    for (const d of [...depot].sort((a, b) => (a.paquet.fiche.id < b.paquet.fiche.id ? -1 : 1))) {
      const id = d.paquet.fiche.id;
      if (retirees.has(id)) {
        bilan.retirees.push(id);
        continue;
      }
      const actuelle = lignes.find((l) => l.addonId === id);
      if (actuelle && canonique(actuelle.package) === canonique(d.paquet)) {
        bilan.inchangees.push(id);
        continue;
      }
      const jugement = jugerImportPaquet(d.paquet, paquetsDeLignes(lignes.filter((l) => l.addonId !== id)));
      if (!jugement.ok) {
        bilan.refusees.push({ id, detail: `${jugement.erreur} : ${jugement.detail}` });
        continue;
      }
      const valeurs = { version: d.paquet.fiche.version, package: d.paquet as unknown as Record<string, unknown>, importedBy: null, importedAt: new Date() };
      const [ecrite] = actuelle
        ? await tx.update(addonPackages).set(valeurs).where(eq(addonPackages.addonId, id)).returning()
        : await tx.insert(addonPackages).values({ addonId: id, ...valeurs, state: "disponible", defaultActive: false, origin: "importee" }).returning();
      await audit(tx, {
        actorId: null,
        action: "platform.addon.package.deposited",
        target: { type: "addon", id },
        metadata: { version: d.paquet.fiche.version, versionRemplacee: actuelle?.version ?? null, empreinte: d.empreinte, etat: ecrite!.state, activeParDefaut: ecrite!.defaultActive },
      });
      (actuelle ? bilan.remplacees : bilan.ajoutees).push(id);
      lignes = [...lignes.filter((l) => l.addonId !== id), ecrite!];
    }
    return bilan;
  });
}

export type EtatDepot =
  | { readonly etat: "desactive" | "en-cours"; readonly message: string }
  | { readonly etat: "termine"; readonly message: string; readonly bilan: BilanDepot }
  | { readonly etat: "echec"; readonly message: string };

let etat: EtatDepot = { etat: "en-cours", message: "Dépôt des extensions non lancé." };
export const etatDepotExtensions = (): EtatDepot => etat;

const liste = (ids: readonly string[]) => (ids.length ? ids.join(", ") : "aucune");

/** Lancé au démarrage de l'API : n'empêche jamais de servir ; le bilan est écrit au journal du processus. */
export async function lancerDepotExtensions(env: Record<string, string | undefined> = process.env): Promise<EtatDepot> {
  if (env["EXTENSIONS_DEPOT_AUTO"]?.trim() === "non") {
    etat = { etat: "desactive", message: "EXTENSIONS_DEPOT_AUTO=non : dépôt des extensions du dépôt désactivé." };
    return etat;
  }
  const lecture = extensionsDuDepot();
  try {
    if (!lecture.dossier) throw new Error("dossier des extensions du dépôt introuvable dans cette construction (dist/extensions-depot)");
    const bilan = await deposerExtensionsDuDepot(lecture.paquets);
    const ecartes = [...lecture.refus.map((r) => `${r.fichier} (${r.detail})`), ...bilan.refusees.map((r) => `${r.id} (${r.detail})`)];
    etat = {
      etat: "termine",
      bilan,
      message: `Extensions du dépôt : ${accord(lecture.paquets.length, "lue")} ; ajoutées : ${liste(bilan.ajoutees)} ; remplacées : ${liste(bilan.remplacees)} ; inchangées : ${bilan.inchangees.length} ; retirées par l'administration : ${liste(bilan.retirees)}${ecartes.length ? ` ; ÉCARTÉES : ${ecartes.join(" ; ")}` : ""}.`,
    };
  } catch (e) {
    etat = { etat: "echec", message: `Extensions du dépôt : échec du dépôt en base — ${(e as Error).message}` };
  }
  // eslint-disable-next-line no-console
  console.log(JSON.stringify({ level: etat.etat === "echec" || (etat.etat === "termine" && (lecture.refus.length > 0 || etat.bilan.refusees.length > 0)) ? "error" : "info", message: etat.message }));
  return etat;
}
