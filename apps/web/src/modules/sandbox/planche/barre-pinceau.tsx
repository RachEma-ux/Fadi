/**
 * Barre de l'outil « Pinceau de propriétés » (famille F16 BIM, lot 3, point 78 ; maquette
 * `analyses/familles/F16-BIM/maquettes/f16-lot-3-pinceau.png`) : nom et raccourci de l'outil, ce que porte l'objet
 * modèle, cases de ce qui est recopié (classe IFC et type, jeux de propriétés, code de classification (lot 4), balise).
 * Aucun panneau.
 */
import { entreeOutil, outilParId, type OptionsPinceau, type ResumeModelePinceau } from "@parcours/sandbox-planche-model";
import { t } from "../messages";
import { Pictogramme } from "../pictogrammes/Pictogramme";
import { afficherRaccourci, nomOutil } from "./outils-planche";

const CASES = ["classe", "jeux", "classification", "balise"] as const;

export function BarrePinceau({ modele, options, lecture, onOption }: { modele: ResumeModelePinceau | null; options: OptionsPinceau; lecture: boolean; onOption: (option: (typeof CASES)[number], coche: boolean) => void }) {
  const outil = entreeOutil("pinceau-proprietes");
  return (
    <div className="planche-options-outil planche-mur-barre planche-pinceau-barre" role="toolbar" aria-label={t("planche.pinceau.barre")} data-planche-options data-planche-pinceau-barre>
      <b className="planche-mur-nom">
        <Pictogramme picto={outil.pictogramme} /> <span translate="no">{`${nomOutil(outilParId("pinceau-proprietes")!)} (${afficherRaccourci(outil.raccourci ?? "")})`}</span>
      </b>
      <span className="planche-pinceau-modele" data-planche-pinceau-modele={modele ? modele.nom : ""}>
        {modele
          ? `${t("planche.pinceau.modele", { nom: modele.nom, classe: modele.type ? `${modele.classe} « ${modele.type} »` : modele.classe, jeux: String(modele.jeux), proprietes: String(modele.proprietes) })}${modele.codes.length > 0 ? ` · ${modele.codes.join(", ")}` : ""}`
          : t("planche.pinceau.sans-modele")}
      </span>
      <span>{t("planche.pinceau.recopier")}</span>
      {CASES.map((c) => (
        <label key={c} className="planche-pinceau-case">
          <input type="checkbox" checked={options[c]} disabled={lecture} onKeyDown={(e) => e.stopPropagation()} onChange={(e) => onOption(c, e.target.checked)} data-planche-pinceau-case={c} /> {t(`planche.pinceau.case.${c}`)}
        </label>
      ))}
    </div>
  );
}
