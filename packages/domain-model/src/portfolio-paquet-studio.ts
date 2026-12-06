/** Références de Portfolio : pas de fabrication de documents ni d'autorisation de lecture par ce module pur. */
export interface ReferencePaquetStudio {
  readonly projetId:string; readonly publicationId:string; readonly etudeId:string; readonly varianteId:string;
  readonly revisionId:string; readonly empreintePaquet:string; readonly format:string; readonly empreinteFichier:string;
}
type NoticeDiffusee = { readonly publicationId:string; readonly studyId:string; readonly variantId:string; readonly revisionId:string;
  readonly status:string; readonly diffusionStatus:string; readonly freshness:string; readonly packageHash:string;
  readonly files:readonly {readonly format:string;readonly sha256:string}[] };
type Decision = { readonly ok:true; readonly reference:ReferencePaquetStudio }
  | { readonly ok:false; readonly cause:"indisponible"|"non-diffuse"|"revision-ou-empreinte" };
const id=(s:unknown)=>typeof s==="string"&&/^[A-Za-z0-9_-]{1,128}$/.test(s);
const empreinte=(s:unknown)=>typeof s==="string"&&/^[a-f0-9]{64}$/.test(s);
const non=(cause:Extract<Decision,{ok:false}>["cause"]):Decision=>({ok:false,cause});

/** La notice vient du catalogue autorisé du projet demandé, jamais d'un rôle ou d'une URL fournis par le client. */
export function referencePourPortfolio(projetId:string,notice:NoticeDiffusee,format:string):Decision{
  if(![projetId,notice.publicationId,notice.studyId,notice.variantId,notice.revisionId,format].every(id))return non("indisponible");
  if(notice.status!=="diffuse"||notice.diffusionStatus!=="diffuse"||notice.freshness!=="a-jour")return non("non-diffuse");
  const fiches=notice.files.filter(f=>f.format===format);
  if(fiches.length!==1||!empreinte(notice.packageHash)||!empreinte(fiches[0]!.sha256))return non("indisponible");
  return {ok:true,reference:{projetId,publicationId:notice.publicationId,etudeId:notice.studyId,varianteId:notice.variantId,
    revisionId:notice.revisionId,empreintePaquet:notice.packageHash,format,empreinteFichier:fiches[0]!.sha256}};
}

/**
 * Réouverture d'une référence déjà validée : identité et empreintes strictement égales. Un A remplacé peut rester
 * historique, mais pas un A retiré. Le point d'entrée de fichier Studio contrôle toujours les droits courants.
 */
export function relireReferencePortfolio(reference:ReferencePaquetStudio,projetId:string,notice:NoticeDiffusee):Decision{
  if(projetId!==reference.projetId||notice.publicationId!==reference.publicationId||
    notice.studyId!==reference.etudeId||notice.variantId!==reference.varianteId)return non("indisponible");
  if(notice.status!=="diffuse"||(notice.diffusionStatus!=="diffuse"&&notice.diffusionStatus!=="remplace"))return non("non-diffuse");
  const fiches=notice.files.filter(f=>f.format===reference.format);
  if(fiches.length!==1||notice.revisionId!==reference.revisionId||notice.packageHash!==reference.empreintePaquet||
    fiches[0]!.sha256!==reference.empreinteFichier)return non("revision-ou-empreinte");
  return {ok:true,reference:{...reference}};
}
