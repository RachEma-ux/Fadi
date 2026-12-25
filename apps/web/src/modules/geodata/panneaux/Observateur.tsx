/**
 * Observateur posé au point interrogé (GWS-237) : hauteur de l'œil de 1 à 300 m et anneaux de distance sur la carte.
 * Hauteur et distances sont saisies ici, Fadi n'en propose aucune ; rien n'est enregistré. La carte « Visibilité » garde
 * la hauteur de son relevé : celle-ci n'y entre pas, et l'écran le dit.
 */
import { useMemo, useState } from "react";
import { anneauxObservateur, formatNombre, lireDistancesAnneaux, lireHauteurObservateur, MOTIFS_OBSERVATEUR, type MotifObservateur } from "@parcours/geodata-model";
import type { AltitudeRecue } from "../client";
import type { AffichageTerrain } from "../carte/moteur";
import { langueNombres } from "../nombres-affiches";
import { formaterAltitude } from "../terrain-ops";
import { SommairePliable } from "./SommairePliable";

const metres = (v: number) => `${formatNombre(v, Number.isInteger(v) ? 0 : 2, langueNombres())} m`;

/** Saisie gardée d'un point à l'autre ; les anneaux suivent le point lu. */
export function useObservateur(point: { readonly lon: number; readonly lat: number } | null) {
  const [hauteur, setHauteur] = useState("");
  const [distances, setDistances] = useState("");
  const [ouvert, setOuvert] = useState(false);
  const lon = point?.lon ?? null, lat = point?.lat ?? null;
  const hauteurLue = useMemo(() => lireHauteurObservateur(hauteur), [hauteur]);
  const anneaux = useMemo(() => {
    const lues = lireDistancesAnneaux(distances);
    return !lues?.ok || lon === null || lat === null ? lues?.ok ? null : lues : anneauxObservateur({ repere: "geographic", lon, lat }, lues.valeur);
  }, [distances, lon, lat]);
  const affichage = useMemo<AffichageTerrain["anneaux"]>(() => anneaux?.ok
    ? anneaux.valeur.map((a) => ({ texte: metres(a.distanceM), ligne: a.ligne })) : null, [anneaux]);
  return { hauteur, setHauteur, distances, setDistances, ouvert, setOuvert, hauteurLue, anneaux, affichage };
}

function Refus({ id, motif }: { id: string; motif: MotifObservateur | null }) {
  // La zone d'annonce existe avant le refus, pour être lue quand il arrive.
  return <p id={id} role="status" className={motif ? "gd-alerte" : undefined} hidden={!motif} data-gd-observateur-refus={motif ?? undefined}>{motif && MOTIFS_OBSERVATEUR[motif]}</p>;
}

export function Observateur({ o, recu, calcul }: { o: ReturnType<typeof useObservateur>; recu: AltitudeRecue; calcul: boolean }) {
  const h = o.hauteurLue?.ok ? o.hauteurLue.valeur : null;
  const anneaux = o.anneaux?.ok ? o.anneaux.valeur : null;
  const refusHauteur = o.hauteurLue && !o.hauteurLue.ok ? o.hauteurLue.motif : null;
  const refusAnneaux = o.anneaux && !o.anneaux.ok ? o.anneaux.motif : null;
  const distances = (anneaux ?? []).map((a) => metres(a.distanceM)).join(" ; ");
  return (
    <details className="gd-terrain-resultat gd-visibilite" data-gd-observateur open={o.ouvert}
      onToggle={(e) => { if (e.target === e.currentTarget) o.setOuvert(e.currentTarget.open); }}>
      <SommairePliable icone="target" titre="Observateur" resume={refusHauteur || refusAnneaux ? "Saisie à corriger"
        : h === null && !distances ? "Hauteur de l'œil et anneaux de distance" : <span data-gd-observateur-resume>
          {h !== null && <><span>Hauteur</span> <span translate="no">{metres(h)}</span></>}{h !== null && distances && ", "}
          {distances && <><span>{h === null ? "Anneaux" : "anneaux"}</span> <span translate="no">{distances}</span></>}
        </span>} />
      <label className="gd-champ">Hauteur de l'œil (m, de 1 à 300)
        <input inputMode="decimal" value={o.hauteur} onChange={(e) => o.setHauteur(e.target.value)} aria-invalid={refusHauteur !== null}
          aria-describedby="gd-observateur-refus-hauteur" data-gd-observateur-hauteur /></label>
      <Refus id="gd-observateur-refus-hauteur" motif={refusHauteur} />
      {h !== null && <p data-gd-observateur-oeil>
        <span>{recu.disponible && recu.source.produit === "MNS" ? "Altitude de l'œil au-dessus de la surface" : "Altitude de l'œil au-dessus du terrain"}</span>{" "}
        {recu.disponible && calcul && recu.altitude !== null
          ? <b translate="no">{formaterAltitude(recu.altitude + h, recu.source, langueNombres())}</b> : <strong>Non évaluée</strong>}
      </p>}
      {h !== null && recu.disponible && recu.source.produit === "MNT" && <p className="gd-discret">Le calcul de visibilité garde la hauteur de son relevé.</p>}
      <label className="gd-champ">Distances des anneaux (m, séparées par des points-virgules)
        <input value={o.distances} onChange={(e) => o.setDistances(e.target.value)} aria-invalid={refusAnneaux !== null}
          aria-describedby="gd-observateur-refus-anneaux" data-gd-observateur-distances /></label>
      <Refus id="gd-observateur-refus-anneaux" motif={refusAnneaux} />
      {anneaux && <p className="gd-discret" data-gd-observateur-anneaux={anneaux.length}>Distances horizontales sur l'ellipsoïde WGS 84, autour du point lu.</p>}
    </details>
  );
}
