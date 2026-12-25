import { INCLINAISON_MAX, type Camera } from "@parcours/geodata-model";

/** Pose de la carte (GEO-128) : inclinaison et globe, gardés avec la vue et la carte enregistrées. */
export function PoseCarte({ camera, onPoser }: { camera: Camera; onPoser(p: { inclinaison?: number; globe?: boolean }): void }) {
  const inclinaison = Math.round(camera.inclinaison ?? 0);
  return (
    <fieldset className="gd-pose" data-gd-pose>
      <legend>Pose de la carte</legend>
      <label className="gd-champ">{`Inclinaison : ${inclinaison}°`}<input type="range" min={0} max={INCLINAISON_MAX} step={1} value={inclinaison} onChange={(e) => onPoser({ inclinaison: Number(e.target.value) })} data-gd-inclinaison /></label>
      <label className="gd-case"><input type="checkbox" checked={camera.projection === "globe"} onChange={(e) => onPoser({ globe: e.target.checked })} data-gd-globe />Carte sur le globe</label>
      <p className="gd-discret">Le globe se voit de loin ; de près, la carte redevient plane. La pose s'enregistre avec la vue.</p>
    </fieldset>
  );
}
