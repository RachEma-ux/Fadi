/**
 * Boîtes de dialogue de l'espace de travail : gestionnaire « Outils », palette (Ctrl+K), import DXF, feuille.
 * Accessibilité (I.5-02) : le focus est piégé dans la boîte ouverte (Tab / Maj+Tab bouclent, un focus sorti y revient),
 * Échap la ferme même si le focus s'est perdu, et le focus revient à l'élément d'origine à la fermeture.
 */
import type { StudioCommand, StudioDocument, StudioDxfResultat, StudioIfcResultat, StudioSheetTitleBlock } from "@parcours/atelier-model";
import type { EntreeCatalogue } from "../planche2d/catalogue";
import { GestionnaireOutils, PaletteCommandes } from "../planche2d/CatalogueOutils";
import { PanneauFeuille } from "../feuille/PanneauFeuille";
import { DialogueImportDxf } from "../import/DialogueImportDxf";
import { DialogueImportIfc } from "../import/DialogueImportIfc";
import { PanneauModelesExternes } from "../echanges/PanneauModelesExternes";
import { PanneauDossier } from "../dossier/PanneauDossier";
import { PanneauEchanges } from "../echanges/PanneauEchanges";
import { DialogueApprobation } from "../publication/DialogueApprobation";
import { DialogueFusion } from "../fusion/DialogueFusion";
import { DialogueEnregistrerConsole } from "../console/DialogueEnregistrerConsole";
import { DialogueIllustration, type DialogueIllustrationProps } from "../illustration/DialogueIllustration";
import { PanneauAgents } from "../illustration/PanneauAgents";
import { DialogueGraphismes } from "../graphismes/DialogueGraphismes";
import { DialogueSystemeProjet } from "../graphismes/DialogueSystemeProjet";
import { DialogueBlocs } from "../blocs/DialogueBlocs";
import { DialogueContraintes } from "../blocs/DialogueContraintes";
import { DialogueImportPlanche } from "../import/DialogueImportPlanche";
import { DialogueMajPlanche, MajPlanche } from "../import/MajPlanche";
import type { PlancheAMettreAJour } from "../import/maj-planche-client";
import type { ImportPret } from "../import/planche-client";
import type { Cible } from "../console/transfert";
import { usePiegeFocus } from "./usePiegeFocus";
import type { RaisonIndisponible } from "./droits";

const AIDE_IMPORT_VARIANTE = "Une copie datée de la Planche entre dans cette variante et sert aux cartes 01 à 04. Les membres du projet la verront. La Planche n’est jamais modifiée. Rien n’est enregistré avant « Enregistrer ».";

export type DialogueStudio = "outils" | "palette" | "feuille" | "import-dxf" | "import-ifc" | "import-planche" | "maj-planche" | "modeles-externes" | "dossier" | "echanges" | "enregistrer-console" | "illustration" | "agents" | "graphismes" | "systeme-projet" | "approbation" | "blocs" | "contraintes" | "fusion" | "annulation-fusion" | null;

export interface PropsDialoguesStudio {
  dialogue: DialogueStudio;
  surFermer: () => void;
  disponible: (e: EntreeCatalogue) => boolean;
  /** Raison d'une entrée non lançable (droit réel, révision, enregistrement, contexte), `variante/droits.ts`. */
  raison?: (e: EntreeCatalogue) => RaisonIndisponible | null;
  surExecuter: (e: EntreeCatalogue) => void;
  drawing: StudioDocument;
  modifiable: boolean;
  /** Ajout de l'import au brouillon ; faux si le lot est refusé. */
  surImporter: (cs: StudioCommand[], r: StudioDxfResultat) => boolean;
  /** Ajout d'un import IFC (lot F3) au brouillon ; faux si le lot est refusé. */
  surImporterIfc?: (cs: StudioCommand[], r: StudioIfcResultat) => boolean;
  /** Copie d'une Planche (IP-1b) ajoutée au brouillon ; faux si le lot est refusé. */
  surImporterPlanche?: (cs: StudioCommand[], r: ImportPret) => boolean;
  /** Mise à jour depuis la Planche (IP-2) : Planches plus récentes que leur copie, celle à ouvrir, relecture après écriture. */
  majPlanche?: { planches: readonly PlancheAMettreAJour[]; id: string | null; variante: string; surEcrite: (variantId: string, aComparer?: string) => void | Promise<void> };
  /** Droit d'écriture du serveur sur la variante affichée (modèles externes) ; faux sur une révision historique. */
  ecritureServeur?: boolean;
  /** Révision affichée (la feuille la compose, jamais le brouillon). */
  revision: StudioDocument;
  brouillonNonEnregistre: boolean;
  /** Cartouche prérempli, calculé à l'ouverture de la feuille. */
  cartouche: () => StudioSheetTitleBlock;
  /** Étage montré par le plan : la boîte « Feuille » s'ouvre dessus. */
  etageDuPlan?: string | null;
  /** Feuilles composées et dossier (E.3) : étude, variante et révision affichée. */
  portee: { projectId: string; studyId: string; variantId: string; revisionId: string };
  /** Console (aucun projet) : « Enregistrer dans un projet » crée une étude avec ces commandes, puis `surEnregistre`. */
  enregistrementConsole?: { commandes: readonly StudioCommand[]; surEnregistre: (c: Cible) => void };
  /** Lot F : rendu du modèle capturé par la vue 3D pour la boîte « Illustration depuis la vue ». */
  captureIllustration?: DialogueIllustrationProps["capture"];
  /** Graphismes et système de projet (EX-055, EX-023) : commandes ajoutées au brouillon ; faux si le lot est refusé. */
  surAppliquer?: (cs: StudioCommand[]) => boolean;
  /** Calque actif (graphisme créé) et sélection de la planche (graphismes cochés). */
  calqueActif?: string;
  selection?: readonly string[];
  /** Fusion de variantes (lot W3-D) : une révision a été écrite dans la variante affichée (fusion ou annulation). */
  surFusionEcrite?: () => void;
}

export function DialoguesStudio({ dialogue, surFermer, disponible, raison, surExecuter, drawing, etageDuPlan, modifiable, surImporter, surImporterIfc, surImporterPlanche, majPlanche, ecritureServeur = false, revision, brouillonNonEnregistre, cartouche, portee, enregistrementConsole, captureIllustration = null, surAppliquer, calqueActif, selection = [], surFusionEcrite }: PropsDialoguesStudio) {
  const { zone, tabulation } = usePiegeFocus(dialogue, surFermer);
  return <div ref={zone} onKeyDown={tabulation} data-studio-dialogues={dialogue ?? undefined}>
    {dialogue === "outils" && <GestionnaireOutils disponible={disponible} raison={raison} surExecuter={surExecuter} surFermer={surFermer} />}
    {dialogue === "palette" && <PaletteCommandes disponible={disponible} raison={raison} surExecuter={surExecuter} surFermer={surFermer} />}
    {dialogue === "import-dxf" && <DialogueImportDxf doc={drawing} modifiable={modifiable} surFermer={surFermer} surAjouter={surImporter} />}
    {dialogue === "import-ifc" && <DialogueImportIfc doc={drawing} modifiable={modifiable} surFermer={surFermer} surAjouter={surImporterIfc ?? (() => false)} />}
    {dialogue === "import-planche" && <DialogueImportPlanche doc={drawing} modifiable={modifiable} surFermer={surFermer} action="Ajouter à la variante" aide={AIDE_IMPORT_VARIANTE}
      {...(majPlanche ? { misesAJour: majPlanche.planches, miseAJour: (id: string) => <MajPlanche key={id} variante={majPlanche.variante} portee={portee} plancheId={id} brouillonNonEnregistre={brouillonNonEnregistre} surEcrite={majPlanche.surEcrite} /> } : {})}
      surAjouter={(cs, r) => (surImporterPlanche?.(cs, r) ? null : "Ajout refusé par le modèle : le brouillon est inchangé.")} />}
    {dialogue === "maj-planche" && majPlanche?.id && <DialogueMajPlanche variante={majPlanche.variante} portee={portee} plancheId={majPlanche.id} interrompu={majPlanche.planches.some((p) => p.id === majPlanche.id && p.interrompu)} brouillonNonEnregistre={brouillonNonEnregistre} surEcrite={majPlanche.surEcrite} surFermer={surFermer} />}
    {dialogue === "modeles-externes" && <PanneauModelesExternes {...portee} brouillon={drawing} modifiable={modifiable} ecriture={ecritureServeur} brouillonNonEnregistre={brouillonNonEnregistre}
      surFermer={surFermer} surAjouter={surImporterIfc ?? (() => false)} />}
    {dialogue === "feuille" && <PanneauFeuille doc={revision} etageDuPlan={etageDuPlan} revisionId={portee.revisionId} brouillonNonEnregistre={brouillonNonEnregistre} surFermer={surFermer} cartouche={cartouche()} />}
    {dialogue === "dossier" && <PanneauDossier {...portee} revision={revision} brouillonNonEnregistre={brouillonNonEnregistre} surFermer={surFermer} />}
    {dialogue === "echanges" && <PanneauEchanges surFermer={surFermer} />}
    {dialogue === "approbation" && <DialogueApprobation projectId={portee.projectId} studyId={portee.studyId} surFermer={surFermer} />}
    {(dialogue === "fusion" || dialogue === "annulation-fusion") && <DialogueFusion projectId={portee.projectId} studyId={portee.studyId} variantId={portee.variantId} mode={dialogue === "fusion" ? "fusion" : "annulation"}
      brouillonNonEnregistre={brouillonNonEnregistre} surFermer={surFermer} surEcrite={surFusionEcrite ?? (() => window.location.reload())} />}
    {dialogue === "illustration" && <DialogueIllustration projectId={portee.projectId} studyId={portee.studyId} variantId={portee.variantId} capture={captureIllustration} modifiable={ecritureServeur} surFermer={surFermer} />}
    {dialogue === "agents" && <PanneauAgents projectId={portee.projectId} surFermer={surFermer} />}
    {dialogue === "enregistrer-console" && enregistrementConsole && <DialogueEnregistrerConsole commandes={enregistrementConsole.commandes} surFermer={surFermer} surEnregistre={enregistrementConsole.surEnregistre} />}
    {dialogue === "graphismes" && <DialogueGraphismes doc={drawing} modifiable={modifiable && !!surAppliquer} layerId={calqueActif} coches={selection.filter((id) => drawing.graphismes?.some((g) => g.id === id))} surAppliquer={surAppliquer ?? (() => false)} surFermer={surFermer} />}
    {dialogue === "blocs" && <DialogueBlocs doc={drawing} modifiable={modifiable && !!surAppliquer} layerId={calqueActif} selection={selection} surAppliquer={surAppliquer ?? (() => false)} surFermer={surFermer} />}
    {dialogue === "contraintes" && <DialogueContraintes doc={drawing} modifiable={modifiable && !!surAppliquer} selection={selection} surAppliquer={surAppliquer ?? (() => false)} surFermer={surFermer} />}
    {dialogue === "systeme-projet" && <DialogueSystemeProjet doc={drawing} modifiable={modifiable && !!surAppliquer} surAppliquer={surAppliquer ?? (() => false)} surFermer={surFermer} />}
  </div>;
}
