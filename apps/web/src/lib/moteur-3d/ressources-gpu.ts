/**
 * Libération des ressources GPU de la vue 3D de Studio (D.3-02) : géométries, matériaux et textures de three.js sont
 * libérés quand un groupe est reconstruit (changement de scène : nouveau maillage, sélection, coupe) et au démontage.
 * `compteGpu` lit les compteurs `renderer.info.memory` pour la recette (retour à la ligne de base).
 *
 * Ni React ni DOM : three.js seulement (objets de scène, aucun contexte WebGL requis pour libérer).
 */
import * as THREE from "three";

interface OptionsLiberation {
  /** Traiter aussi les descendants de chaque objet libéré. */
  descendants?: boolean;
  /** Libérer les textures lorsque les matériaux en sont propriétaires. */
  textures?: boolean;
}

function libererMateriau(m: THREE.Material, textures: boolean): void {
  if (textures)
    for (const v of Object.values(m)) if (v instanceof THREE.Texture) v.dispose();
  m.dispose();
}

/** Libère les ressources d'un objet. Par défaut, la libération inclut les descendants et leurs textures. */
export function libererObjet(racine: THREE.Object3D, options: OptionsLiberation = {}): void {
  const textures = options.textures !== false;
  const liberer = (o: THREE.Object3D) => {
    const porteur = o as THREE.Object3D & { geometry?: THREE.BufferGeometry; material?: THREE.Material | THREE.Material[] };
    porteur.geometry?.dispose();
    const m = porteur.material;
    if (Array.isArray(m)) m.forEach((x) => libererMateriau(x, textures)); else if (m) libererMateriau(m, textures);
  };
  if (options.descendants === false) liberer(racine);
  else racine.traverse(liberer);
}

/** Retire et libère tous les enfants du groupe (le groupe lui-même reste dans la scène). */
export function vider(groupe: THREE.Object3D, options: OptionsLiberation = {}): void {
  for (const enfant of [...groupe.children]) {
    groupe.remove(enfant);
    libererObjet(enfant, options);
  }
}

/** Accès minimal aux propriétés internes du moteur de rendu (`renderer.properties`, publiques dans three.js). */
interface ProprietesRendu { properties: { get(objet: object): unknown } }

/**
 * Textures **partagées entre moteurs de rendu** que l'on trouve dans les uniformes des matériaux de la scène, sans en
 * être la propriété (ni carte ni texture d'un matériau) : three.js crée au niveau de son module une table DFG
 * (`DFG_LUT`) pour les matériaux physiques et chaque moteur s'y abonne (« dispose ») sans jamais s'en désabonner. À
 * relever **avant** de libérer les matériaux (leurs propriétés de rendu disparaissent avec eux).
 */
export function texturesPartagees(renderer: ProprietesRendu, racines: readonly THREE.Object3D[]): THREE.Texture[] {
  const trouvees = new Set<THREE.Texture>();
  for (const racine of racines) racine.traverse((o) => {
    const m = (o as THREE.Object3D & { material?: THREE.Material | THREE.Material[] }).material;
    for (const materiau of Array.isArray(m) ? m : m ? [m] : []) {
      const propres = new Set(Object.values(materiau).filter((v): v is THREE.Texture => v instanceof THREE.Texture));
      const proprietes = renderer.properties.get(materiau) as { uniforms?: Record<string, { value?: unknown } | undefined> } | undefined;
      for (const u of Object.values(proprietes?.uniforms ?? {})) {
        if (u?.value instanceof THREE.Texture && !propres.has(u.value) && u.value.name === "DFG_LUT") trouvees.add(u.value);
      }
    }
  });
  return [...trouvees];
}

/**
 * Libère les textures partagées relevées par `texturesPartagees` : leur « dispose » désabonne chaque moteur de rendu
 * qui s'y était abonné (sans quoi chaque fermeture de la vue 3D retiendrait un moteur entier). La texture reste
 * utilisable : le moteur suivant la renvoie au GPU à son premier rendu.
 */
export function libererTexturesPartagees(textures: readonly THREE.Texture[]): void {
  for (const t of textures) t.dispose();
}

export interface CompteGpu { geometries: number; textures: number }
export const compteGpu = (r: { info: { memory: CompteGpu } }): CompteGpu => ({ geometries: r.info.memory.geometries, textures: r.info.memory.textures });


/** Propriété déclarée par les hôtes. Les textures d'un matériau ne sont pas suivies implicitement. */
export interface RessourceGpuPossedee { dispose(): void }

/**
 * Durée de vie des ressources explicitement possédées par plusieurs groupes d'un hôte.
 * Les ressources empruntées (matériaux du cache, textures d'un fond, LUT du moteur) ne sont pas inscrites.
 */
export class ProprietairesGpu {
  private readonly parProprietaire = new Map<object, Set<RessourceGpuPossedee>>();
  private readonly references = new Map<RessourceGpuPossedee, number>();

  declarer(proprietaire: object, ressources: Iterable<RessourceGpuPossedee>): void {
    const suivantes = new Set(ressources);
    const precedentes = this.parProprietaire.get(proprietaire) ?? new Set<RessourceGpuPossedee>();
    // Enregistrer les nouvelles références avant de relâcher les anciennes ; garder les ressources communes.
    for (const r of suivantes) if (!precedentes.has(r)) this.references.set(r, (this.references.get(r) ?? 0) + 1);
    if (suivantes.size) this.parProprietaire.set(proprietaire, suivantes);
    else this.parProprietaire.delete(proprietaire);
    for (const r of precedentes) if (!suivantes.has(r)) {
      const n = this.references.get(r)! - 1;
      if (n) this.references.set(r, n);
      else {
        this.references.delete(r);
        r.dispose();
      }
    }
  }

  relacher(proprietaire: object): void {
    this.declarer(proprietaire, []);
  }

  fermer(): void {
    for (const p of this.parProprietaire.keys()) this.relacher(p);
  }
}

/** Retire des enfants d'un groupe dont chaque ressource est déclarée dans le registre de l'hôte. */
export function viderGroupePossede(groupe: THREE.Object3D, ressources: ProprietairesGpu): void {
  for (const enfant of [...groupe.children]) {
    groupe.remove(enfant);
    ressources.relacher(enfant);
  }
}
