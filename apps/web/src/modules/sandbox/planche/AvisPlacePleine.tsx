import { useSyncExternalStore } from "react";
import { placePleineStore } from "../../../lib/local-store";

/** Ce qui occupe la place quand ce navigateur a refusé d'enregistrer (CPT-136) ; rien tant que les écritures passent. */
export function AvisPlacePleine() {
  const message = useSyncExternalStore(placePleineStore.subscribe, placePleineStore.get);
  return message ? <span data-place-pleine>{message}</span> : null;
}
