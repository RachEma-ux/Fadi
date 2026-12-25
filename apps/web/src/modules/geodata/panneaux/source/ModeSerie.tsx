import type { CoucheRecue, IndicateurRecu, VersionRecue } from "../../client";
import { GraphiqueSvg } from "../TableauDeBord";
import { formaterValeurSource, GraphiqueSource } from "./GraphiqueSource";
import { observationNative, ProvenanceGraphiqueSource, type LectureCoucheNative } from "./ModeDiagramme";
import { etatObservations, modesNatifsSource, periodeChronologique, type EtatModeNatif, type ObservationModeNatif } from "./modes-natifs";
import { presentationNative as m } from "./messages";
import { cleCoucheRetenue, couchesRetenuesPourPresentation, type ReferenceCoucheRetenue } from "./presentation-retenues";


interface LigneSerie {
  readonly version: VersionRecue;
  readonly periode: string;
  readonly observation: ObservationModeNatif;
}

interface SerieNative {
  readonly cle: string;
  readonly titre: string;
  readonly unite: string;
  readonly denominateur: string | null;
  readonly periode: string;
  readonly lignes: readonly LigneSerie[];
  readonly axeIrregulier: boolean;
  readonly version: Pick<VersionRecue, "source" | "attribution">;
}

function identiteVariable(i: IndicateurRecu): string | null {
  // L'identifiant de l'indicateur sert à lire sa valeur dans sa propre version.
  const titre = i.titre.trim();
  // Une variable sans thème ni famille est admise (D-GD-17) : null fait partie de son identité.
  return titre
    ? JSON.stringify([i.theme?.trim() || null, i.famille?.trim() || null, i.modalite, i.milieu, i.sexe, i.nature, i.methode, titre, i.description.trim()])
    : null;
}

function identitePortee(couche: CoucheRecue): string {
  const niveau = couche.niveauAdministratif;
  return JSON.stringify([couche.version.source.id, couche.typeGeometrie, niveau?.pays, niveau?.rang, niveau?.code ?? couche.niveau]);
}

function positionPeriode(periode: string): number {
  if (periode.length === 4) return Number(periode);
  if (periode.length === 7) return Number(periode.slice(0, 4)) * 12 + Number(periode.slice(5));
  return Date.parse(`${periode}T00:00:00.000Z`);
}

function axeIrregulier(lignes: readonly LigneSerie[]): boolean {
  const positions = lignes.map(({ periode }) => positionPeriode(periode));
  const ecart = positions[1]! - positions[0]!;
  return positions.slice(2).some((position, k) => position - positions[k + 1]! !== ecart);
}

export function preparerSeriesSource(
  retenues: readonly ReferenceCoucheRetenue[],
  couchesRelues: readonly CoucheRecue[],
  reponses: readonly LectureCoucheNative[],
  territoire: string | null,
): { readonly series: readonly SerieNative[]; readonly etat: EtatModeNatif } {
  const motif = (cause: Extract<EtatModeNatif, { disponible: false }>["motif"]) =>
    ({ series: [], etat: { disponible: false, motif: cause } } as const);

  const couches = couchesRetenuesPourPresentation(retenues, couchesRelues, "tableau");
  if (couches.length === 0) return motif("aucune-retenue-consultable");
  if (couches.length !== retenues.length) return motif("versions-non-consultables");
  const parCouple = new Map(reponses.map((r) => [cleCoucheRetenue(r.couche.id, r.couche.version.id), r]));
  const lectures = couches.flatMap((couche) => {
    const reponse = parCouple.get(cleCoucheRetenue(couche.id, couche.version.id));
    return reponse ? [{ ...reponse, couche }] : [];
  });
  if (!lectures.some(({ lignes }) => lignes.some((ligne) => Object.values(ligne.valeurs).some((v) =>
    v.valeur !== null && Number.isFinite(v.valeur))))) return motif("aucune-variable-chiffree");

  const periodes = couches.map(({ version }) => version.periode?.trim() ?? "");
  if (periodes.some((periode) => !periode)) return motif("dates-sans-periode-declaree");
  if (periodes.some((periode) => !periodeChronologique(periode)) || new Set(periodes.map((p) => p.length)).size !== 1) {
    return motif("periodes-non-comparables");
  }
  if (new Set(periodes).size < 2) return motif("une-seule-date");
  if (!territoire) return motif("territoire-non-selectionne");

  // Chaque version retenue a exactement une ligne. Une couche sans valeur reste dans le jeu lu.
  if (lectures.length !== couches.length || new Set(couches.map((c) => c.version.id)).size !== couches.length
    || new Set(couches.map(identitePortee)).size !== 1) {
    return motif("versions-non-comparables");
  }
  if (lectures.some(({ lignes }) => lignes.length > 1 || lignes.some((l) => l.code !== territoire))) {
    return motif("versions-non-comparables");
  }

  const series: SerieNative[] = [];
  let refus: EtatModeNatif = { disponible: false, motif: "versions-non-comparables" };
  for (const i of lectures[0]!.couche.indicateurs) {
    const cle = identiteVariable(i);
    if (!cle) continue;
    const lignes: LigneSerie[] = [];
    for (const lecture of lectures) {
      const correspondants = lecture.couche.indicateurs.filter((j) => identiteVariable(j) === cle);
      if (correspondants.length !== 1) break;
      lignes.push({
        version: lecture.couche.version,
        periode: lecture.couche.version.periode!.trim(),
        observation: observationNative(lecture.couche, correspondants[0]!, lecture.lignes[0]),
      });
    }
    if (lignes.length !== lectures.length) continue;
    const observations = lignes.map((l) => l.observation);
    const valeurs = etatObservations(observations, { refuserNegatives: false });
    if (!valeurs.disponible) { refus = valeurs; continue; }
    const etat = modesNatifsSource({ retenues, couchesRelues: couches, diagramme: [], serie: observations, profil: null }).serie;
    if (!etat.disponible) { refus = etat; continue; }
    lignes.sort((a, b) => a.periode.localeCompare(b.periode));
    const premier = lignes[0]!;
    const dernier = lignes[lignes.length - 1]!;
    series.push({
      cle,
      titre: i.titre,
      unite: i.unite,
      denominateur: i.denominateur,
      periode: `${premier.periode} - ${dernier.periode}`,
      lignes,
      axeIrregulier: axeIrregulier(lignes),
      version: {
        source: premier.version.source,
        attribution: [...new Set(lignes.map((l) => l.version.attribution).filter(Boolean))].join(" / "),
      },
    });
  }

  return { series, etat: series.length ? { disponible: true } : refus };
}

export function ModeSerie({ series, selection, onSelection }: {
  readonly series: readonly SerieNative[];
  readonly selection?: string | null;
  readonly onSelection?: (cle: string) => void;
}) {
  const serie = series.find((s) => s.cle === selection) ?? series[0];
  if (!serie) return null;
  return <section data-gd-source-serie>
    {series.length > 1 && <label className="gd-champ">{m.choisirSerie}
      <select value={serie.cle} onChange={(e) => onSelection?.(e.target.value)}>
        {series.map((s) => <option key={s.cle} value={s.cle} translate="no">{s.titre}</option>)}
      </select>
    </label>}
    <h3 translate="no">{serie.titre}</h3>
    <ProvenanceGraphiqueSource unite={serie.unite} denominateur={serie.denominateur} periode={serie.periode} version={serie.version}
      editions={serie.lignes.map(({ version }) => version)} />
    <GraphiqueSource>{(largeurSvg) => <GraphiqueSvg type="courbe" titre={serie.titre} colonnes={[serie.unite]}
      lignes={serie.lignes.map((l) => ({ libelle: l.periode, valeurs: [l.observation.valeur] }))}
      decimales={null} formaterValeur={formaterValeurSource} largeurSvg={largeurSvg} libelleAbsent={m.nonEvaluee} libellesDonnees />}
    </GraphiqueSource>
    {serie.axeIrregulier && <p className="gd-discret" data-gd-source-axe-irregulier>{m.axeIrregulier}</p>}
    <div className="gd-defilement">
      <table>
        <caption>{m.valeursParPeriode}</caption>
        <thead><tr><th scope="col">{m.periode}</th><th scope="col" translate="no">{serie.unite}</th></tr></thead>
        <tbody>{serie.lignes.map((l) => <tr key={l.version.id} data-gd-source-serie-version={l.version.id}>
          <th scope="row" translate="no">{l.periode}<br /><small>{l.version.libelle}</small></th>
          <td>{l.observation.valeur === null ? m.nonEvaluee : <span translate="no">{formaterValeurSource(l.observation.valeur)}</span>}</td>
        </tr>)}</tbody>
      </table>
    </div>
  </section>;
}
