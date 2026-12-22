/**
 * Extension « Fabrication » (F22, lot 1 ; maquettes `analyses/familles/F22-Fabrication/maquettes/f22-lot1a-mettre-a-plat.png`
 * et `f22-lot1b-exporter.png`, point 29 validé le 29.11.2026) : rubrique « Découpe » de l'Info entité d'un gabarit et
 * fenêtre « Exporter le gabarit ». Aucun nouveau panneau.
 */
import { ChampNombre } from "./champ-nombre";
import { useEffect, useMemo, useRef, useState } from "react";
import { CLASSES_DECOUPE, COULEURS_DECOUPE_DEFAUT, EPAISSEUR_TRAIT_DEFAUT, type ClasseDecoupe, type FormatGabarit, type Id, type Modele, type OptionsExportGabarit, comptesGabarit, nomFichierGabarit, plisGabarit, relireApercuPatron, tailleGabarit } from "@parcours/sandbox-planche-model";
import { t, tn, type CleMessage } from "../messages";
import { SectionInfo } from "./section-info";
import { PanneauPatronComplet, type CommandesEditionPatron } from "./panneau-patron-complet";

const nombreFr = (v: number, separateur: "." | ","): string => {
  const s = String(Math.round(v * 1000) / 1000);
  return separateur === "," ? s.replace(".", ",") : s;
};

const pastille = (couleur: string) => <i className="planche-fab-pastille" style={{ background: couleur }} aria-hidden="true" />;

/** Rubrique « Découpe » de l'Info entité d'un gabarit : nombre de contours par classe, puis « Exporter le gabarit… ». */
export function SectionDecoupe({ modele, definition, separateur, onExporter, commandesPatron }: { modele: Modele; definition: Id; separateur: "." | ","; onExporter: () => void; commandesPatron?: CommandesEditionPatron }) {
  const patron = useMemo(()=>relireApercuPatron(modele,definition),[modele,definition]);
  const { classes, poches } = comptesGabarit(modele, definition);
  const plis = plisGabarit(modele, definition).length;
  const mm = (m: number) => `${nombreFr(m * 1000, separateur)} mm`;
  const ligne = (classe: ClasseDecoupe, libelle: string, nombre: number, cle?: string) => (
    <div className="planche-fab-ligne" key={cle ?? classe} data-planche-decoupe-classe={classe}>
      <span>
        {pastille(COULEURS_DECOUPE_DEFAUT[classe])}
        {libelle}
      </span>
      <b>{nombre}</b>
    </div>
  );
  // Poches groupées par profondeur (une ligne par profondeur).
  const parProfondeur = new Map<string, number>();
  for (const p of poches) {
    const k = p === null ? "" : mm(p);
    parProfondeur.set(k, (parProfondeur.get(k) ?? 0) + 1);
  }
  return (
    <SectionInfo nom="decoupe" titre={t("planche.fabrication.info.titre")} resultat={`${definition}|${commandesPatron?.focusLanguette ?? ""}`} resume={tn("planche.info.resume.contours", classes.exterieure + classes.interieure + poches.length + classes.gravure)}>
      <dd className="planche-fab-section" data-planche-decoupe>
        <p className="inspecteur-aide">{t("planche.fabrication.info.aide")}</p>
        {ligne("exterieure", t("planche.fabrication.info.exterieure"), classes.exterieure)}
        {ligne("interieure", t("planche.fabrication.info.interieure"), classes.interieure)}
        {parProfondeur.size === 0
          ? ligne("poche", t("planche.fabrication.info.poche-sans"), 0)
          : [...parProfondeur].map(([k, n]) => ligne("poche", k ? t("planche.fabrication.info.poche", { profondeur: k }) : t("planche.fabrication.info.poche-sans"), n, `poche-${k}`))}
        {ligne("gravure", t("planche.fabrication.info.gravure"), classes.gravure)}
        {plis>0&&<p data-planche-decoupe-plis={plis}>{t("planche.deplier.compte.plis",{nombre:String(plis)})}</p>}
        {patron&&<PanneauPatronComplet key={definition} patron={patron} separateur={separateur} {...(commandesPatron ? { commandes: commandesPatron } : {})} />}
        <button type="button" className="planche-fab-exporter" onClick={onExporter} data-planche-decoupe-exporter>
          {t("planche.fabrication.info.exporter")}
        </button>
      </dd>
    </SectionInfo>
  );
}

/** Fenêtre « Exporter le gabarit » : format, échelle 1:1 en mm, couleur par classe, épaisseur, option défonceuse. */
export function DialogueExporterGabarit({ modele, definition, chemin, nom, separateur, onExporter, onAnnuler }: { modele: Modele; definition: Id; chemin: readonly Id[]; nom: string; separateur: "." | ","; onExporter: (format: FormatGabarit, options: OptionsExportGabarit) => void; onAnnuler: () => void }) {
  const [format, setFormat] = useState<FormatGabarit>("svg");
  const [couleurs, setCouleurs] = useState<Record<ClasseDecoupe, string>>({ ...COULEURS_DECOUPE_DEFAUT });
  const [epaisseur, setEpaisseur] = useState(`${nombreFr(EPAISSEUR_TRAIT_DEFAUT, separateur)} mm`);
  const [defonceuse, setDefonceuse] = useState(false);
  const premier = useRef<HTMLButtonElement | null>(null);
  useEffect(() => premier.current?.focus(), []);
  const taille = tailleGabarit(modele, definition, chemin);
  const defonceuseIncompatible = taille?.defonceuseIncompatible ?? false;
  const reperesOmis = taille?.reperesCollageNonPlaces ?? 0;
  const fichier = nomFichierGabarit(nom, format);
  const ep = Number(epaisseur.replace(",", ".").replace(/\s*mm$/i, ""));
  return (
    <div className="planche-recherche-fond" onPointerDown={(e) => e.target === e.currentTarget && onAnnuler()}>
      <form
        className="planche-recherche planche-dialogue planche-fab-dialogue"
        role="dialog"
        aria-modal="true"
        aria-label={t("planche.fabrication.export.titre")}
        data-planche-exporter-gabarit
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.preventDefault();
            e.stopPropagation();
            onAnnuler();
          }
        }}
        onSubmit={(e) => {
          e.preventDefault();
          onExporter(format, { couleurs, epaisseur: Number.isFinite(ep) && ep > 0 ? ep : EPAISSEUR_TRAIT_DEFAUT, defonceuse: defonceuse && !defonceuseIncompatible });
        }}
      >
        <h3>{t("planche.fabrication.export.titre")}</h3>
        <div className="planche-fab-ligne">
          <span>{t("planche.fabrication.export.format")}</span>
          <span className="planche-fab-choix" role="radiogroup" aria-label={t("planche.fabrication.export.format")}>
            {(["svg", "dxf"] as const).map((f, i) => (
              <button key={f} ref={i === 0 ? premier : undefined} type="button" role="radio" aria-checked={format === f} className="planche-fab-case" onClick={() => setFormat(f)} data-planche-gabarit-format={f}>
                {f.toUpperCase()}
              </button>
            ))}
          </span>
        </div>
        <div className="planche-fab-ligne">
          <span>{t("planche.fabrication.export.echelle")}</span>
          <b>{t("planche.fabrication.export.echelle-valeur")}</b>
        </div>
        <div className="planche-fab-ligne">
          <span>{t("planche.fabrication.export.taille")}</span>
          <b data-planche-gabarit-taille>{taille ? t("planche.fabrication.export.taille-valeur", { largeur: nombreFr(taille.largeur, separateur), hauteur: nombreFr(taille.hauteur, separateur) }) : "—"}</b>
        </div>
        <h4 className="planche-fab-titre">{t("planche.fabrication.export.couleurs")}</h4>
        {CLASSES_DECOUPE.map((k) => (
          <label className="planche-fab-ligne" key={k}>
            <span>
              {pastille(couleurs[k])}
              {t(`planche.fabrication.classe.${k === "poche" ? "poche-court" : k}` as CleMessage)}
            </span>
            <input className="planche-fab-champ" value={couleurs[k]} spellCheck={false} onChange={(e) => setCouleurs({ ...couleurs, [k]: e.target.value })} data-planche-gabarit-couleur={k} />
          </label>
        ))}
        <label className="planche-fab-ligne">
          <span>{t("planche.fabrication.export.epaisseur")}</span>
          <ChampNombre className="planche-fab-champ" value={`${epaisseur}`} inputMode="decimal" onChange={(e) => setEpaisseur(e.target.value)} data-planche-gabarit-epaisseur />
        </label>
        <label className="planche-fab-option">
          <span>
            <input type="checkbox" checked={defonceuse && !defonceuseIncompatible} disabled={defonceuseIncompatible} onChange={(e) => setDefonceuse(e.target.checked)} data-planche-gabarit-defonceuse /> {t("planche.fabrication.export.defonceuse")}
          </span>
          <small className="inspecteur-aide">{t(defonceuseIncompatible ? "planche.fabrication.motif.pli-defonceuse" : "planche.fabrication.export.defonceuse-aide")}</small>
        </label>
        {reperesOmis > 0 && <p className="inspecteur-aide" data-planche-gabarit-reperes-omis>
          {t("planche.fabrication.export.reperes-omis", { nombre: String(reperesOmis) })}
        </p>}
        <p className="inspecteur-aide">{t("planche.fabrication.export.fichier", { fichier })}</p>
        <div className="planche-fab-actions">
          <button type="button" className="secondary" onClick={onAnnuler} data-planche-gabarit-annuler>
            {t("planche.fabrication.export.annuler")}
          </button>
          <button type="submit" data-planche-gabarit-exporter>
            {t("planche.fabrication.export.exporter")}
          </button>
        </div>
      </form>
    </div>
  );
}
