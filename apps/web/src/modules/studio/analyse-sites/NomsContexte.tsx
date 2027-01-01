import { useEffect, useState } from "react";
import type { RevisionEtude } from "@parcours/domain-model";
import { apiRequest } from "../../../lib/api";
import { lireSite } from "../../../lib/sites/client";
import type { ZoneGeoData } from "./contexte-terrain";
import { MESSAGES_PERSISTANCE as P } from "./messages";

export const versionDe = (revision: string | number) => P.version.replace("{0}", String(revision));

interface NomLu { readonly nom: string; readonly revision: string | null }
const SANS_NOM: NomLu = { nom: "", revision: null };

/**
 * Le nom et la version retenue. L'étude ne garde que l'identifiant : le nom est lu à la source, et dit absent s'il ne se
 * lit pas. La source ne garde que son nom d'aujourd'hui : à côté d'une version passée, il est dit « nom actuel ».
 */
function Nom({ reference, lire, absent }: { reference: RevisionEtude; lire: (id: string, signal: AbortSignal) => Promise<NomLu>; absent: string }) {
  const [lu, definirNom] = useState<NomLu>();
  useEffect(() => {
    const controle = new AbortController();
    definirNom(undefined);
    lire(reference.id, controle.signal).catch(() => SANS_NOM).then(v => { if (!controle.signal.aborted) definirNom({ ...v, nom: v.nom.trim() }); });
    return () => controle.abort();
  }, [reference.id, lire]);
  return <NomEtVersion nom={lu?.nom} absent={absent} version={reference.revision} actuelle={lu?.revision === reference.revision} />;
}

/** `nom` : `undefined` tant qu'il n'est pas lu. `actuelle` : la version retenue est celle dont on a lu le nom. */
export function NomEtVersion({ nom, absent, version, actuelle }: { nom: string | undefined; absent: string; version: string; actuelle: boolean }) {
  if (nom && !actuelle) return <><span>{versionDe(version)}</span>, <span>{P.nomActuel}</span> <span translate="no">{nom}</span></>;
  return <>
    {nom ? <><span translate="no">{nom}</span>, </> : nom === "" && <><span>{absent}</span>, </>}
    <span>{versionDe(version)}</span>
  </>;
}

const lireNomZone = (id: string, signal: AbortSignal) =>
  apiRequest<{ zones: ZoneGeoData[] }>("/geodata/api/zones", { cache: "no-store", signal }).then(({ zones }) => {
    const zone = zones.find(z => z.id === id);
    return zone ? { nom: zone.nom, revision: String(zone.revision) } : SANS_NOM;
  });
const lireNomSite = (id: string) => lireSite(id).then(site => ({ nom: site.fiche.nom, revision: String(site.revision) }));

export const NomZone = ({ zone }: { zone: RevisionEtude }) => <Nom reference={zone} lire={lireNomZone} absent={P.zoneSansNom} />;
export const NomSite = ({ site }: { site: RevisionEtude }) => <Nom reference={site} lire={lireNomSite} absent={P.siteSansNom} />;

/** Titres d'une liste de choix : les homonymes prennent un numéro d'ordre, jamais un identifiant technique. */
export function distinguer(titres: readonly string[]): string[] {
  return titres.map((titre, i) => titres.filter(t => t === titre).length > 1
    ? `${titre} (${titres.slice(0, i + 1).filter(t => t === titre).length})` : titre);
}
