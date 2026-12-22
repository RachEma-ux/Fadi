/** Ce qu'efface la suppression d'un compte et ce qui reste : le même texte pour la personne et pour l'administration. */
export function ListeEffacement({ pour }: { pour: "titulaire" | "administrateur" }) {
  return (
    <div data-liste-effacement>
      <p><strong>Sera effacé, sans retour possible :</strong></p>
      <ul>
        <li>adresse, nom, mot de passe et sessions ;</li>
        <li>projets non partagés, Planches et fichiers importés ;</li>
        <li>sites de projet, zones, cartes et sources importées ;</li>
        <li>contenus montrés dans les projets d’autrui (Planches, cartes, présentations, sites) ;</li>
        <li>études des Studios 05 et 06, sauf celles gardées ci-dessous.</li>
      </ul>
      <p><strong>Restera :</strong></p>
      <ul>
        <li>commentaires, révisions et décisions dans les projets d’autrui, au nom de « Compte supprimé » ;</li>
        <li>études publiées ou décidées dans le projet d’une autre personne, avec leurs sources, sans nom d’auteur ;</li>
        <li>Planches transmises à un projet d’autrui, avec leur archive ;</li>
        <li>sessions de dessin dans les projets d’autrui, avec les traits de chacun ;</li>
        <li>projets dont une publication a été diffusée ou une revue partagée ;</li>
        <li>feuilles émises à une organisation, sans la Planche ;</li>
        <li>textures et bibliothèques communes, sans nom ;</li>
        <li>journal d’audit, sous un identifiant sans nom.</li>
      </ul>
      <p data-effacement-partages>{pour === "titulaire"
        ? "Vos projets partagés ne sont ni effacés ni gardés d’office : tant qu’il en reste un, la suppression est refusée. Transmettez-les à un membre ou supprimez-les."
        : "Tant que ce compte possède un projet partagé, la suppression est refusée : la personne doit le transmettre à un membre ou le supprimer."}</p>
    </div>
  );
}
