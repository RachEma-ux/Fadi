/**
 * SRC-173 · relief relié à une couche publiée, dans l'écran « Publication des versions ». Le responsable de publication
 * choisit le relief, écrit un motif et confirme ; rien n'est proposé d'après un titre ou une zone. Un lien dont une version
 * est retirée ou perd son droit est fermé par le serveur : l'écran dit pourquoi et propose d'en écrire un autre.
 */
import { useState } from "react";
import { effetDuLien, phraseLien, versionPerimee, type LienReliefAdministre, type ReliefReliable } from "../administration-versions-ops";
import { apiAdministration } from "../client";
import { GesteConfirme } from "./ConfirmationGeste";
import { IconeTabler } from "./IconeTabler";

export function ReliefRelie(p: {
  readonly version: string; readonly lien: LienReliefAdministre | null; readonly reliefs: readonly ReliefReliable[];
  readonly onFait: (avis: string) => void; readonly onPerimee: () => void;
}) {
  const [geste, setGeste] = useState<"relier" | "delier" | null>(null);
  const [choix, setChoix] = useState("");
  const { lien } = p;
  const enVigueur = lien !== null && !(lien.etat === "ferme" && lien.motif === "lien-retire");
  const envoyer = async (motif: string) => {
    try {
      if (geste === "relier") await apiAdministration.relierRelief(p.version, choix, motif);
      else await apiAdministration.delierRelief(p.version, motif);
    } catch (e) {
      if (!versionPerimee(e)) throw e;
      setGeste(null); p.onPerimee();
      return;
    }
    setGeste(null);
    p.onFait(geste === "relier" ? "Relief relié." : "Lien avec le relief retiré.");
  };
  return (
    <details className="gd-carte-couche" data-gd-relief-relie={lien?.etat ?? "aucun"}>
      <summary className="gd-jeu-sommaire">
        <span className="gd-jeu-chevron"><IconeTabler nom="chevron-right" /></span>
        <span className="gd-jeu-texte"><span className="gd-jeu-titre">Relief relié</span>
          <span className="gd-discret">{lien?.etat === "ouvert" ? <span translate="no">{lien.titre}</span> : lien ? "Lien fermé" : "Aucun"}</span></span>
      </summary>
      {phraseLien(lien).map((t) => <p key={t} className="gd-discret">{t}</p>)}
      {lien?.etat === "ferme" && lien.motifRetrait && <p>Motif écrit : <span translate="no">{lien.motifRetrait}</span></p>}
      {geste === null && <div className="gd-actions">
        <button type="button" disabled={!p.reliefs.length} onClick={() => { setChoix(""); setGeste("relier"); }} data-gd-relier>
          <IconeTabler nom="link" /> {enVigueur ? "Relier à un autre relief" : "Relier à un relief"}</button>
        {enVigueur && <button type="button" onClick={() => setGeste("delier")} data-gd-delier><IconeTabler nom="unlink" /> Retirer le lien</button>}
      </div>}
      {geste === null && !p.reliefs.length && <p className="gd-discret">Aucun relief publié ne peut être relié : il faut un fichier d’altitude local et le droit de calcul.</p>}
      {geste === "relier" && <label className="gd-champ">Relief à relier
        <select value={choix} autoFocus onChange={(e) => setChoix(e.target.value)} data-gd-choix-relief>
          <option value="">Choisir un relief publié</option>
          {p.reliefs.map((r) => <option key={r.id} value={r.id} translate="no">{[r.titre, r.libelle].filter(Boolean).join(", ")}</option>)}
        </select>
      </label>}
      {geste && (geste === "delier" || choix) && <GesteConfirme titre={geste === "relier" ? "Confirmer le lien" : "Confirmer le retrait du lien"} danger={geste === "delier"}
        effets={effetDuLien(geste, enVigueur)} envoyer={envoyer} onAbandon={() => setGeste(null)} />}
      {geste === "relier" && !choix && <div className="gd-actions"><button type="button" onClick={() => setGeste(null)}><IconeTabler nom="x" /> Ne rien changer</button></div>}
    </details>
  );
}
