/** Paramètres d'une lecture GeoData simulée : ceux du corps pour un POST (la position n'est pas dans l'adresse), sinon ceux de l'adresse. */
export function parametresLus(requete) {
  const lus = requete.method() === "POST" ? Object.entries(requete.postDataJSON() ?? {}).map(([k, v]) => [k, String(v)]) : new URL(requete.url()).searchParams;
  return new URLSearchParams([...lus]);
}

/** Liste des reliefs publiés sur une zone : une lecture, en POST pour que la zone ne soit pas dans l'adresse. */
export const demandeDesReliefs = (requete) => requete.method() === "POST" && new URL(requete.url()).pathname === "/geodata/api/terrain/jeux";
