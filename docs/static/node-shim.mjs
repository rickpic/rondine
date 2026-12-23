// Rondine online — i pezzi di Node che nel browser non ci sono.
export class Worker { constructor() { throw new Error('Nella versione online le reti non si riallenano: sono già allenate sul mondo dimostrativo. Avvia Rondine sul Mac per riallenarle.'); } }
export function execFile() {}
export const parentPort = null, workerData = null;
