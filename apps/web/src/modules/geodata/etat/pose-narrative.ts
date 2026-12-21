import type { EtatTimeline } from "@parcours/geodata-model";
import type { VueAxonometrie } from "./adaptateur-axonometrie";

export type Narration = NonNullable<Extract<VueAxonometrie, {etat:"disponible"}>["narration"]>;
export type Instant = Extract<EtatTimeline, {etat:"presente"}>;
type Pose = { camera: NonNullable<Narration["poses"][number]["camera"]>; espacementM: number };

// Les étapes validées et les poses ont le même ordre. Le retour arrière ne dépend
// jamais de la dernière image. Les angles sont mesurés depuis l'est vers le nord.
export function poseNarrative(poses: Narration["poses"], instant: Instant, initiale: Pose): Pose {
  const a = poses[instant.index]!;
  const b = poses[instant.index + 1] ?? a;
  const debut = a.camera ?? initiale.camera;
  const fin = b.camera ?? initiale.camera;
  const entre = (x: number, y: number) => x + (y - x) * instant.fraction;
  const angle = ((fin.azimutDeg - debut.azimutDeg + 900) % 360) - 180;
  return {
    camera: {
      azimutDeg: debut.azimutDeg + instant.fraction * angle,
      elevationDeg: entre(debut.elevationDeg, fin.elevationDeg),
      zoom: entre(debut.zoom, fin.zoom),
    },
    espacementM: entre(a.espacementM ?? initiale.espacementM, b.espacementM ?? initiale.espacementM),
  };
}
