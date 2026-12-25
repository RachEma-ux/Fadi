import { expect, it } from "vitest";
import { LIBELLES_RAISONS_ECHEC, raisonEchecPlan } from "./raison-echec-plan.js";

it.each([
  ["Budget d'octets dépassé : 12 octets livrés pour 10 autorisés ; rien n'est lancé.", "budget"],
  ["Durée de vie du cache du service (60 s) supérieure à celle du plan (30 s) : plan hybride non exécuté.", "cache"],
  ["Le service distant n'applique aucune durée de vie de cache (REGLAGE) : plan hybride non exécuté.", "cache"],
  ["Le service distant ne lit pas « fiche-essai » sans copie : plan distant non exécuté.", "copie"],
  ["Service de lecture distante injoignable (fetch failed) : plan distant non exécuté.", "source"],
  ["Fiche de terrain introuvable ou invalide : rien n'est acquis.", "fiche"],
  ["Portée privée : aucune requête externe n'est faite pour une demande privée (garde de confidentialité).", "confidentialite"],
  ["Aucun adaptateur « terrain » dans ce travailleur.", "service"],
  ["Archive indisponible ou altérée.", "donnees"],
  ["Conditions qui ne tiennent plus : droits.", "conditions"],
  ["fetch failed", "source"],
  ["Téléchargement refusé par la source (HTTP 404).", "source"],
  ["Source distante injoignable (délai de 8000 ms dépassé).", "source"],
  ["Source distante en erreur (HTTP 503).", "indisponible"],
  ["Fournisseur indisponible, reprise différée.", "indisponible"],
  ["Reprise prématurée (Retry-After).", "indisponible"],
  ["Quota de requêtes ou d'octets épuisé.", "quota"],
  ["Durée d'acquisition dépassée.", "duree"],
  ["stockage_objet_non_configure : fichier rangé dans le stockage objet, mais FADI_S3_* n'est pas renseigné.", "stockage"],
  ["Racine du stockage terrain absente (GEODATA_TERRAIN_DIR).", "stockage"],
  ["Réponse refusée par le connecteur.", "reponse"],
  ["Collection OGC/STAC invalide.", "reponse"],
  ["Page JSON illisible.", "reponse"],
  ["En-tête distant illisible : Source distante injoignable (fetch failed). Rien n'est importé.", "source"],
  ["Fichier tronqué ou empreinte différente.", "donnees"],
  ["canceling statement due to statement timeout", "base"],
  ["Connection terminated due to connection timeout", "base"],
  ["connect ETIMEDOUT 10.0.0.4:5432", "base"],
  ["Chaîne d'import en échec (code 1) : fetch failed", "import"],
])("« %s » donne %s", (message, raison) => expect(raisonEchecPlan(message)).toBe(raison));

it("un message inconnu ou absent est dit interrompu, et aucun libellé ne porte d'adresse", () => {
  for (const m of [null, undefined, " ", "connect ECONNREFUSED 10.0.0.4:443", "délai dépassé", "Stockage « cache-borne » différent de celui de la modalité : rien n'est consigné comme terminé.", "open /srv/interne/fichier : EACCES", "https://interne.exemple:8443/?cle=abc"]) expect(raisonEchecPlan(m)).toBe("interrompu");
  expect(Object.values(LIBELLES_RAISONS_ECHEC).join(" ")).not.toMatch(/https?:|\/srv|GEODATA_/);
});
