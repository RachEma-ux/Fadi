/** Villes et lieux trouvés par leur nom dans les données chargées en base ; le territoire de chacun distingue les homonymes. */
import type { PaysTerritorial, RechercheTerritoriale, UniteTrouvee } from "@parcours/geodata-model";
import { MESSAGES_GLOBE as M, typeDeLieu } from "./messages-globe";

const situation = (u: UniteTrouvee) => [...u.ancetres].reverse().concat(u.nomPays).join(", ");

export function ResultatsRecherche({ texte, lu, echec, reessayer, pays, paysTrouve, marqueur, aller }: {
  texte: string;
  /** Réponse pour le texte affiché ; absente tant qu'elle n'est pas arrivée. */
  lu: RechercheTerritoriale | undefined;
  echec: boolean;
  reessayer: () => void;
  pays: readonly PaysTerritorial[];
  paysTrouve: boolean;
  /** Pays et code de l'unité retenue. */
  marqueur: string;
  aller: (unite: UniteTrouvee | null, point?: readonly [number, number]) => void;
}) {
  if (echec) return (
    <div role="alert" data-globe-recherche="echec">
      <p>{M.rechercheEchouee}</p>
      <button onClick={reessayer}>Réessayer le chargement</button>
    </div>
  );
  if (!lu) return <p role="status">{M.rechercheEnCours}</p>;
  const rien = !lu.unites.length && !lu.lieux.length;
  if (rien) return paysTrouve ? null : (
    <div role="status" data-globe-recherche="vide">
      <p>{M.aucunNom.replace("{0}", () => texte)}</p>
      <p><span>{M.paysCharges}</span> <span translate="no">{pays.map(p => p.nom).join(", ") || "—"}</span></p>
    </div>
  );
  return (
    <div className="as-globe-trouves" data-globe-recherche="resultats">
      {lu.unites.length > 0 && <h3>{M.villesEtTerritoires}</h3>}
      {lu.unites.map(u => (
        <button key={u.pays + " " + u.code} aria-pressed={marqueur === u.pays + " " + u.code} onClick={() => aller(u)}>
          <span translate="no">{u.nom}{u.autreNom && ` (${u.autreNom})`}</span>
          <span className="as-globe-situation">{u.niveau && <span>{u.niveau}</span>}{u.niveau && " · "}<span translate="no">{situation(u)}</span></span>
        </button>
      ))}
      {lu.lieux.length > 0 && <h3>{M.lieux}</h3>}
      {lu.lieux.map((l, i) => (
        <button key={i} title={l.attribution} onClick={() => aller(l.unite, l.point)}>
          <span translate="no">{l.nom}{l.autreNom && ` (${l.autreNom})`}</span>
          <span className="as-globe-situation">{typeDeLieu(l.source) && <><span>{typeDeLieu(l.source)}</span> · </>}{l.unite ? <span translate="no">{l.unite.nom}, {situation(l.unite)}</span> : <span>{M.horsTerritoires}</span>} · <span>{l.couche}</span></span>
        </button>
      ))}
      {lu.suite && <p>{M.precisezNom}</p>}
    </div>
  );
}
