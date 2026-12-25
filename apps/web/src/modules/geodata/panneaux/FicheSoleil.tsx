import { NOMS_RUBRIQUES, type EntreeCatalogue, type ResultatAnalyse } from "@parcours/geodata-model";
import { PreuveAnalyse, ReferencesAnalyse, sourcesAnalyse } from "./PreuveAnalyse";

const langue = () => document.documentElement.lang || "fr";
/** Nombre écrit en français : la traduction de l'affichage le convertit. */
const nombre = (v: number, decimales = 0) => v.toLocaleString("fr-FR", { maximumFractionDigits: decimales });
/** Durée ou heure du jour donnée en minutes. */
const heures = (minutes: number) => {
  const h = Math.floor(minutes / 60), m = String(Math.round(minutes % 60)).padStart(2, "0");
  return langue() === "en" ? `${h}:${m}` : `${h}\u00a0h\u00a0${m}`;
};
/** Heure suisse d'un instant, en minutes depuis minuit. */
const heureSuisse = (instant: string) => {
  const p = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Zurich", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(instant));
  const lire = (type: string) => Number(p.find((x) => x.type === type)?.value);
  return lire("hour") * 60 + lire("minute");
};

const MOIS = Array.from({ length: 12 }, (_, i) => new Date(Date.UTC(2001, i, 15)));
const DATES = ["mars", "juin", "decembre"] as const;

function BarresMois({ valeurs }: { valeurs: readonly number[] }) {
  const max = Math.max(...valeurs, 1);
  const nomme = (d: Date, month: "narrow" | "long") => d.toLocaleDateString(langue(), { month, timeZone: "UTC" });
  return <div translate="no"><svg className="gd-soleil-mois" viewBox="0 0 300 104" role="img"
    aria-label={valeurs.map((v, i) => `${nomme(MOIS[i]!, "long")} ${Math.round(v)}`).join(", ")}>
    {valeurs.map((v, i) => {
      const h = 70 * v / max, x = 4 + i * 24.6;
      return <g key={i}>
        <rect x={x} y={84 - h} width="18" height={h} rx="3" />
        <text x={x + 9} y={80 - h}>{Math.round(v)}</text>
        <text x={x + 9} y="98" className="gd-soleil-nom">{nomme(MOIS[i]!, "narrow")}</text>
      </g>;
    })}
  </svg></div>;
}

/** Fiche « ensoleillement » : irradiation de la maille, puis soleil visible en un point de la zone, relief compris. */
export function FicheSoleil({ ligne, analyse }: { ligne: EntreeCatalogue; analyse: ResultatAnalyse }) {
  const lue = (id: string) => analyse.rubriques.find((r) => r.id === id);
  const valeur = (id: string) => { const v = lue(id)?.valeur; return typeof v === "number" ? v : null; };
  const mois = MOIS.map((_, i) => valeur(`irradiation-mois-${i + 1}`)).filter((v) => v !== null);
  const sources = sourcesAnalyse(analyse);
  const manques = [...new Set(analyse.rubriques.flatMap((r) => r.manques))];
  const maille = valeur("maille"), proche = valeur("relief-lu-min"), loin = valeur("relief-lu-max");
  const km = (m: number) => nombre(m / 1000, 1);
  const ligneValeur = (id: string) => {
    const v = valeur(id), r = lue(id);
    return v !== null && <><dt>{NOMS_RUBRIQUES[id]}</dt><dd className="gd-analyse-valeur"><span>{v > 0 && v < 0.05 ? "moins de 0,1" : nombre(v, v < 10 ? 1 : 0)}</span><span translate="no">{"\u00a0"}{langue() === "en" ? r?.unite?.replace(/\/an$/, "/yr") : r?.unite}</span></dd></>;
  };
  const refus = (id: string) => {
    const r = lue(id);
    return r?.etat === "non évalué" && <><dt>{NOMS_RUBRIQUES[id]}</dt><dd><span>Non évalué</span><br /><small>{r.motif}</small></dd></>;
  };
  const intervalle = (a: number, b: number) => `${heures(a)} – ${heures(b)}`;
  return <aside data-gd-analyse={analyse.analyse}>
    <strong>{ligne.domaine}</strong>
    <h3>{ligne.famille}</h3>
    {mois.length === 12 && <>
      <p className="gd-soleil-titre">Irradiation par mois, kWh/m²</p>
      <p className="gd-soleil-maille">
        <span translate="no">{lue("irradiation-annuelle")?.sources[0]?.periode?.replace(/^\D+/, "")}</span>
        {maille !== null && <>{" · "}<span>Valeur moyenne d’une maille d’environ</span> <span translate="no">{Math.round(maille / 10) * 10}{"\u00a0"}km</span></>}
      </p>
      <BarresMois valeurs={mois} />
    </>}
    <dl>
      {refus("irradiation-annuelle")}
      {ligneValeur("irradiation-annuelle")}
      {ligneValeur("irradiation-diffuse")}
      {ligneValeur("irradiation-perdue-relief")}
      {refus("relief")}
      {DATES.map((d) => {
        const duree = valeur(`soleil-${d}`), cache = valeur(`soleil-${d}-cache`), debut = lue(`soleil-${d}-debut`)?.valeur, fin = lue(`soleil-${d}-fin`)?.valeur;
        const de = valeur(`soleil-${d}-debut-solaire`), a = valeur(`soleil-${d}-fin-solaire`);
        return duree !== null && <div className="gd-soleil-jour" key={d}>
          <dt>{NOMS_RUBRIQUES[`soleil-${d}`]}</dt><dd className="gd-analyse-valeur" translate="no">{heures(duree)}</dd>
          {cache !== null && <><dt>Caché entre-temps par le relief</dt><dd translate="no">{heures(cache)}</dd></>}
          {de !== null && a !== null && <><dt>Heure solaire du lieu</dt><dd translate="no">{intervalle(de, a)}</dd></>}
          {typeof debut === "string" && typeof fin === "string" && <><dt>Heure suisse</dt><dd translate="no">{intervalle(heureSuisse(debut), heureSuisse(fin))}</dd></>}
        </div>;
      })}
      {proche !== null && loin !== null && <><dt>Relief lu autour du point</dt><dd>{km(proche) !== km(loin) && <><span>{km(proche)}</span>{" – "}</>}<span>{km(loin)}</span>{"\u00a0km"}</dd></>}
      <dt>Lieu</dt><dd>Calcul en un point à l’intérieur de la zone</dd>
      <PreuveAnalyse analyse={analyse} sources={sources} />
      <dt>Droits</dt><dd>Usages vérifiés</dd>
    </dl>
    {mois.length === 12 && <p>Irradiation : somme des moyennes mensuelles de la source, sans correction locale.</p>}
    {proche !== null && <p>Bâtiments et végétation non pris en compte.</p>}
    {valeur("irradiation-perdue-relief") !== null && <p>La perte ne compte que le rayonnement direct ; le diffus caché par le relief n’est pas évalué.</p>}
    {manques.map((m) => <p key={m}>{m}</p>)}
    <ReferencesAnalyse analyse={analyse} sources={sources} />
  </aside>;
}
