import { accord, type AnomaliesContourDalle } from "@parcours/atelier-model";

/** Anomalies d'un contour de dalle lu dans une source (FA-106) : comptées, jamais corrigées. */
export function AnomaliesContour({ a }: { a: AnomaliesContourDalle }) {
  const textes = [
    ...(a.sommetsRepetes ? [accord(a.sommetsRepetes, "sommet répété, lu une seule fois", "sommets répétés, lus une seule fois")] : []),
    ...(a.cotesCourts ? [accord(a.cotesCourts, "côté de 1 mm au plus", "côtés de 1 mm au plus")] : []),
    ...(a.contacts ? [accord(a.contacts, "contact entre côtés non voisins", "contacts entre côtés non voisins")] : []),
  ];
  return <>{textes.map((x, i) => <span key={x}>{i > 0 && " · "}<span>{x}</span></span>)}</>;
}
