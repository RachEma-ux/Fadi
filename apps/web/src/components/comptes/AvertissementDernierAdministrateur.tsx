/**
 * Avertissement avant de suspendre ou de fermer un compte (B7-4) : dernier administrateur GeoData. Il n'interdit rien ;
 * le serveur redemande une confirmation quand la personne ne l'a pas vu.
 * `etat` nul : la vérification a échoué, et c'est dit.
 */
export function AvertissementDernierAdministrateur({ etat, soi }: { readonly etat: boolean | null; readonly soi: boolean }) {
  if (etat === false) return null;
  if (etat === null) return <p data-geodata-last-admin="inconnu">Dernier administrateur GeoData : Non évalué. La vérification n’a pas abouti.</p>;
  return (
    <p role="alert" data-geodata-last-admin="oui"><strong>{soi
      ? "Vous êtes le dernier administrateur GeoData. Sans vous, plus personne ne pourra donner de rôle GeoData depuis l’application. Vous pouvez d’abord donner ce rôle à un autre compte, ou continuer."
      : "Ce compte est le dernier administrateur GeoData. Sans lui, plus personne ne pourra donner de rôle GeoData depuis l’application. Vous pouvez continuer."}</strong></p>
  );
}
