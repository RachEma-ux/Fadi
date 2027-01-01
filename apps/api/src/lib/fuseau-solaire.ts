import { estFuseauLieu } from "@parcours/core-geometry";

/** Autorité F17 : version ICU/tzdata du processus serveur, jamais celle du navigateur. */
const FORMAT = "fuseau-solaire/1" as const;
const MIN_TZ = "2026c";
const JOUR = 86_400_000;
const MIN = 60_000;
/** Pas de sonde d'une heure : deux transitions espacées de plus d'une heure sont toutes deux relevées (table mise en cache). */
const SONDE = 60 * MIN;
/** Une table tient en quelques centaines d'octets : toutes les années d'une trentaine de fuseaux restent lues. */
const MAX_CACHE = 4_096;
const CASABLANCA = "Africa/Casablanca";
export type TableSolaire = {
  readonly format: typeof FORMAT; readonly etat: "qualifie"; readonly zone: string; readonly tzdata: string;
  readonly deUtc: number; readonly aUtc: number; readonly initial: number;
  readonly transitions: readonly { readonly utc: number; readonly minutes: number }[];
};
export type AutoriteFuseau = TableSolaire | {
  readonly format: typeof FORMAT; readonly etat: "non-evalue";
  readonly motif: "version-absente" | "version-perimee" | "source-incoherente" | "zone-inconnue" | "zone-ambigue" | "periode-invalide";
};
type SourceFuseaux = { readonly version: string | undefined; readonly offset: (zone: string) => ((utc: number) => number) | null };

const abstention = (motif: Extract<AutoriteFuseau, {etat:"non-evalue"}>["motif"]): AutoriteFuseau =>
  ({ format: FORMAT, etat: "non-evalue", motif });

function offsetIntl(zone: string): ((utc: number) => number) | null {
  try {
    const f = new Intl.DateTimeFormat("en-GB", { timeZone: zone, timeZoneName: "longOffset" });
    return (utc) => {
      const z = f.formatToParts(utc).find((p) => p.type === "timeZoneName")?.value;
      if (z === "GMT") return 0;
      const m = /^GMT([+\u2212-])(\d{2}):(\d{2})$/.exec(z ?? "");
      if (!m) return NaN;
      return (m[1] === "+" ? 1 : -1) * (60 * Number(m[2]) + Number(m[3]));
    };
  } catch { return null; }
}
const sourceLocale: SourceFuseaux = { version: process.versions.tz, offset: offsetIntl };
const estOffset = (n: number) => Number.isInteger(n) && n >= -840 && n <= 840;
const qualifie = (s: SourceFuseaux) => {
  const version = s.version;
  if (!version || !/^\d{4}[a-z]+$/.test(version)) return "version-absente";
  if (version < MIN_TZ) return "version-perimee";
  const casa = s.offset(CASABLANCA);
  if (!casa || casa(Date.UTC(2026,8,19,11)) !== 60 || casa(Date.UTC(2026,8,21,12)) !== 0 || casa(Date.UTC(2026,11,21,12)) !== 0) return "source-incoherente";
  return null;
};
const refusLocal = qualifie(sourceLocale);
const cache = new Map<string, TableSolaire>();

/** Table UTC bornée. Marge d'un jour autour des deux années pour résoudre les bords des heures civiles. */
export function tableFuseauSolaire(zone: string, annee: number, source: SourceFuseaux = sourceLocale): AutoriteFuseau {
  if (!Number.isInteger(annee) || annee < 1970 || annee > 2100) return abstention("periode-invalide");
  if (!/^[A-Za-z0-9_+/-]{1,80}$/.test(zone)) return abstention("zone-inconnue");
  // Une abréviation (CST, IST) désigne plusieurs heures ; un décalage signé ignore les changements d'heure.
  if (!estFuseauLieu(zone)) return abstention("zone-ambigue");
  const refus = source === sourceLocale ? refusLocal : qualifie(source);
  if (refus) return abstention(refus);
  const cle = zone + ":" + annee;
  const connu = source === sourceLocale ? cache.get(cle) : undefined;
  if (connu) return connu;
  const offset = source.offset(zone);
  if (!offset) return abstention("zone-inconnue");
  const deUtc = Date.UTC(annee, 0, 1) - JOUR, aUtc = Date.UTC(annee + 2, 0, 1) + JOUR;
  const initial = offset(deUtc);
  if (!estOffset(initial)) return abstention("source-incoherente");
  let courant = initial, precedent = deUtc;
  const transitions: {utc:number;minutes:number}[] = [];
  for (let borne = deUtc + SONDE; borne <= aUtc; borne += SONDE) {
    const observe = offset(borne);
    if (!estOffset(observe)) return abstention("source-incoherente");
    if (observe !== courant) {
      let bas = precedent / MIN, haut = borne / MIN;
      while (haut - bas > 1) {
        const milieu = Math.floor((bas + haut) / 2), lu = offset(milieu * MIN);
        if (!estOffset(lu)) return abstention("source-incoherente");
        if (lu === courant) bas = milieu;
        else haut = milieu;
      }
      const utc = haut * MIN;
      if (utc < aUtc) transitions.push({utc, minutes: observe});
      courant = observe;
    }
    precedent = borne;
  }
  const resultat: TableSolaire = { format: FORMAT, etat: "qualifie", zone, tzdata: source.version!, deUtc, aUtc, initial, transitions };
  if (source === sourceLocale) {
    if (cache.size >= MAX_CACHE) cache.delete(cache.keys().next().value!);
    cache.set(cle, resultat);
  }
  return resultat;
}
