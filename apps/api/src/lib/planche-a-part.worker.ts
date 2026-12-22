import { repondreAPart } from "./lecteur-a-part.js";
import { calculer, type DemandePlanche } from "./planche-calculs.js";

await repondreAPart((octets) => calculer(JSON.parse(octets.toString("utf8")) as DemandePlanche));
