/// <reference lib="webworker" />
/**
 * Web Worker de l'extension « Scripts » (25 novembre 2026) : exécute **un** script personnel sur la copie du modèle
 * reçue, répond, et s'arrête (le client le termine ; un Worker neuf par exécution, donc rien ne survit d'un script au
 * suivant). Le script ne voit ni la page, ni le compte, ni le dessin enregistré.
 *
 * Sans réseau, par deux moyens indépendants :
 *  1. la politique de contenu servie avec ce fichier (`connect-src 'none'`, `script-src 'self' 'unsafe-eval'`,
 *     `apps/api/src/lib/sandbox-scripts-csp.ts`) : le navigateur refuse toute connexion et tout code d'ailleurs ;
 *  2. ci-dessous, les fonctions de réseau, de stockage et de chargement de code sont retirées avant de lancer le script
 *     (seul moyen en développement, où le fichier est servi sans cette politique).
 */
import { executerScript,simulerPropositionAgent,type DemandePropositionAgent, type Modele, type ResultatScript, type OptionsScript } from "@parcours/sandbox-planche-model";
import { RETIRES, fermerLecteurs, retirer } from "./isolement-worker";

export interface DemandeScript {
  readonly code: string;
  /** F23.4 : le script déclaré est relu en commandes natives, sans passage à Function. */
  readonly scriptAgent?: {readonly demande:DemandePropositionAgent;readonly version:number};

  readonly modele: Modele;
  readonly selection: readonly string[];
  readonly dans?: string;
  readonly lectureSchema?: OptionsScript["lectureSchema"];
  readonly macro?: boolean;
}
/** Réponse : le modèle n'est renvoyé que s'il a changé. */
export type ReponseScript = Omit<ResultatScript, "modele"> & { readonly modele: Modele | null };

const porte = self as unknown as { onmessage: ((e: MessageEvent<DemandeScript>) => void) | null; postMessage(m: ReponseScript): void };
const repondre = porte.postMessage.bind(self);

porte.onmessage = (e) => {
  porte.onmessage = null;
  const { code, modele, selection, dans, lectureSchema, macro } = e.data;
  for (const nom of RETIRES) retirer(nom);
  const agent=e.data.scriptAgent;
  if(agent){
    fermerLecteurs();
    const p=agent.demande?.script!==undefined?simulerPropositionAgent(modele,agent.version,agent.demande):null;
    if(!p?.ok){
      const motif=p&&!p.ok?p.raison:"invalide";
      repondre({journal:[],crees:[],modele:null,erreur:{cle:"execution",args:{motif},message:motif,ligne:null}});
      return;
    }
    repondre({journal:[],crees:p.bilan.crees,modele:p.modele,erreur:null});
    return;
  }
  // Les éditions personnelles restent dans cette copie ; elles ne sont pas exposées au SDK.
  const r = executerScript(code, modele, { selection, ...(dans !== undefined ? { dans } : {}), ...(lectureSchema ? { lectureSchema } : {}), ...(macro === true ? { macro: true } : {}), avantExecution: fermerLecteurs });
  repondre({ journal: r.journal, crees: r.crees, erreur: r.erreur, modele: r.modele === modele ? null : r.modele });
};
