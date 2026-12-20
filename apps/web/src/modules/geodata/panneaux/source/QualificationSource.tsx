import { useLayoutEffect, useRef, useState } from "react";
import type { MatriceDisponibilite } from "@parcours/geodata-model";
import type { ProjectionsSourceRecues, RegistreSourcesRecu, RevisionRegroupements, SourceRegistreRecue } from "../../client";
import type { ZoneDisponibilite } from "../Disponibilite";
import { BlocQualification, type ResultatQualification } from "./BlocQualification";
import { FicheDonnee } from "./FicheDonnee";
import { FicheFournisseur } from "./FicheFournisseur";

export interface QualificationSourceProps {
  generation: RevisionRegroupements | undefined;
  etat: "chargement" | "erreur" | "pret";
  registre: RegistreSourcesRecu | null;
  natif: RegistreSourcesRecu | null | "erreur";
  sources: readonly SourceRegistreRecue[];
  projections: ProjectionsSourceRecues | null;
  matrice: MatriceDisponibilite | null;
  zone: ZoneDisponibilite | null;
  familles: readonly string[];
  domaine: string;
  famille: string;
  sous: string;
  nature: string;
  onReessayer: () => void;
  onOuvrirPublication: (version: string) => void;
  /** Sources documentaires retenues au bloc 3 (SRC-5b). */
  sourcesRetenues?: ReadonlySet<string>;
  /** Absent pendant une écriture ou si la sélection n'est pas lue : le bouton reste grisé avec son motif. */
  onRetenirSource?: (sourceId: string) => void;
}

type Fiche = { type: "donnee"; code: string } | { type: "fournisseur"; id: string };
type Lecture = QualificationSourceProps & { registre: RegistreSourcesRecu };

/** Conserver l'ordre de PR-S2. Une référence retenue sur un axe peut porter
 * d'autres codes qui ne font pas partie du croisement courant. */
function lignes({ sources, registre, familles, domaine, famille, sous, nature, projections, sourcesRetenues }: Lecture): ResultatQualification[] {
  const axes = new Set(familles);
  const domaines = new Map(registre.familles.map((f) => [f.code, f.domaine]));
  const codes = new Set(registre.sousFamilles.filter((sf) => {
    const parent = domaines.get(sf.famille);
    if ((domaine && parent !== domaine) || (famille && sf.famille !== famille) || (sous && sf.code !== sous)) return false;
    return !axes.size || axes.has(sf.code) || axes.has(sf.famille) || (!!parent && axes.has(parent));
  }).map((sf) => sf.code));
  const natures = new Map(projections?.references?.map((ref) => [ref.id, ref.natures]));
  return sources.flatMap((s) => {
    if (nature && !natures.get(s.id)?.some((n) => (n.code ?? "inconnue") === nature)) return [];
    const sousFamilles = s.taxonomie.filter((code) => codes.has(code));
    if (!sousFamilles.length && (axes.size || domaine || famille || sous)) return [];
    // La retenue versionnée est lue au bloc 3 (SRC-5b).
    return [{ sourceId: s.id, sousFamilles, retenue: !!sourcesRetenues?.has(s.id) }];
  });
}

export function QualificationSource(props: QualificationSourceProps) {
  const { registre, natif, etat, onReessayer, generation, projections } = props;
  const erreur = <BlocQualification etat="erreur" onReessayer={onReessayer} />;
  if (etat === "erreur" || natif === "erreur") return erreur;
  if (etat === "chargement") return <BlocQualification etat="chargement" />;
  if (!registre) return null;
  if (!natif) return <BlocQualification etat="chargement" />;

  const revision = projections?.regroupements;
  if (registre.empreinte !== natif.empreinte) return erreur;
  if (generation && generation.registreRevision !== registre.empreinte) return erreur;
  if (revision && revision.registreRevision !== registre.empreinte) return erreur;
  // Une réimportation des natures seules ne change pas l'empreinte du registre.
  if (generation && revision && (!("revision" in revision) || revision.revision !== generation.revision)) return erreur;
  // Le registre filtré détermine les lignes. Les deux fiches doivent conserver
  // toutes les pistes du registre natif, même hors du filtre de recherche.
  return <Navigation {...props} registre={natif} />;
}

function Navigation(props: Lecture) {
  const { registre, projections, matrice, zone, onOuvrirPublication } = props;
  const [fiche, afficher] = useState<Fiche | null>(null);
  const origine = useRef<HTMLButtonElement | null>(null);
  useLayoutEffect(() => {
    if (!fiche && origine.current) {
      origine.current.focus();
      origine.current = null;
    }
  }, [fiche]);
  function ouvrir(cible: Fiche) {
    if (!fiche && document.activeElement instanceof HTMLButtonElement) origine.current = document.activeElement;
    afficher(cible);
  }
  const onOuvrirDonnee = (code: string) => ouvrir({ type: "donnee", code });
  const onOuvrirFournisseur = (id: string) => ouvrir({ type: "fournisseur", id });
  const onRetour = () => afficher(null);
  const cellules = matrice?.domaines.flatMap((d) => d.familles.flatMap((f) => f.cellules)) ?? [];
  return <>
    <div hidden={!!fiche} className="gd-source-resultats">
      <BlocQualification etat="pret" registre={registre} projections={projections} cellules={cellules}
        resultats={lignes(props)} onOuvrirDonnee={onOuvrirDonnee} onOuvrirFournisseur={onOuvrirFournisseur}
        onRetenir={props.onRetenirSource} />
    </div>
    {fiche?.type === "donnee" && <FicheDonnee code={fiche.code} registre={registre} projections={projections}
      matrice={matrice} retenue={false} onRetour={onRetour} onOuvrirFournisseur={onOuvrirFournisseur}
      onOuvrirPublication={onOuvrirPublication} />}
    {fiche?.type === "fournisseur" && <FicheFournisseur sourceId={fiche.id} registre={registre} projections={projections}
      zone={zone} retenue={!!props.sourcesRetenues?.has(fiche.id)} onRetour={onRetour} onOuvrirDonnee={onOuvrirDonnee}
      onRetenir={props.onRetenirSource && (() => props.onRetenirSource?.(fiche.id))} />}
  </>;
}
