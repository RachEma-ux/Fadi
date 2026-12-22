import type { PerteRecit } from "../../etat/recit-diagramme";

const noms = (liste: readonly string[]) => <ul>{liste.map((nom, i) => <li key={i} translate="no">{nom}</li>)}</ul>;

/** Chapitres touchés par un geste, dits avant lui ; le geste et son annulation restent à l'hôte. */
export function AvisPerteRecit({ perte }: { perte: PerteRecit }) {
  return <div role="alert" className="gd-perte-recit" data-gd-perte-recit>
    {!!perte.retires.length && <><strong>Ces chapitres du récit seront retirés, faute de calque :</strong>{noms(perte.retires)}</>}
    {!!perte.reduits.length && <><strong>Ces chapitres du récit perdront un calque :</strong>{noms(perte.reduits)}</>}
    <p>Les autres chapitres sont gardés. La révision enregistrée garde le récit entier.</p>
  </div>;
}
