import { useCallback, useEffect, useState } from "react";
import { libelleAbsence, lireValeur } from "@parcours/geodata-model";
import { api, ErreurGeoData, type CoucheRecue, type IndicateurRecu, type ValeurRecue, type VersionRecue } from "../../client";
import { TableAttributs } from "../consultation";
import { cleCoucheRetenue, couchesRetenuesPourPresentation, type CoucheReluePourPresentation, type ReferenceCoucheRetenue } from "./presentation-retenues";

type CouchePourTableau = CoucheReluePourPresentation & Pick<CoucheRecue, "typeGeometrie">;

const formatValeurExacte = new Intl.NumberFormat("fr-FR", { maximumSignificantDigits: 21 });

export function couchesModeTableau<Couche extends CouchePourTableau>(
  retenues: readonly ReferenceCoucheRetenue[],
  couchesRelues: readonly Couche[],
): Couche[] {
  return couchesRetenuesPourPresentation(retenues, couchesRelues, "tableau")
    .filter((couche) => couche.typeGeometrie !== "raster");
}

/** Le tableau affiche le nombre reçu, y compris zéro, ou le motif d'absence qualifié par GeoData. */
export function ValeurModeTableau({ recue }: { recue: ValeurRecue | undefined }) {
  const valeur = lireValeur(recue?.valeur, recue?.motifAbsence);
  if (valeur.valeur === null) return <span>{libelleAbsence(valeur.motifAbsence)}</span>;
  return <span translate="no">{formatValeurExacte.format(valeur.valeur)}</span>;
}

export function IndicateurModeTableau({ indicateur }: { indicateur: Pick<IndicateurRecu, "titre" | "unite" | "periode"> }) {
  return <>
    <span translate="no">{indicateur.titre}{indicateur.unite ? ` (${indicateur.unite})` : ""}</span>
    {!indicateur.unite && <>{" "}<small>Unité non évaluée.</small></>}
    <br />
    <small>{indicateur.periode
      ? <><span>Période de l’indicateur</span>{" "}<span translate="no">{indicateur.periode}</span></>
      : "Période de l’indicateur non évaluée."}</small>
  </>;
}

type ProvenanceTableau = Pick<VersionRecue, "libelle" | "periode" | "attribution" | "licence"> & Partial<Pick<VersionRecue, "synthetique" | "qualification">>
  & { source: Pick<VersionRecue["source"], "titre"> };

export function ProvenanceModeTableau({ version }: { version: ProvenanceTableau }) {
  return <div className="gd-discret">
    {version.synthetique && <p className="gd-alerte" data-gd-tableau-synthetique>Jeu synthétique : valeurs de démonstration, sans portée réelle.</p>}
    {version.qualification?.etat === "provisoire" && <p className="gd-alerte" data-gd-tableau-provisoire><span>Source provisoire, non qualifiée : valeurs à ne pas diffuser ni retenir pour une décision.</span>{" "}<span translate="no">{`(${version.qualification.decision ?? ""}) ${version.qualification.motif ?? ""}`}</span></p>}
    <p><span>Source</span>{" "}<span translate="no">{version.source.titre}</span></p>
    <p><span>Version</span>{" "}<span translate="no">{version.libelle}</span></p>
    <p>{version.periode
      ? <><span>Période de la version</span>{" "}<span translate="no">{version.periode}</span></>
      : "Période de la version non évaluée."}</p>
    {version.attribution ? <p><span>Attribution</span>{" "}<span translate="no">{version.attribution}</span></p> : <p>Attribution non évaluée.</p>}
    {version.licence ? <p><span>Licence</span>{" "}<span translate="no">{version.licence}</span></p> : <p>Licence non qualifiée.</p>}
  </div>;
}

type LectureCouche =
  | { etat: "chargement" }
  | { etat: "indisponible" }
  | { etat: "erreur" }
  | { etat: "prete"; couche: CoucheRecue };

type ZoneTableauSource = { readonly id: string; readonly nom: string };
type SignalerCoucheIndisponible = (reference: ReferenceCoucheRetenue) => void;

const correspondAuCouple = (couche: CoucheRecue, { coucheId, versionId }: ReferenceCoucheRetenue) =>
  couche.id === coucheId && couche.version.id === versionId;
const coucheInaccessible = (erreur: unknown) => erreur instanceof ErreurGeoData && [403, 404, 410].includes(erreur.statut);

export function AvisTableauIndisponible() {
  return <p role="status">La version retenue n’est plus consultable en tableau.</p>;
}

function TableauCoucheRetenue({ coucheId, versionId, zone, onIndisponible }: ReferenceCoucheRetenue & {
  zone: ZoneTableauSource | null;
  onIndisponible: SignalerCoucheIndisponible;
}) {
  const [lecture, setLecture] = useState<LectureCouche>({ etat: "chargement" });
  const [tentative, setTentative] = useState(0);

  const signalerTable404 = useCallback((zoneId: string | null) => {
    const reference = { coucheId, versionId };
    if (zoneId === null) {
      onIndisponible(reference);
      return;
    }
    // Un 404 sur une table filtrée par zone peut désigner la zone elle-même.
    void api.couche(coucheId).then((couche) => {
      if (correspondAuCouple(couche, reference) && couche.version.droits.consultation === "refuse") {
        onIndisponible(reference);
      }
    }).catch((erreur: unknown) => {
      if (coucheInaccessible(erreur)) onIndisponible(reference);
    });
  }, [coucheId, versionId, onIndisponible]);

  useEffect(() => {
    let active = true;
    const reference = { coucheId, versionId };
    void api.couche(coucheId).then((couche) => {
      if (!correspondAuCouple(couche, reference)) {
        if (active) setLecture({ etat: "erreur" });
        return;
      }
      if (couche.version.droits.consultation === "refuse") onIndisponible(reference);
      if (!active) return;
      const [verifiee] = couchesRetenuesPourPresentation([reference], [couche], "tableau");
      setLecture(verifiee && verifiee.typeGeometrie !== "raster" ? { etat: "prete", couche: verifiee } : { etat: "indisponible" });
    }).catch((erreur: unknown) => {
      const indisponible = coucheInaccessible(erreur);
      if (indisponible) onIndisponible(reference);
      if (active) setLecture({ etat: indisponible ? "indisponible" : "erreur" });
    });
    return () => { active = false; };
  }, [coucheId, versionId, tentative, onIndisponible]);

  if (lecture.etat === "chargement") return <p role="status">Vérification de la version retenue.</p>;
  if (lecture.etat === "indisponible") return <AvisTableauIndisponible />;
  if (lecture.etat === "erreur") {
    return <div role="alert">
      <p>La version retenue ne peut pas être vérifiée actuellement.</p>
      <button type="button" onClick={() => { setLecture({ etat: "chargement" }); setTentative((n) => n + 1); }}>Réessayer</button>
    </div>;
  }

  return <TableAttributs couche={lecture.couche} zone={zone}
    renduSource={{
      entete: <ProvenanceModeTableau version={lecture.couche.version} />,
      rendreIndicateur: (indicateur) => <IndicateurModeTableau indicateur={indicateur} />,
      rendreValeur: (recue) => <ValeurModeTableau recue={recue} />,
      onTable404: signalerTable404,
    }} />;
}

export function ModeTableau({
  retenues, couchesRelues, couplesRetires, onIndisponible, zone = null, selection: selectionExterne, onSelection,
}: {
  retenues: readonly ReferenceCoucheRetenue[];
  couchesRelues: readonly CoucheRecue[];
  couplesRetires: ReadonlySet<string>;
  onIndisponible: SignalerCoucheIndisponible;
  zone?: ZoneTableauSource | null;
  selection?: string | null;
  onSelection?: (selection: string | null) => void;
}) {
  const couches = couchesModeTableau(retenues, couchesRelues);
  const seule = couches.length === 1 ? couches[0] : undefined;
  const selectionParDefaut = seule ? cleCoucheRetenue(seule.id, seule.version.id) : "";
  const [selectionLocale, setSelectionLocale] = useState(selectionParDefaut);
  const selection = selectionExterne === undefined ? selectionLocale : selectionExterne ?? selectionParDefaut;
  const couche = couches.find((c) => cleCoucheRetenue(c.id, c.version.id) === selection);
  if (!couches.length) return null;

  return <>
    {(couches.length > 1 || !couche) && <label className="gd-champ">
      Choisir une donnée retenue
      <select value={couche ? selection : ""} onChange={(e) => {
        const cle = e.currentTarget.value;
        if (selectionExterne === undefined) setSelectionLocale(cle);
        onSelection?.(cle || null);
      }}>
        <option value="">Choisir une donnée</option>
        {couches.map((c) => {
          const cle = cleCoucheRetenue(c.id, c.version.id);
          return <option key={cle} value={cle} translate="no">{`${c.titre} (${c.version.libelle})`}</option>;
        })}
      </select>
    </label>}
    {couplesRetires.has(selection) && <AvisTableauIndisponible />}
    {couche && <TableauCoucheRetenue key={selection} coucheId={couche.id} versionId={couche.version.id} zone={zone} onIndisponible={onIndisponible} />}
  </>;
}
