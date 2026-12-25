/**
 * Extensions installées sur la plateforme (protocole des extensions 1.0, lot 3), côté serveur : lignes
 * `addon_packages` ↔ paquets, et fiches pour l'administration. Les règles d'import viennent du paquet du Sandbox
 * (`jugerImportPaquet`) : les mêmes que dans le navigateur. Le serveur range et rend un paquet ; il ne l'exécute jamais.
 * Pur : aucune base (lectures dans `lib/addon-paquets-lecture.ts`, écritures dans `routes/admin/addons.ts`).
 */
import { jugerImportPaquet, lirePaquetsInstalles, paquetEcarte, paquetInstalle, type ChoixPaquets, type EtatPaquet, type FichePaquetCompte, type OriginePaquet, type PaquetEcarte, type PaquetExtension, type PermissionExtension, type TexteBilingue } from "@parcours/sandbox-planche-model";
import type { addonPackages } from "../db/schema.js";

export type LignePaquet = typeof addonPackages.$inferSelect;

/**
 * Paquets rendus aux comptes, dans l'ordre des identifiants : chaque ligne repasse les règles d'import (une ligne
 * devenue invalide — règles durcies, raccourci pris depuis par la Planche — est écartée, jamais servie telle quelle).
 */
export const paquetsDeLignes = (lignes: readonly Pick<LignePaquet, "addonId" | "package">[]): readonly PaquetExtension[] => relireLignes(lignes).paquets;

/** Les paquets servis, et ceux qui sont écartés avec leur motif, nommés par l'identifiant de leur ligne. */
export function relireLignes(lignes: readonly Pick<LignePaquet, "addonId" | "package">[]): { readonly paquets: readonly PaquetExtension[]; readonly ecartes: readonly PaquetEcarte[] } {
  const triees = [...lignes].sort((a, b) => (a.addonId < b.addonId ? -1 : a.addonId > b.addonId ? 1 : 0));
  const paquets = lirePaquetsInstalles(triees.map((l) => l.package)).filter((p) => triees.some((l) => l.addonId === p.fiche.id));
  const servis = new Set(paquets.map((p) => p.fiche.id));
  const ecartes = triees.filter((l) => !servis.has(l.addonId)).map((l) => {
    const j = jugerImportPaquet(l.package, paquets);
    return j.ok ? paquetEcarte(l.package, "forme_invalide", `le paquet porte l'identifiant « ${j.paquet.fiche.id} », pas « ${l.addonId} »`, l.addonId) : paquetEcarte(l.package, j.erreur, j.detail, l.addonId);
  });
  return { paquets, ecartes };
}

/** Fiche d'une extension installée, pour l'administration : la fiche du paquet sans son code ni ses pages. */
export interface FicheAdminPaquet {
  readonly id: string;
  readonly nom: TexteBilingue;
  readonly description: TexteBilingue;
  readonly version: string;
  readonly auteur: string;
  readonly protocole: string;
  readonly permissions: readonly PermissionExtension[];
  readonly commandes: number;
  readonly outils: number;
  readonly panneaux: number;
  /** `false` : la ligne ne passe plus les règles d'import, elle n'est plus rendue aux comptes. */
  readonly servie: boolean;
  readonly importedAt: string;
  readonly importedBy: string | null;
  readonly etat: EtatPaquet;
  /** « Installée d'origine » : suivi par tout compte qui n'a rien choisi. */
  readonly activeParDefaut: boolean;
  readonly origine: OriginePaquet;
}

/** Paquets rendus à un compte : ceux qu'il a installés (son choix, sinon le réglage d'origine). */
export const paquetsDuCompte = (lignes: readonly LignePaquet[], choix: ChoixPaquets): readonly PaquetExtension[] => relireCompte(lignes, choix).paquets;

/** Les mêmes, avec les paquets installés par ce compte qui ne peuvent pas lui être rendus, et leur motif. */
export function relireCompte(lignes: readonly LignePaquet[], choix: ChoixPaquets): ReturnType<typeof relireLignes> {
  const installees = new Set(lignes.filter((l) => paquetInstalle(l.addonId, choix, l.defaultActive)).map((l) => l.addonId));
  // Le jugement des raccourcis se fait entre les paquets que le compte reçoit vraiment.
  return relireLignes(lignes.filter((l) => installees.has(l.addonId)));
}

/** Fiches, sans code, des extensions ajoutées que la plateforme propose à un compte (celles qui passent les règles). */
export function fichesComptePaquets(lignes: readonly LignePaquet[], choix: ChoixPaquets): readonly FichePaquetCompte[] {
  const servis = new Map(paquetsDeLignes(lignes).map((p) => [p.fiche.id, p.fiche] as const));
  return fichesAdminPaquets(lignes).filter((f) => f.servie).map((f) => {
    const fiche = servis.get(f.id);
    // Commandes et outils nommés, sans code : la recherche d'outil de la Planche les propose même extension désactivée.
    const entrees = fiche ? [...fiche.commandes.map((c) => ({ genre: "commande" as const, id: c.id, libelle: c.libelle })), ...fiche.outils.map((o) => ({ genre: "outil" as const, id: o.id, libelle: o.libelle }))] : [];
    return { id: f.id, nom: f.nom, description: f.description, version: f.version, etat: f.etat, commandes: f.commandes, outils: f.outils, panneaux: f.panneaux, installee: paquetInstalle(f.id, choix, f.activeParDefaut), entrees };
  });
}

export function fichesAdminPaquets(lignes: readonly LignePaquet[]): readonly FicheAdminPaquet[] {
  const servis = new Map(paquetsDeLignes(lignes).map((p) => [p.fiche.id, p] as const));
  return [...lignes]
    .sort((a, b) => (a.addonId < b.addonId ? -1 : 1))
    .map((l) => {
      const p = servis.get(l.addonId);
      const f = (p?.fiche ?? (l.package as { fiche?: Partial<PaquetExtension["fiche"]> }).fiche ?? {}) as Partial<PaquetExtension["fiche"]>;
      const vide: TexteBilingue = { fr: l.addonId, en: l.addonId };
      return {
        id: l.addonId,
        nom: f.nom ?? vide,
        description: f.description ?? { fr: "", en: "" },
        version: l.version,
        auteur: f.auteur ?? "",
        protocole: f.protocole ?? "",
        permissions: f.permissions ?? [],
        commandes: f.commandes?.length ?? 0,
        outils: f.outils?.length ?? 0,
        panneaux: f.panneaux?.length ?? 0,
        servie: p !== undefined,
        importedAt: l.importedAt.toISOString(),
        importedBy: l.importedBy,
        etat: l.state,
        activeParDefaut: l.defaultActive,
        origine: l.origin,
      };
    });
}
