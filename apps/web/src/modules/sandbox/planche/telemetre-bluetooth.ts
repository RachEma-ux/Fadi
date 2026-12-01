/**
 * Liaison Bluetooth du télémètre laser (cas 4, lot C1, étape 3 : D1-F19-028 ; toute marque, maquettes c1-etape-3c et 3d).
 * L'appareil n'est connecté qu'avec l'accord explicite de la personne, dans la fenêtre d'association du navigateur, qui
 * propose tous les appareils Bluetooth Low Energy à portée, sans filtre. Le navigateur n'ouvre que les services dont
 * l'identifiant lui est passé : ceux de la liste tenue en base et ceux des profils (aucun n'est écrit ici).
 * Appareil reconnu par un profil : seule sa caractéristique de mesure est écoutée. Appareil sans profil : toutes les
 * caractéristiques qui envoient des valeurs sont écoutées, pour l'apprentissage. Chaque trame est transmise telle quelle ;
 * le décodage appartient à l'appelant. Navigateur sans Bluetooth (Safari, Firefox) : la saisie manuelle reste entière.
 */
import type { ProfilTelemetre } from "@parcours/sandbox-planche-model";

/** Parties de l'API Web Bluetooth utilisées (absentes des types du DOM fournis avec TypeScript). */
interface CaracteristiqueBt extends EventTarget {
  readonly uuid?: string;
  readonly value?: DataView;
  readonly properties?: { readonly notify?: boolean; readonly indicate?: boolean };
  startNotifications(): Promise<CaracteristiqueBt>;
}
interface ServiceBt {
  readonly uuid?: string;
  getCharacteristic(c: string): Promise<CaracteristiqueBt>;
  getCharacteristics?(): Promise<CaracteristiqueBt[]>;
}
interface AppareilBt extends EventTarget {
  readonly name?: string;
  readonly gatt?: {
    connect(): Promise<{ getPrimaryService(s: string): Promise<ServiceBt>; getPrimaryServices?(): Promise<ServiceBt[]> }>;
    disconnect(): void;
    readonly connected: boolean;
  };
}
interface BluetoothNavigateur {
  requestDevice(o: { acceptAllDevices: true; optionalServices: string[] }): Promise<AppareilBt>;
}

const bluetooth = (): BluetoothNavigateur | null => (typeof navigator !== "undefined" && (navigator as unknown as { bluetooth?: BluetoothNavigateur }).bluetooth) || null;

/** Le navigateur offre-t-il le Bluetooth ? */
export const bluetoothDisponible = (): boolean => bluetooth() !== null;

/** Caractéristique écoutée : service et caractéristique Bluetooth (UUID en minuscules). */
export interface CanalTelemetre {
  readonly service: string;
  readonly caracteristique: string;
}

export interface LiaisonTelemetre {
  /** Nom annoncé par l'appareil (vide s'il n'en annonce pas). */
  readonly nom: string;
  /** Nom montré : celui de l'appareil, sinon celui du profil. */
  readonly appareil: string;
  /** Profil qui reconnaît l'appareil ; `null` : appareil sans profil, en apprentissage. */
  readonly profil: ProfilTelemetre | null;
  /** Caractéristiques écoutées. */
  readonly canaux: readonly CanalTelemetre[];
  deconnecter(): void;
}

export type ErreurLiaison = "sans-bluetooth" | "annule" | "connexion";

const minuscules = (s: string | undefined) => (s ?? "").toLowerCase();

/**
 * Ouvre la fenêtre d'association du navigateur ; connecte l'appareil choisi et transmet chaque trame reçue avec sa
 * caractéristique. `surFin` est appelé quand l'appareil se déconnecte (éteint, hors de portée ou par la commande).
 */
export async function associerTelemetre(
  profils: readonly ProfilTelemetre[],
  services: readonly string[],
  surTrame: (canal: CanalTelemetre, trame: Uint8Array) => void,
  surFin: () => void,
): Promise<{ readonly ok: true; readonly liaison: LiaisonTelemetre } | { readonly ok: false; readonly erreur: ErreurLiaison }> {
  const bt = bluetooth();
  if (!bt) return { ok: false, erreur: "sans-bluetooth" };
  let appareil: AppareilBt;
  try {
    appareil = await bt.requestDevice({ acceptAllDevices: true, optionalServices: [...new Set([...services, ...profils.map((p) => p.service)])] });
  } catch {
    return { ok: false, erreur: "annule" };
  }
  const nom = appareil.name ?? "";
  const profil = (nom && profils.find((p) => nom.startsWith(p.prefixeNom))) || null;
  if (!appareil.gatt) return { ok: false, erreur: "connexion" };
  const canaux: CanalTelemetre[] = [];
  const ecouter = async (carac: CaracteristiqueBt, canal: CanalTelemetre) => {
    carac.addEventListener("characteristicvaluechanged", () => {
      const v = carac.value;
      if (v) surTrame(canal, new Uint8Array(v.buffer, v.byteOffset, v.byteLength));
    });
    await carac.startNotifications();
    canaux.push(canal);
  };
  try {
    const serveur = await appareil.gatt.connect();
    if (profil) {
      const service = await serveur.getPrimaryService(profil.service);
      await ecouter(await service.getCharacteristic(profil.caracteristique), { service: profil.service, caracteristique: profil.caracteristique });
    } else {
      // Sans profil : les services ouverts sont ceux passés au navigateur ; un service absent de l'appareil est ignoré.
      const ouverts = serveur.getPrimaryServices ? await serveur.getPrimaryServices().catch(() => [] as ServiceBt[]) : [];
      for (const s of ouverts) {
        const caracs = s.getCharacteristics ? await s.getCharacteristics().catch(() => [] as CaracteristiqueBt[]) : [];
        for (const c of caracs) {
          if (!(c.properties?.notify || c.properties?.indicate)) continue;
          await ecouter(c, { service: minuscules(s.uuid), caracteristique: minuscules(c.uuid) }).catch(() => undefined);
        }
      }
    }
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
      nom,
      appareil: nom || (profil ? `${profil.fabricant} ${profil.modele}` : ""),
      profil,
      canaux,
      deconnecter: () => {
        if (appareil.gatt?.connected) appareil.gatt.disconnect();
        else surFin();
      },
    },
  };
}
