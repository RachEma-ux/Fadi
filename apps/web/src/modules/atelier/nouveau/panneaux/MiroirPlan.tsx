/**
 * Outil Miroir en vue 3D (X-071) : symétrie par un plan horizontal ou incliné. Le miroir par un plan vertical reste celui du
 * plan, en deux points. L'aperçu est dans la vue ; rien n'est écrit avant « Symétriser ».
 */
import { accord, CLASSES, type Commande, type ModeleAtelier } from "@parcours/atelier-model";
import { LANGUE } from "../../../../lib/i18n";
import { IconeAtelier } from "../../icones/Icone";
import { etatUi, type EtatUi, type SaisieMiroirPlan } from "../etat-ui";
import { lectureMiroir } from "../miroir-plan";
import { ecrireNombre, nomObjet } from "./modification/modele";
import "./modification/modification.css";

/** Au-delà, la liste ne se lit plus : le reste est compté. */
const REFUS_MONTRES = 8;

export function MiroirPlan({ etat, ui, readOnly, onCommandes }: { etat: ModeleAtelier; ui: EtatUi; readOnly: boolean; onCommandes: (commandes: Commande[], label: string) => void }) {
  const s = ui.miroirPlan;
  const maj = (p: Partial<SaisieMiroirPlan>) => etatUi.set((u) => ({ miroirPlan: { ...u.miroirPlan, ...p } }));
  const quitter = () => etatUi.choisirOutil("selection");
  const objets = ui.selection.filter((id) => etat.objets[id]);
  const lecture = lectureMiroir(etat, ui.selection, s);
  const refus = lecture.plan ? lecture.bilan.refus : [];
  const nombre = lecture.plan ? lecture.bilan.images.length : 0;
  const commande = lecture.plan ? lecture.commande : null;
  return (
    <section className="inspecteur inspecteur-miroir-plan" aria-label="Miroir par un plan" data-miroir-plan>
      <header className="inspecteur-tete"><h3>Miroir par un plan</h3></header>
      <form className="modifier-objet miroir-plan" onSubmit={(e) => {
        e.preventDefault();
        if (!commande || readOnly) return;
        onCommandes([commande], s.copie ? "Miroir par un plan (copie)" : "Miroir par un plan");
        quitter();
      }}>
        <p className="modif-aide">{objets.length ? accord(objets.length, "objet sélectionné", "objets sélectionnés") : "Sélectionnez d'abord des objets dans la vue 3D."}</p>
        <fieldset>
          <legend>Plan de symétrie</legend>
          <label className="modif-coche"><input type="radio" name="miroir-plan" checked={s.type === "horizontal"} onChange={() => maj({ type: "horizontal" })} /><span>Horizontal<small>À une altitude</small></span></label>
          <label className="modif-coche"><input type="radio" name="miroir-plan" checked={s.type === "points"} onChange={() => maj({ type: "points" })} /><span>Incliné<small>Par trois points cliqués dans la vue 3D</small></span></label>
        </fieldset>
        {s.type === "horizontal" ? (
          <div className={`modif-champ${lecture.plan ? " est-change" : lecture.refus ? " est-refuse" : ""}`}>
            <label htmlFor="miroir-altitude">Altitude du plan, dans le projet</label>
            <span className="modif-case">
              <input id="miroir-altitude" inputMode="text" autoComplete="off" value={s.altitude} aria-describedby="miroir-altitude-aide" aria-invalid={!lecture.plan && !!lecture.refus} onChange={(e) => maj({ altitude: e.target.value })} />
              <span className="modif-unite">m</span>
            </span>
            <p className="modif-aide" id="miroir-altitude-aide">Ou cliquez une face horizontale pour prendre son altitude.</p>
          </div>
        ) : (
          <div data-miroir-points={s.points.length}>
            <ol className="modif-noms">{s.points.map((q, i) => <li key={i} translate="no">{q.map((v) => ecrireNombre(v)).join(" ; ")} m</li>)}</ol>
            <p className="modif-aide">{s.points.length < 3 ? ["Cliquez le premier point dans la vue 3D.", "Cliquez le deuxième point.", "Cliquez le troisième point."][s.points.length] : "Un nouveau clic recommence par le premier point."}</p>
          </div>
        )}
        {!lecture.plan && lecture.refus && <p className="modif-refus" role="alert"><IconeAtelier nom="alerte" taille={15} /><span>{lecture.refus}</span></p>}
        <label className="modif-coche"><input type="checkbox" checked={s.copie} onChange={(e) => maj({ copie: e.target.checked })} /><span>Garder l'original</span></label>
        {refus.length > 0 && (
          <div className="modif-alerte" role="status" data-miroir-refus={refus.length}>
            <p className="modif-alerte-titre"><IconeAtelier nom="alerte" /><span>{accord(refus.length, "objet ne peut pas suivre", "objets ne peuvent pas suivre")}</span></p>
            {refus.slice(0, REFUS_MONTRES).map(({ id, raison }) => {
              const o = etat.objets[id]!;
              const nom = nomObjet(o);
              return <p key={id}>{typeof nom === "string" ? <span>{nom}</span> : <><span>{CLASSES[o.classe].libelle}</span> <span translate="no">{LANGUE === "en" ? `“${nom.donnee}”` : `« ${nom.donnee} »`}</span></>}. <span>{raison}</span></p>;
            })}
            {refus.length > REFUS_MONTRES && <p>{accord(refus.length - REFUS_MONTRES, "autre objet", "autres objets")}</p>}
            <p>{refus.length === 1 ? "Il ne change pas." : "Ils ne changent pas."}</p>
          </div>
        )}
        <div className="modif-boutons">
          <button type="submit" className="est-principal" disabled={!commande || readOnly}>{lecture.plan ? `Symétriser ${accord(nombre, "objet")}` : "Symétriser"}</button>
          <button type="button" data-contexte="formulaire" onClick={quitter}>Annuler</button>
        </div>
      </form>
    </section>
  );
}
