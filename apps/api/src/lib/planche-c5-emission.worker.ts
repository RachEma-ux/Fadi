/**
 * Travailleur de l'émission C5 (Compute Engine, lot B8.2b, CE-08 publication) : régénère le lot du jalon hors de la boucle
 * d'événements de l'API, avec le même code pur que le navigateur (`preparerEmissionC5`). Entrée : le jalon lu en base, son
 * contenu et le jeu demandé (workerData) ; sortie : le refus motivé, ou les octets du lot (tampon transféré), son nom,
 * l'empreinte de son manifeste et celle de l'archive. Aucun accès à la base ni au réseau.
 */
import { parentPort, workerData } from "node:worker_threads";
import { lireContenuJalon, preparerEmissionC5, type Jalon, type JeuJalonC5 } from "@parcours/sandbox-planche-model";
import type { EntreeEmissionC5, SortieEmissionC5 } from "./planche-c5-emission-calcul.js";

function calculer(e: EntreeEmissionC5): SortieEmissionC5 {
  const j = e.jalon as Jalon;
  const r = preparerEmissionC5(j, lireContenuJalon(j, e.contenu), e.jeu as JeuJalonC5);
  if (!r.ok) return { ok: false, motif: r.motif };
  return { ok: true, octets: r.lot.octets, archive: r.lot.archive, empreinteManifeste: r.lot.empreinteManifeste, sha256: r.sha256 };
}

const sortie = calculer(workerData as EntreeEmissionC5);
parentPort?.postMessage(sortie, sortie.ok ? [sortie.octets.buffer as ArrayBuffer] : []);
