/**
 * Processus de l'émission C5 (Compute Engine, lot B8.2b, CE-08 publication) : régénère le lot du jalon hors de la boucle
 * d'événements de l'API, avec le même code pur que le navigateur (`preparerEmissionC5`). Entrée : le jalon lu en base, son
 * contenu et le jeu demandé ; sortie : le refus motivé, ou les octets du lot, son nom, l'empreinte de son manifeste et
 * celle de l'archive. Aucun accès à la base ni au réseau.
 */
import { lireContenuJalon, preparerEmissionC5, type Jalon, type JeuJalonC5 } from "@parcours/sandbox-planche-model";
import { repondreAPart } from "./lecteur-a-part.js";
import type { EntreeEmissionC5, SortieEmissionC5 } from "./planche-c5-emission-calcul.js";

await repondreAPart((octets): SortieEmissionC5 => {
  const e = JSON.parse(octets.toString("utf8")) as EntreeEmissionC5;
  const j = e.jalon as Jalon;
  const r = preparerEmissionC5(j, lireContenuJalon(j, e.contenu), e.jeu as JeuJalonC5);
  if (!r.ok) return { ok: false, motif: r.motif };
  return { ok: true, octets: r.lot.octets, archive: r.lot.archive, empreinteManifeste: r.lot.empreinteManifeste, sha256: r.sha256 };
});
