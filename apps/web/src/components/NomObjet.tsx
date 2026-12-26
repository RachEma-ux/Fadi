/**
 * Un objet se nomme d'abord par son nom, son identifiant ensuite ; sans nom, l'identifiant seul. Le bandeau des conflits
 * lit ce fichier hors de l'Atelier : il n'importe pas le modèle, sinon le code d'ouverture l'emporterait.
 */
import { LANGUE } from "../lib/i18n";

export const DEUX_POINTS = LANGUE === "en" ? ":" : "\u00a0:";

export function NomObjet({ id, nom }: { id: string; nom: string | null | undefined }) {
  return nom ? <><span translate="no">{nom}</span> <span className="nav-detail" translate="no">{id}</span></> : <span translate="no">{id}</span>;
}

/** Motif d'un refus : sans adresse technique (« commands[0].id : ») ; un motif qui commence par un objet nommé le montre par son nom. */
export function MotifRefus({ nomDe, message }: { nomDe: (id: string) => string | null; message: string }) {
  const texte = message.replace(/^commands\[\d+\][\w.[\]]*\s?: /, "");
  const [id, ...suite] = texte.split(/\s?: /);
  const nom = suite.length ? nomDe(id!) : null;
  return nom ? <><NomObjet id={id!} nom={nom} />{DEUX_POINTS} <span>{suite.join(" : ")}</span></> : <span>{texte}</span>;
}
