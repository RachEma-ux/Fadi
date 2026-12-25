// Les sources TypeScript du noyau sont résolues dans le travailleur de développement seulement.
import { tsImport } from "tsx/esm/api";

await tsImport("./planche-c5-emission.worker.ts", import.meta.url);
