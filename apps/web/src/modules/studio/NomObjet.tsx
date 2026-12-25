import { nomObjet, type NomsObjets } from "./noms-objets";

/** Nom d'un objet ; l'identifiant reste en infobulle, pour une demande d'aide ou un rapprochement. */
export function NomObjet({ noms, id }: { noms: NomsObjets; id: string }) {
  const n = nomObjet(noms, id);
  return <span translate={n.donnee ? "no" : undefined} title={id}>{n.texte}</span>;
}
