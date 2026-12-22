// Les sources TypeScript sont résolues dans le lecteur de développement seulement.
import { tsImport } from "tsx/esm/api";

await tsImport("./atelier-lectures.worker.ts", import.meta.url);
