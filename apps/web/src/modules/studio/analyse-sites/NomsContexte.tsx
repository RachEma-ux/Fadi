import { useEffect, useState } from "react";
import type { RevisionEtude } from "@parcours/domain-model";
import { apiRequest } from "../../../lib/api";
import { lireSite } from "../../../lib/sites/client";
import type { ZoneGeoData } from "./contexte-terrain";
import { MESSAGES_PERSISTANCE as P } from "./messages";

export const versionDe = (revision: string | number) => P.version.replace("{0}", String(revision));

/** Le nom, puis la version. L'étude ne garde que l'identifiant : le nom est lu à la source, et dit absent s'il ne se lit pas. */
function Nom({ reference, lire, absent }: { reference: RevisionEtude; lire: (id: string, signal: AbortSignal) => Promise<string>; absent: string }) {
  const [nom, definirNom] = useState<string>();
  useEffect(() => {
    const controle = new AbortController();
    definirNom(undefined);
    lire(reference.id, controle.signal).catch(() => "").then(lu => { if (!controle.signal.aborted) definirNom(lu.trim()); });
    return () => controle.abort();
  }, [reference.id, lire]);
  return <>
    {nom ? <><span translate="no">{nom}</span>, </> : nom === "" && <><span>{absent}</span>, </>}
    <span>{versionDe(reference.revision)}</span>
  </>;
}

const lireNomZone = (id: string, signal: AbortSignal) =>
  apiRequest<{ zones: ZoneGeoData[] }>("/geodata/api/zones", { cache: "no-store", signal }).then(({ zones }) => zones.find(z => z.id === id)?.nom ?? "");
const lireNomSite = (id: string) => lireSite(id).then(site => site.fiche.nom);

export const NomZone = ({ zone }: { zone: RevisionEtude }) => <Nom reference={zone} lire={lireNomZone} absent={P.zoneSansNom} />;
export const NomSite = ({ site }: { site: RevisionEtude }) => <Nom reference={site} lire={lireNomSite} absent={P.siteSansNom} />;

/** Titres d'une liste de choix : les homonymes prennent un numéro d'ordre, jamais un identifiant technique. */
export function distinguer(titres: readonly string[]): string[] {
  return titres.map((titre, i) => titres.filter(t => t === titre).length > 1
    ? `${titre} (${titres.slice(0, i + 1).filter(t => t === titre).length})` : titre);
}
