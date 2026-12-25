/** Section « Contexte » de la vue 3D (PLA-110) : par thème, ce qui est posé et, pour chaque objet qui ne l'est pas, pourquoi. */
import type { ThemeContexte } from "@parcours/geodata-model";
import { IconeTabler } from "../IconeTabler";
import type { LectureContexte, ThemePrepare } from "./contexte-source";
import { COULEURS_CONTEXTE } from "./surface-3d";
import { contexteTroisD as m, modeTroisD } from "./messages";

export function ContexteTroisD({ lecture, masques, basculer, relire }: {
  readonly lecture: LectureContexte | null; readonly masques: ReadonlySet<ThemeContexte>;
  /** `null` : la vue 3D n'est pas ouverte, il n'y a rien à montrer ou à masquer. */
  readonly basculer: ((theme: ThemeContexte) => void) | null; readonly relire: () => void;
}) {
  return <section aria-label={m.titre} className="gd-source-relief-legende" data-gd-source-contexte={lecture?.etat ?? "mns"}>
    <h4>{m.titre}</h4>
    {!lecture ? <p className="gd-discret">{m.mns}</p>
      : lecture.etat === "lecture" ? <p role="status">{m.lecture}</p>
      : lecture.etat === "erreur" ? <div role="alert" className="gd-alerte"><p>{m.erreur}</p>
        <button type="button" onClick={relire}><IconeTabler nom="rotate-clockwise" /> {modeTroisD.reessayer}</button></div>
      : lecture.etat === "pret" ? <>
        {!lecture.contexte.themes.length && <p className="gd-discret">{m.aucun}</p>}
        {lecture.contexte.themes.map((t) => <Theme key={t.theme ?? ""} theme={t} masque={t.theme !== null && masques.has(t.theme)} basculer={basculer} />)}
        {lecture.contexte.tronque && <p className="gd-alerte">{m.tronque}</p>}
      </> : null}
  </section>;
}

function Theme({ theme: t, masque, basculer }: { readonly theme: ThemePrepare; readonly masque: boolean; readonly basculer: ((theme: ThemeContexte) => void) | null }) {
  const { theme } = t, nom = theme ? m.themes[theme] : m.themeInconnu;
  return <div className="gd-source-contexte-theme" data-gd-source-contexte-theme={theme ?? "inconnu"}>
    {theme && basculer && t.poses.length > 0
      ? <label><input type="checkbox" checked={!masque} onChange={() => basculer(theme)} />
        <i aria-hidden="true" style={{ background: COULEURS_CONTEXTE[theme] }} /><strong>{nom}</strong></label>
      : <strong>{nom}</strong>}
    <ul className="gd-liste">
      {t.poses.map((o, i) => <li key={`p${i}`} data-gd-source-contexte-pose><span translate="no">{o.code}</span>
        {o.sansHauteur > 0 && <>{" : "}<span>{o.sansHauteur === 1 ? m.unSansHauteur : `${o.sansHauteur} volumes sans hauteur relevée : non évalués, non élevés.`}</span></>}
        {" "}<small className="gd-discret" translate="no">{o.attribution}, {o.licence}</small></li>)}
      {t.refus.map((o, i) => <li key={`r${i}`} data-gd-source-contexte-refus><span translate="no">{o.code}</span>{" : "}<span>{o.motif}</span></li>)}
    </ul>
  </div>;
}
