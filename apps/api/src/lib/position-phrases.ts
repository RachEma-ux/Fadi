/**
 * Valeur proposée d'un paramètre de script ou de graphe, et ligne d'une proposition qui la rappelle. Où va un paramètre ne
 * se suit pas sûrement : une note, une propriété libre, un autre graphe, ou nulle part. La règle tient donc au paramètre
 * seul : un nombre demandé comme nombre se montre, tout le reste est un texte libre et se masque.
 */
import { PROPRIETE_MASQUEE } from "./position-proprietes.js";

type Json = Record<string, unknown>;
const estObjet = (v: unknown): v is Json => typeof v === "object" && v !== null && !Array.isArray(v);
const NUMERIQUES: ReadonlySet<unknown> = new Set(["nombre", "entier", "longueur"]);

/** Relit `copie`, déjà servie champ par champ, d'après l'objet `v` d'origine. */
export function masquerValeursProposees(v: Json, copie: Json): void {
  // Paramètre de script : `type` ; nœud de graphe : `typeParametre`.
  const defaut = v["defaut"];
  if ("defaut" in copie && defaut !== null && defaut !== undefined && !(typeof defaut === "number" && NUMERIQUES.has(v["typeParametre"] ?? v["type"]))) copie["defaut"] = PROPRIETE_MASQUEE;
  // « Libellé = valeur » : la ligne ne dit pas le type du paramètre. Seul un calcul, toujours un nombre, garde la sienne.
  const origine = v["hypotheses"], lues = copie["hypotheses"];
  if (Array.isArray(origine) && Array.isArray(lues)) copie["hypotheses"] = lues.map((lue, i) => {
    const h: unknown = origine[i], egal = estObjet(h) && typeof h["texte"] === "string" ? h["texte"].indexOf(" = ") : -1;
    if (!estObjet(h) || !estObjet(lue) || egal < 0 || (String(h["motif"]).startsWith("calcul « ") && Number.isFinite(Number(String(h["texte"]).split(" = ").at(-1))))) return lue;
    const libelle = String(h["texte"]).slice(0, egal + 3);
    // Un libellé que la relecture a déjà changé part avec sa valeur.
    return { ...lue, texte: String(lue["texte"]).startsWith(libelle) ? libelle + PROPRIETE_MASQUEE : PROPRIETE_MASQUEE };
  });
}
