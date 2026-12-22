/**
 * « Importer depuis la Planche » à l'accueil de Studio (lot IP-1b) : la copie entre dans une **nouvelle étude** du projet
 * choisi, créée au clic seulement. Reprenable : après un échec réseau, le même geste rejoue les mêmes demandes, sans
 * étude ni révision en double (`console/transfert.ts`).
 */
import { useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import type { StudioCommand } from "@parcours/atelier-model";
import { api, ApiError } from "../../../lib/api";
import { transfererVersProjet, type Cible, type EtatTransfert } from "../console/transfert";
import { usePiegeFocus } from "../variante/usePiegeFocus";
import { DialogueImportPlanche } from "./DialogueImportPlanche";
import { CommandeTropLourde, nomsDesCommandes } from "./envoi";

export function ImportPlancheAccueil({ projectId, nom, planche, surFermer, surCreee }: { projectId: string; nom: string; planche?: string; surFermer: () => void; surCreee: (c: Cible) => void }) {
  const { zone, tabulation } = usePiegeFocus("import-planche", surFermer);
  const client = useQueryClient();
  // Une tentative par Planche et par choix des volumes à vérifier : ses commandes et ses identifiants de demande ne changent plus pendant la reprise.
  const tentative = useRef<{ cle: string; id: string; commandes: StudioCommand[]; etat: { current: EtatTransfert | null } } | null>(null);
  return <div ref={zone} onKeyDown={tabulation}>
    <DialogueImportPlanche modifiable planche={planche} surFermer={surFermer} action="Créer l’étude"
      aide="Une copie datée de la Planche entre dans une nouvelle étude et sert aux cartes 01 à 04. Les membres du projet la verront. La Planche n’est jamais modifiée. L’étude est créée au clic."
      surAjouter={async (commandes, r) => {
        const cle = `${r.planche.id}\u0000${r.empreinteSha256}\u0000${r.objets}`;
        if (tentative.current?.cle !== cle) tentative.current = { cle, id: crypto.randomUUID(), commandes, etat: { current: null } };
        const t = tentative.current;
        try {
          surCreee(await transfererVersProjet({ client: api, projectId, nom, commandes: t.commandes, requestId: t.id, etat: t.etat }));
          return null;
        } catch (e) {
          if (e instanceof CommandeTropLourde) return `Objet trop lourd pour être enregistré : ${nomsDesCommandes(e.commandes)}. Aucune étude n’a été créée. Simplifiez cet objet dans la Planche, puis choisissez-la de nouveau.`;
          return e instanceof ApiError && e.status < 500 ? "Création refusée par le serveur." : "Création non confirmée. Réessayez : la même demande sera rejouée sans doublon.";
        } finally {
          void client.invalidateQueries({ queryKey: ["studio-studies", projectId] });
        }
      }} />
  </div>;
}
