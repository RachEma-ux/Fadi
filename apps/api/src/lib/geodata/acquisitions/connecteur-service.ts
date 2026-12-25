/**
 * Service des connecteurs (G03, G04) branché au travailleur des acquisitions : la seule lecture réseau (adresses épinglées
 * de la fiche relue, sans redirection, coupée au plafond) et la préparation d'une version depuis les originaux archivés.
 *
 * Tout vient de la fiche livrée, jamais du plan ni d'un client : système de coordonnées, ordre des axes et unités y sont
 * déclarés (`version.normalisation`). Rien n'est deviné : une déclaration absente ou incomplète arrête l'exécution.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { droitsComplets, type StyleCouche } from "@parcours/geodata-model";
import type { Transport } from "./connecteurs.js";
import { ExecutionRefusee, type ServiceConnecteurs } from "./execution.js";
import { dossierFichesQualifiees, resoudreFicheQualifiee } from "./fiches.js";
import { preparateurVectoriel, type Parametres } from "./normalisation.js";

type Objet = Record<string, unknown>;
const objet = (x: unknown): x is Objet => !!x && typeof x === "object" && !Array.isArray(x);

/** Une lecture, sans suivre de redirection ; le flux est coupé dès qu'il dépasse le plafond de la ressource. */
export const transportConnecteur: Transport = async (url, plafond, signal) => {
  const r = await fetch(url, { redirect: "manual", signal, headers: { accept: "application/geo+json, application/json, */*;q=0.1" } });
  const retryAfter = r.headers.get("retry-after");
  const entete = { statut: r.status, ...(retryAfter ? { retryAfter } : {}), ...(r.status >= 300 && r.status < 400 ? { redirection: true } : {}) };
  if (r.status !== 200 || !r.body) { await r.body?.cancel(); return { ...entete, contenu: Buffer.alloc(0) }; }
  const morceaux: Uint8Array[] = [];
  let taille = 0;
  for await (const m of r.body as unknown as AsyncIterable<Uint8Array>) {
    morceaux.push(m);
    taille += m.length;
    // Sortir de la boucle annule la lecture ; l'appelant refuse un contenu plus long que la ressource déclarée.
    if (taille > plafond) break;
  }
  return { ...entete, contenu: Buffer.concat(morceaux) };
};

const texte = (o: Objet, cle: string, ou: string): string => {
  const v = o[cle];
  if (typeof v !== "string" || !v.trim()) throw new ExecutionRefusee(`Fiche de connecteur incomplète : ${ou}.${cle} attendu.`);
  return v.trim();
};
const texteOuNul = (o: Objet, cle: string): string | null => (typeof o[cle] === "string" && (o[cle] as string).trim() ? (o[cle] as string).trim() : null);

/** Coordonnées, axes et unités déclarés par la fiche ; `normaliser` en contrôle les valeurs admises. */
export function lireNormalisation(version: Objet, champCode: string): Parametres {
  const n = version["normalisation"];
  if (!objet(n) || !objet(n["unites"])) throw new ExecutionRefusee("Fiche de connecteur sans déclaration « normalisation » (système de coordonnées, axes, unités) : rien n'est converti.");
  return {
    crs: texte(n, "crs", "version.normalisation") as Parametres["crs"], axes: texte(n, "axes", "version.normalisation") as Parametres["axes"],
    identifiant: champCode, unites: n["unites"] as Parametres["unites"],
  };
}

/** Parties d'une fiche que cette préparation n'écrit pas : les ignorer en silence perdrait des données de la source. */
function refuserNonPrisEnCharge(fiche: Objet, version: Objet, couche: Objet) {
  const present = [
    ...(Array.isArray(fiche["indicateurs"]) && fiche["indicateurs"].length ? ["indicateurs"] : []), ...(fiche["superficie"] === true ? ["superficie"] : []),
    ...(fiche["archives"] === undefined ? [] : ["archives"]), ...(fiche["territoire"] === undefined ? [] : ["territoire"]),
    ...["tableau", "annexes", "qualification"].filter((k) => version[k] !== undefined), ...(couche["raster"] === undefined ? [] : ["raster"]),
  ];
  if (present.length) throw new ExecutionRefusee(`Fiche de connecteur : ${present.join(", ")} non pris en charge ; rien n'est préparé.`);
}

export function serviceConnecteurs(o: { readonly transport?: Transport; readonly dossier?: string | null } = {}): ServiceConnecteurs {
  const dossier = o.dossier === undefined ? dossierFichesQualifiees() : o.dossier;
  const resoudre: ServiceConnecteurs["resoudre"] = (c) => resoudreFicheQualifiee(c.type === "fiche-qualifiee" ? c.fiche : "", dossier);
  return {
    transport: o.transport ?? transportConnecteur, resoudre,
    preparer: (ctx, chemins) => {
      const cible = { type: "fiche-qualifiee" as const, fiche: ctx.plan.cible_fiche };
      if (!dossier || !resoudre(cible).trouvee) throw new ExecutionRefusee("Fiche de connecteur introuvable.");
      const octets = readFileSync(join(dossier, `${cible.fiche}.json`));
      if (createHash("sha256").update(octets).digest("hex") !== ctx.fiche.empreinteFiche) throw new ExecutionRefusee("Fiche de connecteur modifiée depuis l'acquisition.");
      const fiche = JSON.parse(octets.toString("utf8")) as Objet;
      const version = fiche["version"] as Objet, couche = fiche["couche"];
      if (!objet(couche)) throw new ExecutionRefusee("Fiche de connecteur incomplète : couche attendue.");
      refuserNonPrisEnCharge(fiche, version, couche);
      const champCode = texte(couche, "champCode", "couche"), exposees = couche["proprietesExposees"], style = couche["styleDefaut"];
      if (!Array.isArray(exposees) || !exposees.every((p) => typeof p === "string") || !objet(style)) throw new ExecutionRefusee("Fiche de connecteur incomplète : couche.proprietesExposees et couche.styleDefaut attendus.");
      return preparateurVectoriel({
        source: { cle: cible.fiche, titre: texte(fiche, "titre", "fiche"), producteur: texte(fiche, "producteur", "fiche"), theme: texte(fiche, "theme", "fiche"),
          couverture: texte(fiche, "couverture", "fiche"), description: texte(fiche, "description", "fiche") },
        couche: { titre: texte(couche, "titre", "couche"), description: texte(couche, "description", "couche"), niveau: texteOuNul(couche, "niveau"), champCode,
          champNom: texteOuNul(couche, "champNom"), proprietesExposees: exposees as string[], styleDefaut: style as unknown as StyleCouche },
        edition: { libelle: texte(version, "libelle", "version"), licence: texte(version, "licence", "version"), attribution: texte(version, "attribution", "version"),
          periode: texteOuNul(version, "periode"), precision: texteOuNul(version, "precision"), synthetique: version["synthetique"] === true },
        versionRef: ctx.fiche.versionRef ?? "", parametres: lireNormalisation(version, champCode),
        // Aucune tuile archivée : la carte sert les siennes depuis la version publiée.
        tuiles: [], verifier: async () => droitsComplets(resoudre(cible).droits),
      })(ctx, chemins);
    },
  };
}
