/**
 * Liaison Bluetooth du télémètre laser (cas 4, lot C1, étape 3 : D1-F19-028). L'appareil n'est connecté qu'avec
 * l'accord explicite de la personne, dans la fenêtre d'association du navigateur, filtrée sur les profils lus en base
 * (aucun profil n'est écrit ici). Chaque notification de la caractéristique de mesure est décodée selon le profil.
 * Navigateur sans Bluetooth (Safari, Firefox) : la Planche le dit, la saisie manuelle reste entière.
 */
import { decoderTir, type ProfilTelemetre, type ResultatTir } from "@parcours/sandbox-planche-model";

/** Parties de l'API Web Bluetooth utilisées (absentes des types du DOM fournis avec TypeScript). */
interface CaracteristiqueBt extends EventTarget {
  readonly value?: DataView;
  startNotifications(): Promise<CaracteristiqueBt>;
}
interface AppareilBt extends EventTarget {
  readonly name?: string;
  readonly gatt?: {
    connect(): Promise<{ getPrimaryService(s: string): Promise<{ getCharacteristic(c: string): Promise<CaracteristiqueBt> }> }>;
    disconnect(): void;
    readonly connected: boolean;
  };
}
interface BluetoothNavigateur {
  requestDevice(o: { filters: { namePrefix: string; services: string[] }[]; optionalServices: string[] }): Promise<AppareilBt>;
}

const bluetooth = (): BluetoothNavigateur | null => (typeof navigator !== "undefined" && (navigator as unknown as { bluetooth?: BluetoothNavigateur }).bluetooth) || null;

/** Le navigateur offre-t-il le Bluetooth ? */
export const bluetoothDisponible = (): boolean => bluetooth() !== null;

export interface LiaisonTelemetre {
  /** Nom annoncé par l'appareil (sinon celui du profil). */
  readonly appareil: string;
  readonly profil: ProfilTelemetre;
  deconnecter(): void;
}

export type ErreurLiaison = "sans-bluetooth" | "sans-profil" | "annule" | "inconnu" | "connexion";

/**
 * Ouvre la fenêtre d'association du navigateur, filtrée sur les profils ; connecte l'appareil choisi et transmet chaque
 * tir décodé. `surFin` est appelé quand l'appareil se déconnecte (éteint, hors de portée ou déconnecté par la commande).
 */
export async function associerTelemetre(
  profils: readonly ProfilTelemetre[],
  surTir: (r: ResultatTir) => void,
  surFin: () => void,
): Promise<{ readonly ok: true; readonly liaison: LiaisonTelemetre } | { readonly ok: false; readonly erreur: ErreurLiaison }> {
  const bt = bluetooth();
  if (!bt) return { ok: false, erreur: "sans-bluetooth" };
  if (profils.length === 0) return { ok: false, erreur: "sans-profil" };
  let appareil: AppareilBt;
  try {
    appareil = await bt.requestDevice({ filters: profils.map((p) => ({ namePrefix: p.prefixeNom, services: [p.service] })), optionalServices: [...new Set(profils.map((p) => p.service))] });
  } catch {
    return { ok: false, erreur: "annule" };
  }
  const nom = appareil.name ?? "";
  const profil = profils.find((p) => nom.startsWith(p.prefixeNom));
  if (!profil || !appareil.gatt) return { ok: false, erreur: "inconnu" };
  try {
    const serveur = await appareil.gatt.connect();
    const service = await serveur.getPrimaryService(profil.service);
    const carac = await service.getCharacteristic(profil.caracteristique);
    carac.addEventListener("characteristicvaluechanged", () => {
      const v = carac.value;
      if (v) surTir(decoderTir(profil, new Uint8Array(v.buffer, v.byteOffset, v.byteLength)));
    });
    await carac.startNotifications();
  } catch {
    try {
      appareil.gatt.disconnect();
    } catch {
      // déjà déconnecté
    }
    return { ok: false, erreur: "connexion" };
  }
  appareil.addEventListener("gattserverdisconnected", () => surFin(), { once: true });
  return {
    ok: true,
    liaison: {
      appareil: nom || `${profil.fabricant} ${profil.modele}`,
      profil,
      deconnecter: () => {
        if (appareil.gatt?.connected) appareil.gatt.disconnect();
        else surFin();
      },
    },
  };
}
