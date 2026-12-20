/** Q07 — relecture des liens de l'IFC Atelier nativement exporté, sans créer de rattachement. */
import { lireStep, type StepEntite, type StepValeur } from "../studio/import-ifc/step.js";
import { chaineStep, guidIfc, SCHEMA_IFC, type OptionsExportIfc } from "./ifc.js";

export interface ObjetLienIfc {
  /** La clé exacte déjà donnée à gid() par l'exporteur, sans le préfixe de projet. */
  cle: string;
  classe: `IFC${string}`;
}

export type DemandeLienIfc =
  | { type: "IFCRELVOIDSELEMENT"; cleRelation: string; hote: ObjetLienIfc; ouverture: ObjetLienIfc }
  | { type: "IFCRELASSIGNSTOPRODUCT"; cleRelation: string; noyau: ObjetLienIfc; membres: readonly ObjetLienIfc[] };

type MotifLienIfc =
  | "revision-differente" | "ifc-non-lisible" | "objet-inconnu"
  | "relation-absente" | "mauvais-hote-ou-membres" | "reference-ambigue";

export type RelectureLienIfc =
  | { etat: "non-evalue"; motif: MotifLienIfc }
  | { etat: "lie"; relationGlobalId: string; objetGlobalIds: string[] };

const refus = (motif: MotifLienIfc): RelectureLienIfc => ({ etat: "non-evalue", motif });
const numero = (x: StepValeur | undefined) => x?.t === "ref" ? x.n : undefined;
const chaine = (x: StepValeur | undefined) => x?.t === "str" ? x.v : undefined;

/**
 * L'appelant fournit le projet et la révision attendus, jamais la « dernière révision ».
 * Vérifie le FILE_NAME produit par Atelier ET l'IFCPROJECT avant de lire les GlobalId.
 * La sortie ne contient aucun numéro STEP, ni lien partiel en cas de refus.
 */
export function relireLiensIfcAtelier(
  contenu: string,
  attendu: Pick<OptionsExportIfc, "projet" | "revision">,
  demandes: readonly DemandeLienIfc[],
): RelectureLienIfc[] {
  const tous = (motif: MotifLienIfc) => demandes.map(() => refus(motif));
  const entete = contenu.slice(0, contenu.indexOf("\nDATA;") < 0 ? 0 : contenu.indexOf("\nDATA;"));
  const noms = entete.split("\n").filter((l) => l.startsWith("FILE_NAME("));
  if (noms.length !== 1) return tous("ifc-non-lisible");
  if (!noms[0]!.startsWith(`FILE_NAME(${chaineStep(`${attendu.projet.code}_revision_${attendu.revision}.ifc`)},`)) {
    return tous("revision-differente");
  }
  let fichier: ReturnType<typeof lireStep>;
  try { fichier = lireStep(contenu); }
  catch { return tous("ifc-non-lisible"); }
  if (fichier.schemas.length !== 1 || fichier.schemas[0] !== SCHEMA_IFC) return tous("ifc-non-lisible");

  const gid = (cle: string) => guidIfc(`${attendu.projet.id}|${cle}`);
  const parGuid = new Map<string, StepEntite[]>();
  const parCible = new Map<string, number>();
  const projets: StepEntite[] = [];
  for (const e of fichier.entites.values()) {
    const globalId = chaine(e.attrs[0]);
    if (globalId !== undefined) {
      const liste = parGuid.get(globalId);
      if (liste) liste.push(e);
      else parGuid.set(globalId, [e]);
    }
    if (e.type === "IFCPROJECT") projets.push(e);
    const cible = e.type === "IFCRELVOIDSELEMENT" ? numero(e.attrs[5])
      : e.type === "IFCRELASSIGNSTOPRODUCT" && chaine(e.attrs[2]) === "Context" ? numero(e.attrs[6]) : undefined;
    if (cible !== undefined) {
      const cle = `${e.type}|${cible}`;
      parCible.set(cle, (parCible.get(cle) ?? 0) + 1);
    }
  }
  if (projets.length !== 1) return tous(projets.length ? "reference-ambigue" : "ifc-non-lisible");
  if (chaine(projets[0]!.attrs[0]) !== gid("projet")) return tous("revision-differente");
  if (parGuid.get(gid("projet"))?.length !== 1) return tous("reference-ambigue");

  return demandes.map((demande) => {
    const attendus = demande.type === "IFCRELVOIDSELEMENT"
      ? [demande.hote, demande.ouverture] : [demande.noyau, ...demande.membres];
    const objetGlobalIds = attendus.map((o) => gid(o.cle));
    const relationGlobalId = gid(demande.cleRelation);
    const objets = objetGlobalIds.map((g) => parGuid.get(g) ?? []);
    const relations = parGuid.get(relationGlobalId) ?? [];
    if (objets.some((x) => x.length > 1) || relations.length > 1
      || new Set(objetGlobalIds).size !== objetGlobalIds.length || objetGlobalIds.includes(relationGlobalId)) {
      return refus("reference-ambigue");
    }
    if (objets.some((x, i) => x[0]?.type !== attendus[i]!.classe)) return refus("objet-inconnu");
    const relation = relations[0];
    if (!relation || relation.type !== demande.type) return refus("relation-absente");

    const ids = objets.map((x) => x[0]!.n);
    if (demande.type === "IFCRELVOIDSELEMENT") {
      if (numero(relation.attrs[4]) !== ids[0] || numero(relation.attrs[5]) !== ids[1]
        || demande.ouverture.classe !== "IFCOPENINGELEMENT") return refus("mauvais-hote-ou-membres");
      if (parCible.get(`${demande.type}|${ids[1]}`) !== 1) return refus("reference-ambigue");
    } else {
      const membres = relation.attrs[4];
      const lies = membres?.t === "list" ? membres.v.map(numero) : [];
      if (new Set(lies).size !== lies.length || parCible.get(`${demande.type}|${ids[0]}`)! > 1) {
        return refus("reference-ambigue");
      }
      if (demande.noyau.classe !== "IFCELEMENTASSEMBLY" || chaine(relation.attrs[2]) !== "Context"
        || numero(relation.attrs[6]) !== ids[0] || ids.length < 2 || lies.length !== ids.length - 1
        || !ids.slice(1).every((n) => lies.includes(n))) return refus("mauvais-hote-ou-membres");
    }
    return { etat: "lie", relationGlobalId, objetGlobalIds };
  });
}
