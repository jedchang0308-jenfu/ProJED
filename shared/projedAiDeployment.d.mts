export const PROJED_AI_PRODUCTION: Readonly<{origin:string;platformOrigin:string;platformSubject:string;platformEmail:string}>;
export function productionAiEnvironment(mode: string): {name:string;value:string}[];
