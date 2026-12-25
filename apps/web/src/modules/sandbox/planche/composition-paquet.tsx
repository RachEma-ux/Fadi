import { useEffect, useState } from "react";
import { t } from "../messages";
import { ReferencesTechniques } from "./references-techniques";
import { IconeSandbox } from "../pictogrammes/Pictogramme";
import { tailleLisible } from "./panneau-scene-presentation";
import type { FichierPaquetC5 } from "./planche-c3-c5-emission-client";

const neutre = (i: number, type: string) => t("planche.c5.fichier.neutre", { n: String(i + 1), type }).replace(" ()", "");

/**
 * Composition d'un paquet partagé (cas 4, C5), pour la personne qui doit le signer : ses fichiers, ce que chacun contient,
 * sa taille et son empreinte. Rien ne se télécharge ici ; l'archive demande le droit d'export.
 */
export function CompositionPaquet({ piece, exporter, occupe, lire }: {
  piece: string;
  exporter: boolean;
  occupe: boolean;
  lire: (rendre: (fichiers: readonly FichierPaquetC5[]) => void) => void;
}) {
  const [lu, noter] = useState<{ piece: string; fichiers: readonly FichierPaquetC5[] } | null>(null);
  useEffect(() => noter(null), [piece]);
  const fichiers = lu?.piece === piece ? lu.fichiers : null;
  return <>
    <button type="button" data-composition-paquet disabled={occupe} onClick={() => lire((f) => noter({ piece, fichiers: f }))}>
      <IconeSandbox nom="fichier" />Lire la composition du paquet</button>
    {!exporter && <p>Vous lisez la composition du paquet avant de signer. Télécharger ses fichiers demande le droit d'export, que donne le propriétaire du projet.</p>}
    {fichiers && <><dl data-composition-fichiers>{fichiers.map((f, i) => <div key={f.sha256 + (f.nom ?? "")}>
      <dt>{f.nom === null ? <><span>{neutre(i, f.type)}</span> · <span>Nom non montré</span></> : <span translate="no">{f.nom}</span>}</dt>
      <dd>{f.contenu !== null && <><span translate="no">{f.contenu}</span> · </>}<span>{tailleLisible(f.taille)}</span></dd>
    </div>)}</dl>
      <ReferencesTechniques lignes={fichiers.map((f, i) => [f.nom ?? neutre(i, f.type), f.sha256])} /></>}
  </>;
}
