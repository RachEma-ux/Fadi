/**
 * B7-2 · écran « Rôles GeoData » (☰ › Administration GeoData) : opérations pures. Un compte est désigné par son adresse
 * exacte, sans liste ni suggestion. Le serveur garde seul la règle du dernier administrateur ; l'écran l'annonce.
 */
import { ROLES_GEODATA, type RoleGeoData } from "@parcours/geodata-model";
import { accord } from "./jeu-contexte-ops";

export interface AttributionRecue { readonly userId: string; readonly email: string; readonly role: RoleGeoData; readonly attribueLe: string | null; readonly moi: boolean; readonly actif: boolean }

export const ROLES: readonly { readonly role: RoleGeoData; readonly nom: string; readonly permet: string }[] = ROLES_GEODATA.map((role) => ({ role, ...({
  "gestionnaire-donnees": { nom: "Gestionnaire de données", permet: "Prépare les versions et les plans d'acquisition, règle les fournisseurs, organise le catalogue et importe les prix." },
  "responsable-publication": { nom: "Responsable de publication", permet: "Publie et retire les versions et les prix, active les sources et autorise les plans d'acquisition." },
  "administrateur": { nom: "Administrateur GeoData", permet: "Donne et retire les rôles, gère les gabarits de contexte et les sources de prix, organise le catalogue." },
} satisfies Record<RoleGeoData, { nom: string; permet: string }>)[role] }));
export const roleDecrit = (r: RoleGeoData) => ROLES.find((x) => x.role === r)!;

export const comptesDuRole = (a: readonly AttributionRecue[], role: RoleGeoData) => a.filter((x) => x.role === role);
export const resumeComptes = (n: number): string => (n === 0 ? "Aucun compte" : accord(n, "compte", "comptes"));
/** Aucun autre administrateur au compte actif : le serveur refuserait son retrait, aucun geste n'est proposé. */
export const dernierAdministrateur = (a: readonly AttributionRecue[], x: AttributionRecue): boolean =>
  x.role === "administrateur" && !comptesDuRole(a, "administrateur").some((y) => y.actif && y.userId !== x.userId);

export const effetDon = (role: RoleGeoData): readonly string[] => [roleDecrit(role).permet, "Le rôle prend effet tout de suite. Il pourra être retiré."];
export const effetRetrait = (x: AttributionRecue): readonly string[] => [
  "Le compte perd tout de suite ce que ce rôle permet.",
  "Ses cartes, ses autres rôles et ce qu'il a déjà fait sont gardés.",
  ...(x.moi ? [x.role === "administrateur" ? "C'est votre compte : vous n'aurez plus accès à cet écran." : "C'est votre compte."] : []),
];

/** Adresse plausible, sans espace autour ; seul le serveur dit si un compte la porte. */
export function adresseSaisie(t: string): string | null {
  const a = t.trim();
  return a.length <= 254 && /^[^\s@]+@[^\s@]+$/.test(a) ? a : null;
}
