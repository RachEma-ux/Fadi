import { applyStudioCommands, StudioValidationError } from "@parcours/atelier-model";
import { StudioApercuTropLourd, apercuPropositionStudio, emprisesStudioPourAgent } from "@parcours/atelier-model/studio-agents";
import { apercuPropositionAgent, lireModelePlanche, simulerPropositionAgent } from "@parcours/sandbox-planche-model";
import { dessinerApercu, type TraitsApercu } from "./apercu-agent.js";
import type { DemandeCalcul, ImageCalculee, ReponseCalcul } from "./calcul-agent.js";
import { repondreAPart } from "./lecteur-a-part.js";

/** Le bilan reste court, mais dit toujours combien d'éléments il compte. */
const CITES = 100;

function image(traits: TraitsApercu, listes: Pick<ImageCalculee, "crees" | "modifies" | "supprimes" | "nonDessines">): ImageCalculee {
  const { crees, modifies, supprimes, nonDessines } = listes, dessin = dessinerApercu(traits);
  return {
    dessin: dessin && { png: dessin.png.toString("base64"), metresParPixel: dessin.metresParPixel },
    crees: crees.slice(0, CITES), modifies: modifies.slice(0, CITES), supprimes: supprimes.slice(0, CITES), nonDessines: nonDessines.slice(0, CITES),
    nombres: { crees: crees.length, modifies: modifies.length, supprimes: supprimes.length, nonDessines: nonDessines.length },
  };
}

function calculer(d: DemandeCalcul): ReponseCalcul {
  if (d.genre === "emprises-studio") return { etat: "emprises", emprises: emprisesStudioPourAgent(d.document, d.objets) };
  if (d.genre === "apercu-studio") {
    try {
      const a = apercuPropositionStudio(d.document, applyStudioCommands(d.document, d.commandes));
      return { etat: "image", image: image(a.traits, a) };
    } catch (err) {
      if (err instanceof StudioApercuTropLourd) return { etat: "non_evalue", motif: "dessin_trop_lourd" };
      if (err instanceof StudioValidationError) return { etat: "commandes_refusees", code: err.code, path: err.path, message: err.message };
      throw err;
    }
  }
  const m = lireModelePlanche(d.modele);
  if (!m) return { etat: "non_evalue", motif: "modele_non_lisible" };
  const s = simulerPropositionAgent(m, d.version, d.demande);
  if (!s.ok) return { etat: "non_evalue", motif: s.raison };
  const a = apercuPropositionAgent(m, s.modele, s.bilan);
  if (a.etat !== "evalue") return { etat: "non_evalue", motif: a.motif };
  return { etat: "image", empreinte: s.base, image: image(a.traits, { crees: s.bilan.crees, modifies: s.bilan.modifies, supprimes: s.bilan.effaces, nonDessines: a.nonDessines }) };
}

await repondreAPart((octets) => calculer(JSON.parse(octets.toString("utf8")) as DemandeCalcul));
