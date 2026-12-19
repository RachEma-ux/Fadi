import { validerSitePrive, type ReferenceObjetBloc } from "@parcours/geodata-model";
import type { api, BlocRecu, FicheRecue, ReponseBlocs, SitePriveRecu } from "../../client";

export type EmpriseContexte = [number, number, number, number];

/** Bornes WGS 84 du cadrage. Un site issu d'un emplacement peut être ponctuel. */
export function empriseValide(e: readonly number[] | null | undefined): EmpriseContexte | null {
  if (!Array.isArray(e) || e.length !== 4 || !e.every(Number.isFinite)) return null;
  const [ouest, sud, est, nord] = e;
  return -180 <= ouest && ouest <= est && est <= 180 && -90 <= sud && sud <= nord && nord <= 90
    ? [ouest, sud, est, nord] : null;
}

function identifiant(v: unknown): v is string {
  return typeof v === "string" && v.trim().length > 0 && !v.includes("\0");
}

function referenceComplete(r: ReferenceObjetBloc | null | undefined): r is ReferenceObjetBloc {
  return identifiant(r?.coucheId) && identifiant(r.code) && identifiant(r.versionId);
}

/** Le serveur vérifie la preuve du découpage, y compris si cette propriété est masquée dans la fiche. */
export function quartierDe(fiche: FicheRecue | null): ReferenceObjetBloc | null {
  if (fiche?.niveau !== "quartier") return null;
  const version = fiche.couche?.version;
  if (version?.droits?.consultation !== "autorise" || version.qualification?.etat !== "qualifiee" ||
      version.privee !== false || (version.etat !== undefined && version.etat !== "publiee")) return null;
  const quartier = { coucheId: fiche.couche.id, code: fiche.code, versionId: version.id };
  return referenceComplete(quartier) ? quartier : null;
}

function memeObjet(a: ReferenceObjetBloc, b: ReferenceObjetBloc | null): boolean {
  return a.coucheId === b?.coucheId && a.code === b.code && a.versionId === b.versionId;
}

/** La fiche désigne un candidat. Seule la réponse pour cette version peut attester le parent. */
export function quartierConfirme(quartier: ReferenceObjetBloc, reponse: ReponseBlocs): boolean {
  return referenceComplete(quartier) && memeObjet(quartier, reponse?.quartier) &&
    Array.isArray(reponse.blocs) && (reponse.motif === null || reponse.motif === "blocs_non_definis" || reponse.motif === "source_retiree");
}

/** D-GD-60 : vérifier la révision du parent sans la confondre avec la version propre du Bloc. */
export function blocsConsultables(quartier: ReferenceObjetBloc, reponse: ReponseBlocs): BlocRecu[] {
  if (!quartierConfirme(quartier, reponse) || reponse.motif !== null) return [];
  return reponse.blocs.filter((bloc) => {
    if (bloc?.statut !== "publiee" || !memeObjet(quartier, bloc.quartierParent) ||
        !referenceComplete(bloc.objet) || memeObjet(quartier, bloc.objet) ||
        !identifiant(bloc.identite?.sourceId) || !identifiant(bloc.identite.code)) return false;
    // Un Bloc est polygonal, contrairement au site privé qui accepte aussi un point.
    const e = empriseValide(bloc.emprise);
    return e !== null && e[0] < e[2] && e[1] < e[3];
  });
}

/** SU-3 : la garde et la liste doivent désigner sans ambiguïté un unique site privé actif. */
export function siteConfirme(r: Awaited<ReturnType<typeof api.sites>>): SitePriveRecu | null {
  if (r?.garde?.actif !== true || !Array.isArray(r.sites)) return null;
  const actifs = r.sites.filter((site) => site?.actif === true);
  const site = actifs[0];
  if (actifs.length !== 1 || !site || site.portee !== "privee" || !identifiant(site.id) ||
      !Number.isSafeInteger(site.revision) || site.revision < 1) return null;
  return validerSitePrive(site).ok ? site : null;
}
