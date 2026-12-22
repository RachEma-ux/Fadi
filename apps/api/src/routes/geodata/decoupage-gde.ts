import { Router, type Request, type Response } from "express";
import { erreur, espacePersonnel, transaction } from "../../lib/geodata/acces.js";
import { decouperGDE } from "../../lib/geodata/decoupage-gde.js";
import { compterCoupes } from "../../lib/geodata/intersection-gde.js";
import { enregistrerZone, RefusDecoupage } from "../../lib/geodata/perimetre-gde.js";
import { newId } from "../../lib/ids.js";

import { etatsDeVersions } from "./cartes.js";

export const decoupageGdeRouter = Router();

async function executer(req: Request, res: Response, operation: "zone" | "calcul" | "lecture") {
  const auteur = req.user!.id;
  const espaceId = (await espacePersonnel(auteur)).id;
  try {
    const sortie = await transaction(async db => {
      await db.query("SET LOCAL statement_timeout = '30s'");
      if (operation === "zone") return enregistrerZone(db,newId("gdzone"),espaceId,auteur,req.body);
      const versionsPubliees = async (ids: string[]) => {
        const etats = await etatsDeVersions(espaceId,ids,db);
        return ids.every(id => etats.get(id)?.etat === "publiee");
      };
      const calcul = await decouperGDE(db,{ espaceId, cloisonId: auteur, versionsPubliees },req.body,operation === "lecture",() => res.destroyed);
      // Dit à l'écran quels objets ne sont gardés qu'en partie ; le résultat enregistré n'est pas modifié.
      return { ...calcul, coupes: await compterCoupes(db,calcul.resultat.projection,calcul.resultat.objets) };
    });
    res.status(operation === "zone" ? 201 : 200).json(sortie);
  } catch (e) {
    if (e instanceof RefusDecoupage) {
      if (e.message === "indisponible") return erreur(res,404,"indisponible","Découpage indisponible.");
      return erreur(res,422,e.message,"Découpage non évalué.",{ motif: e.message });
    }
    if (e && typeof e === "object" && "code" in e && e.code === "57014") {
      return erreur(res,503,"delai","Délai de calcul dépassé.");
    }
    throw e;
  }
}

decoupageGdeRouter.post("/decoupages/zones", (req,res) => executer(req,res,"zone"));
decoupageGdeRouter.post("/decoupages", (req,res) => executer(req,res,"calcul"));
decoupageGdeRouter.post("/decoupages/relire", (req,res) => executer(req,res,"lecture"));
