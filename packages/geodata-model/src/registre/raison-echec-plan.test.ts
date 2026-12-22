import { expect, it } from "vitest";
import { LIBELLES_RAISONS_ECHEC, raisonEchecPlan } from "./raison-echec-plan.js";

it.each([
  ["Budget d'octets dépassé : 12 octets livrés pour 10 autorisés ; rien n'est lancé.", "budget"],
  ["Durée de vie du cache du service (60 s) supérieure à celle du plan (30 s) : plan hybride non exécuté.", "cache"],
  ["Le service distant n'applique aucune durée de vie de cache (REGLAGE) : plan hybride non exécuté.", "cache"],
  ["Fiche de terrain introuvable ou invalide : rien n'est acquis.", "fiche"],
  ["Portée privée : aucune requête externe n'est faite pour une demande privée (garde de confidentialité).", "confidentialite"],
  ["Aucun adaptateur « terrain » dans ce travailleur.", "service"],
  ["Archive indisponible ou altérée.", "donnees"],
  ["Conditions qui ne tiennent plus : droits.", "conditions"],
  ["fetch failed", "source"],
  ["Chaîne d'import en échec (code 1) : fetch failed", "import"],
])("« %s » donne %s", (message, raison) => expect(raisonEchecPlan(message)).toBe(raison));

it("un message inconnu ou absent est dit interrompu, et aucun libellé ne porte d'adresse", () => {
  for (const m of [null, undefined, " ", "open /srv/interne/fichier : EACCES", "https://interne.exemple:8443/?cle=abc"]) expect(raisonEchecPlan(m)).toBe("interrompu");
  expect(Object.values(LIBELLES_RAISONS_ECHEC).join(" ")).not.toMatch(/https?:|\/srv|GEODATA_/);
});
