/**
 * Client des profils de télémètres laser (cas 4, lot C1, étape 3 : D1-F19-028 ; toute marque, maquettes c1-etape-3c et
 * 3d). Seul appelant de `/sandbox/telemetres` : profils d'appareils et services Bluetooth sont des données de la base,
 * lues et complétées ici (profil appris ou saisi, service saisi depuis une notice) ; la Planche n'en code aucun.
 */
import { estProfilTelemetre, type LectureTrame, type ProfilTelemetre } from "@parcours/sandbox-planche-model";

export const ADRESSE_TELEMETRES = "/sandbox/telemetres";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** Profils conformes rangés en base ; `null` si la lecture a échoué (compte, réseau, serveur). */
export async function lireProfilsTelemetre(): Promise<readonly ProfilTelemetre[] | null> {
  try {
    const r = await fetch(`${ADRESSE_TELEMETRES}/profils`, { credentials: "include" });
    if (!r.ok) return null;
    const corps = (await r.json()) as { profils?: unknown };
    return Array.isArray(corps.profils) ? corps.profils.filter(estProfilTelemetre) : null;
  } catch {
    return null;
  }
}

/** Services Bluetooth tenus en base (à ouvrir pour lire un appareil sans profil) ; liste vide si la lecture échoue. */
export async function lireServicesTelemetre(): Promise<readonly string[]> {
  try {
    const r = await fetch(`${ADRESSE_TELEMETRES}/services`, { credentials: "include" });
    if (!r.ok) return [];
    const corps = (await r.json()) as { services?: { service?: unknown }[] };
    return Array.isArray(corps.services) ? corps.services.map((s) => s.service).filter((s): s is string => typeof s === "string" && UUID.test(s)) : [];
  } catch {
    return [];
  }
}

/** Range en base un profil appris sur l'appareil ou saisi depuis sa notice ; la source est écrite par le serveur. */
export async function enregistrerProfilTelemetre(p: {
  readonly nom: string;
  readonly service: string;
  readonly caracteristique: string;
  readonly lecture: LectureTrame;
  readonly origine: "appris" | "saisi";
}): Promise<ProfilTelemetre | null> {
  try {
    const r = await fetch(`${ADRESSE_TELEMETRES}/profils`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ modele: p.nom, prefixeNom: p.nom, service: p.service, caracteristique: p.caracteristique, format: p.lecture.format, decalage: p.lecture.decalage, unite: p.lecture.unite, origine: p.origine }),
    });
    if (!r.ok) return null;
    const corps = (await r.json()) as { profil?: unknown };
    return estProfilTelemetre(corps.profil) ? corps.profil : null;
  } catch {
    return null;
  }
}

/** Oublie un profil appris ou saisi (un profil du fabricant est gardé par le serveur). */
export async function oublierProfilTelemetre(id: string): Promise<boolean> {
  try {
    const r = await fetch(`${ADRESSE_TELEMETRES}/profils/${encodeURIComponent(id)}`, { method: "DELETE", credentials: "include" });
    return r.status === 204;
  } catch {
    return false;
  }
}

/** Ajoute à la liste en base un service saisi depuis la notice d'un appareil. */
export async function ajouterServiceTelemetre(service: string): Promise<boolean> {
  try {
    const r = await fetch(`${ADRESSE_TELEMETRES}/services`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ service }),
    });
    return r.status === 201;
  } catch {
    return false;
  }
}
