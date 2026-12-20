import { useEffect, useState } from "react";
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

function TableauCoucheRetenue({ coucheId, versionId, zone }: ReferenceCoucheRetenue & { zone: ZoneTableauSource | null }) {
  const [lecture, setLecture] = useState<LectureCouche>({ etat: "chargement" });
  const [tentative, setTentative] = useState(0);

  useEffect(() => {
    let active = true;
    api.couche(coucheId).then((couche) => {
      if (!active) return;
      const [verifiee] = couchesModeTableau([{ coucheId, versionId }], [couche]);
      setLecture(verifiee ? { etat: "prete", couche: verifiee } : { etat: "indisponible" });
    }).catch((erreur: unknown) => {
      if (!active) return;
      setLecture({ etat: erreur instanceof ErreurGeoData && erreur.statut === 404 ? "indisponible" : "erreur" });
    });
    return () => { active = false; };
  }, [coucheId, versionId, tentative]);

  if (lecture.etat === "chargement") return <p role="status">Vérification de la version retenue.</p>;
  if (lecture.etat === "indisponible") return <p role="status">La version retenue n’est plus consultable en tableau.</p>;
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
    }} />;
}

export function ModeTableau({ retenues, couchesRelues, zone = null }: {
  retenues: readonly ReferenceCoucheRetenue[];
  couchesRelues: readonly CoucheRecue[];
  zone?: ZoneTableauSource | null;
}) {
  const couches = couchesModeTableau(retenues, couchesRelues);
  const [selection, setSelection] = useState(() => {
    const seule = couches.length === 1 ? couches[0] : undefined;
    return seule ? cleCoucheRetenue(seule.id, seule.version.id) : "";
  });
  const couche = couches.find((c) => cleCoucheRetenue(c.id, c.version.id) === selection);
  if (!couches.length) return null;

  return <>
    {(couches.length > 1 || !couche) && <label className="gd-champ">
      Choisir une donnée retenue
      <select value={couche ? selection : ""} onChange={(e) => setSelection(e.target.value)}>
        <option value="">Choisir une donnée</option>
        {couches.map((c) => {
          const cle = cleCoucheRetenue(c.id, c.version.id);
          return <option key={cle} value={cle} translate="no">{`${c.titre} (${c.version.libelle})`}</option>;
        })}
      </select>
    </label>}
    {couche && <TableauCoucheRetenue key={selection} coucheId={couche.id} versionId={couche.version.id} zone={zone} />}
  </>;
}
