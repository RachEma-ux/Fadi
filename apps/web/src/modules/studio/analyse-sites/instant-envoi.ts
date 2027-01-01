/** Date d'un envoi, à part des lectures et des messages : la page d'une étude Studio l'affiche sans les demander. */
export const instantEnvoi = (iso: string) => new Date(iso).toLocaleString("fr-CH", {
  timeZone: "Europe/Zurich", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
