import { formeGraphiqueFiche, libelleAbsence, lireValeur, maximumColonnes, type MotifAbsence, type ValeurIndicateur, type Sexe, type TableauGraphiable } from "@parcours/geodata-model";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api, ErreurGeoData, lireAxonometrieDiagramme, type CoucheRecue, type IndicateurRecu, type LigneTable, type ZoneRecue, type VersionRecue } from "../../client";
import { DiagrammeAuBesoin } from "../DiagrammeAuBesoin";
import { IconeTabler } from "../IconeTabler";
import { entreeSpatiale, refusSpatial, type EntreeSpatiale } from "./diagramme-gde";
import "./diagramme-source.css";
import { PyramideSvg } from "../GraphiqueFiche";
import { GraphiqueSvg } from "../TableauDeBord";
import { formaterValeurSource, GraphiqueSource } from "./GraphiqueSource";
import { presentationNative as m } from "./messages";
import { etatObservations, type EtatModeNatif, type ObservationModeNatif } from "./modes-natifs";
import type { ReferenceCoucheRetenue } from "./presentation-retenues";

export interface LectureCoucheNative {
  readonly couche: CoucheRecue;
  readonly lignes: readonly LigneTable[];
  readonly total: number;
}

type EditionGraphique = Pick<VersionRecue, "id" | "libelle" | "synthetique" | "qualification">;

interface ProvenanceGraphique {
  readonly unite: string;
  readonly denominateur: string | null;
  readonly periode: string | null;
  readonly version: Pick<VersionRecue, "source" | "attribution">;
  readonly editions?: readonly EditionGraphique[];
}

interface DiagrammeCommun {
  readonly couche: CoucheRecue;
  readonly cle: string;
  readonly titre: string;
  readonly versionLibelle: string;
  readonly provenance: ProvenanceGraphique;
  readonly observations: readonly ObservationModeNatif[];
}

type DiagrammeNatif = DiagrammeCommun & (
  | {
    readonly type: "barres-horizontales";
    readonly indicateurId: string;
    readonly lignes: readonly { libelle: string; valeurs: readonly (number | null)[]; motif: MotifAbsence | null }[];
    readonly total: number;
  }
  | {
    readonly type: "pyramide";
    readonly tranches: readonly (Parameters<typeof PyramideSvg>[0]["tranches"][number] & {
      motifMasculin?: MotifAbsence | null; motifFeminin?: MotifAbsence | null;
    })[];
    readonly maximum: number;
  }
);

const TAILLE_PAGE = 25; // Même fenêtre de lecture que la table des attributs.

export function coucheDansTerritoire(couche: CoucheRecue, code: string | null, rang: number | null, pays: string | null): boolean {
  if (!code) return true;
  const niveau = couche.niveauAdministratif;
  return !!niveau && niveau.pays === pays && niveau.rang === rang;
}

const coucheChiffree = (couche: CoucheRecue) => couche.typeGeometrie !== "raster" && couche.indicateurs?.length > 0;

export function useLecturesModesSource(
  couches: readonly CoucheRecue[], code: string | null, rang: number | null, pays: string | null,
  onIndisponible?: (reference: ReferenceCoucheRetenue) => void,
) {
  const [reessai, setReessai] = useState(0);
  const compatibles = useMemo(() => couches.filter((c) => coucheChiffree(c) && coucheDansTerritoire(c, code, rang, pays)),
    [couches, code, rang, pays]);
  const requete = useMemo(() => ({ compatibles, code, reessai }), [compatibles, code, reessai]);
  const [lecture, setLecture] = useState<{
    requete: typeof requete;
    lectures: readonly LectureCoucheNative[];
    erreur: boolean;
  } | null>(null);

  useEffect(() => {
    let courante = true;
    const filtre = requete.code ? { propriete: "code", operateur: "egal" as const, valeur: requete.code } : {};
    void Promise.all(requete.compatibles.map(async (couche) => {
      try {
        const { lignes, total } = await api.table(couche.id, { page: 1, taille: TAILLE_PAGE, tri: "code", ordre: "asc", ...filtre });
        return { couche, lignes: requete.code ? lignes.filter((ligne) => ligne.code === requete.code) : lignes, total };
      } catch (erreur) {
        // Le filtre par code n'est pas un paramètre zone. Un 404 vise donc la couche du couple lu.
        if (erreur instanceof ErreurGeoData && erreur.statut === 404) {
          onIndisponible?.({ coucheId: couche.id, versionId: couche.version.id });
        }
        return null;
      }
    })).then((reponses) => {
      if (!courante) return;
      setLecture({
        requete,
        lectures: reponses.filter((reponse): reponse is NonNullable<typeof reponse> => reponse !== null),
        erreur: reponses.some((reponse) => reponse === null),
      });
    });
    return () => { courante = false; };
  }, [requete, onIndisponible]);

  const resultat = lecture?.requete === requete ? lecture : null;
  return {
    lectures: resultat?.lectures ?? [],
    erreur: resultat?.erreur ?? false,
    chargement: resultat === null && compatibles.length > 0,
    territoireNonConfirme: !!code && compatibles.length === 0 && couches.some(coucheChiffree),
    relire: () => setReessai((n) => n + 1),
  };
}

export function observationNative(couche: CoucheRecue, indicateur: IndicateurRecu, ligne: LigneTable | undefined): ObservationModeNatif {
  const valeur = ligne?.valeurs[indicateur.id]?.valeur ?? null;
  return {
    reference: { coucheId: couche.id, versionId: couche.version.id },
    indicateur,
    tauxDeclare: !!indicateur.denominateur?.trim(),
    valeur: valeur !== null && Number.isFinite(valeur) ? valeur : null,
  };
}

function provenance(couche: CoucheRecue, indicateur: IndicateurRecu): ProvenanceGraphique {
  return {
    unite: indicateur.unite,
    denominateur: indicateur.denominateur,
    periode: indicateur.periode ?? couche.version.periode,
    version: couche.version,
    editions: [couche.version],
  };
}

function diagrammesPyramide({ couche, lignes }: LectureCoucheNative, ligne: LigneTable): DiagrammeNatif[] {
  if (lignes.length !== 1) return [];
  const groupes = new Map<string, IndicateurRecu[]>();
  for (const i of couche.indicateurs) {
    if (!i.theme || !i.famille || !i.modalite || !i.milieu || (i.sexe !== "masculin" && i.sexe !== "feminin")) continue;
    const cle = JSON.stringify([i.theme, i.famille, i.milieu, i.periode]);
    const groupe = groupes.get(cle) ?? [];
    groupe.push(i);
    groupes.set(cle, groupe);
  }

  const diagrammes: DiagrammeNatif[] = [];
  for (const [cle, indicateurs] of groupes) {
    const premier = indicateurs[0]!;
    const milieu = premier.milieu!;
    const modalites = new Map<string, Map<Sexe, ValeurIndicateur>>();
    for (const i of indicateurs) {
      const cellules = modalites.get(i.modalite!) ?? new Map<Sexe, ValeurIndicateur>();
      const cellule = ligne.valeurs[i.id];
      cellules.set(i.sexe!, lireValeur(cellule?.valeur, cellule?.motifAbsence));
      modalites.set(i.modalite!, cellules);
    }
    if ([...modalites.values()].reduce((n, cellules) => n + cellules.size, 0) !== indicateurs.length) continue;

    const colonnes = [...new Set(indicateurs.map((i) => i.sexe!))].map((sexe) => ({ milieu, sexe }));
    const tableau: TableauGraphiable = {
      colonnes,
      lignes: [...modalites].map(([modalite, cellules]) => ({
        modalite,
        cellules: colonnes.map(({ sexe }) => cellules.get(sexe) ?? null),
      })),
    };
    const forme = formeGraphiqueFiche(tableau, milieu);
    if (forme?.type !== "pyramide") continue;
    diagrammes.push({
      couche,
      cle: JSON.stringify([couche.id, couche.version.id, "pyramide", cle]),
      titre: premier.famille!,
      versionLibelle: couche.version.libelle,
      provenance: provenance(couche, premier),
      observations: indicateurs.map((i) => observationNative(couche, i, ligne)),
      type: "pyramide",
      tranches: tableau.lignes.map((l) => ({
        libelle: l.modalite!,
        motifMasculin: modalites.get(l.modalite!)?.get("masculin")?.motifAbsence,
        motifFeminin: modalites.get(l.modalite!)?.get("feminin")?.motifAbsence,
        masculin: l.cellules[forme.masculin]?.valeur ?? null,
        feminin: l.cellules[forme.feminin]?.valeur ?? null,
      })),
      maximum: maximumColonnes(tableau, [forme.masculin, forme.feminin]),
    });
  }
  return diagrammes;
}

export function preparerDiagrammesSource(lectures: readonly LectureCoucheNative[]): {
  readonly diagrammes: readonly DiagrammeNatif[];
  readonly etat: EtatModeNatif;
} {
  const candidats: DiagrammeNatif[] = [];
  for (const lecture of lectures) {
    const { couche, lignes, total } = lecture;
    if (lignes.length === 1) candidats.push(...diagrammesPyramide(lecture, lignes[0]!));
    const occurrences = new Map<string, number>();
    for (const ligne of lignes) {
      const nom = ligne.nom || ligne.code;
      occurrences.set(nom, (occurrences.get(nom) ?? 0) + 1);
    }
    const libelleLigne = (ligne: LigneTable) => ligne.nom && (occurrences.get(ligne.nom) ?? 0) > 1
      ? `${ligne.nom} (${ligne.code})` : ligne.nom || ligne.code;
    for (const i of couche.indicateurs) {
      const observations = lignes.map((ligne) => observationNative(couche, i, ligne));
      candidats.push({
        couche,
        cle: JSON.stringify([couche.id, couche.version.id, i.id]),
        titre: i.titre,
        versionLibelle: couche.version.libelle,
        provenance: provenance(couche, i),
        observations,
        type: "barres-horizontales",
        indicateurId: i.id,
        lignes: lignes.map((ligne, index) => ({
          libelle: libelleLigne(ligne), valeurs: [observations[index]!.valeur],
          motif: ligne.valeurs[i.id]?.motifAbsence ?? null,
        })),
        total,
      });
    }
  }

  const diagrammes = candidats.filter((candidat) => etatObservations(candidat.observations).disponible);
  const premierChiffre = candidats.find((candidat) => candidat.observations.some(({ valeur }) => valeur !== null));
  return {
    diagrammes,
    etat: diagrammes.length ? { disponible: true } : etatObservations(premierChiffre?.observations ?? []),
  };
}

export function ProvenanceGraphiqueSource({ unite, denominateur, periode, version, editions = [] }: ProvenanceGraphique) {
  return <>
    {editions.some((edition) => edition.synthetique) && <p className="gd-alerte" data-gd-source-synthetique>{m.synthetique}</p>}
    {editions.map(({ id, libelle, qualification }) => qualification?.etat === "provisoire" &&
      <p className="gd-alerte" key={id} data-gd-source-provisoire={id}>
        <span>{m.provisoire}</span>{" "}
        <span translate="no">{[libelle, qualification.decision && `(${qualification.decision})`, qualification.motif].filter(Boolean).join(" ")}</span>
      </p>)}
    <dl className="gd-discret">
      <dt>{m.unite}</dt><dd translate="no">{unite}</dd>
      {denominateur && <><dt>{m.denominateur}</dt><dd translate="no">{denominateur}</dd></>}
      <dt>{m.periode}</dt><dd translate={periode?.trim() ? "no" : undefined}>{periode?.trim() || m.nonEvaluee}</dd>
      <dt>{m.source}</dt><dd translate="no">{version.source.titre}</dd>
      <dt>{m.attribution}</dt><dd translate={version.attribution?.trim() ? "no" : undefined}>{version.attribution?.trim() || m.nonEvaluee}</dd>
    </dl>
  </>;
}

function AccesSpatial({ diagramme, zone }: { diagramme: DiagrammeNatif; zone: ZoneRecue | null }) {
  const section = useRef<HTMLElement>(null);
  const { couche, observations } = diagramme;
  // Un candidat disponible possède au moins une observation chiffrée.
  const { reference } = observations[0]!;
  const indicateurId = diagramme.type === "pyramide" ? null : diagramme.indicateurId;
  const refus = refusSpatial(zone, couche, reference);
  const [lecture, fixer] = useState<{ couche: CoucheRecue; entree: EntreeSpatiale }>();
  useEffect(() => {
    if (refus) return;
    let active = true;
    void entreeSpatiale(couche, indicateurId).then(entree => {
      if (active) fixer({ couche, entree });
    });
    return () => { active = false; };
  }, [couche, indicateurId, refus]);

  const entree = lecture?.couche === couche ? lecture.entree : undefined;
  const composition = !refus && entree && "composition" in entree ? entree.composition : null;
  const motif = refus ?? (entree && "motif" in entree ? entree.motif : m.chargement);
  // Le dialogue est un portail. Sa suppression peut précéder le retour
  // de focus natif. Ne rien cibler si la retenue a changé entre-temps.
  const retour = useCallback(() => {
    if (document.activeElement === document.body) section.current?.querySelector<HTMLButtonElement>("[data-gd-diagramme]")?.focus();
  }, []);
  return <section ref={section} data-gd-source-spatial onFocusCapture={e => {
    e.target.closest("dialog.gd-diagramme")?.addEventListener("close", retour, { once: true });
  }}>
    <p>{zone?.nature === "zone" && zone.geometrie
      ? <><IconeTabler nom="map-2" /><span>{m.zoneEtude}</span> <strong translate="no">{zone.nom}</strong></>
      : <><IconeTabler nom="alert-circle" /><span>{m.sansZone}</span></>}</p>
    {zone && composition
      ? <DiagrammeAuBesoin zone={zone} composition={composition} chargerAxonometrie={lireAxonometrieDiagramme} />
      : <button type="button" disabled><IconeTabler nom="stack-2" /> {m.multicouche}</button>}
    <p className="gd-discret" role="status">{composition
      ? diagramme.type === "pyramide" ? m.stylePublie : m.aideSpatiale
      : motif}</p>
  </section>;
}

function ValeursSource({ diagramme }: { diagramme: DiagrammeNatif }) {
  const cellule = (v: number | null, motif?: MotifAbsence | null) => {
    if (v !== null) return <span translate="no">{formaterValeurSource(v)}</span>;
    return motif && motif !== "non-evaluee"
      ? <span title={libelleAbsence(motif)}>{m.nonEvaluee}</span>
      : m.nonEvaluee;
  };
  return <table data-gd-source-valeurs>
    <caption><span>{m.territoireSource}</span> (<span translate="no">{diagramme.provenance.unite}</span>)</caption>
    <thead><tr>{(diagramme.type === "pyramide" ? [m.tranche, m.masculin, m.feminin] : [m.objet, m.valeur])
      .map(nom => <th key={nom} scope="col">{nom}</th>)}</tr></thead>
    <tbody>{diagramme.type === "pyramide"
      ? diagramme.tranches.map(t => <tr key={t.libelle}><th scope="row" translate="no">{t.libelle}</th>
          <td>{cellule(t.masculin, t.motifMasculin)}</td><td>{cellule(t.feminin, t.motifFeminin)}</td></tr>)
      : diagramme.lignes.map((l, i) => <tr key={i}><th scope="row" translate="no">{l.libelle}</th>
          <td>{cellule(l.valeurs[0] ?? null, l.motif)}</td></tr>)}</tbody>
  </table>;
}

export function ModeDiagramme({ diagrammes, selection, onSelection, zoneEtude = null }: {
  readonly zoneEtude?: ZoneRecue | null;
  readonly diagrammes: readonly DiagrammeNatif[];
  readonly selection?: string | null;
  readonly onSelection?: (cle: string) => void;
}) {
  const diagramme = diagrammes.find((d) => d.cle === selection) ?? diagrammes[0];
  if (!diagramme) return null;

  return <section data-gd-source-diagramme>
    {diagrammes.length > 1 && <label className="gd-champ">{m.choisirDiagramme}
      <select value={diagramme.cle} onChange={(e) => onSelection?.(e.target.value)}>
        {diagrammes.map((d) => <option key={d.cle} value={d.cle} translate="no">{`${d.titre} (${d.versionLibelle})`}</option>)}
      </select>
    </label>}
    <h3 translate="no">{diagramme.titre}</h3>
    <ProvenanceGraphiqueSource {...diagramme.provenance} />
    {diagramme.type !== "pyramide" && diagramme.total > diagramme.lignes.length && <p className="gd-discret">
      {m.objetsAffiches.replace("{0}", String(diagramme.lignes.length)).replace("{1}", String(diagramme.total))}
    </p>}
    <AccesSpatial key={JSON.stringify([diagramme.cle, zoneEtude?.id, zoneEtude?.revision])}
      diagramme={diagramme} zone={zoneEtude} />
    <GraphiqueSource>{(largeurSvg) => (diagramme.type === "pyramide"
      ? <PyramideSvg titre={diagramme.titre} tranches={diagramme.tranches} max={diagramme.maximum}
          formaterValeur={formaterValeurSource} largeurSvg={largeurSvg} libelleAbsent={m.nonEvaluee} libellesDonnees />
      : <GraphiqueSvg type={diagramme.type} titre={diagramme.titre} colonnes={[diagramme.provenance.unite]}
          lignes={diagramme.lignes} decimales={null} formaterValeur={formaterValeurSource} largeurSvg={largeurSvg} libelleAbsent={m.nonEvaluee} libellesDonnees />)}
    </GraphiqueSource>
    <ValeursSource diagramme={diagramme} />
  </section>;
}
