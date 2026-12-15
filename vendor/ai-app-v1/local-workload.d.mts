interface RequestProof {subject:string;audience:string;method:string;url:string;body?:string;now?:number}
export function signLocalAiRequest(input: RequestProof & {privateKey:string;nonce?:string}):string;
export function verifyLocalAiRequest(input: RequestProof & {proof:string;publicKey:string}):Record<string,unknown>;
