import {
  createHash,
  createPrivateKey,
  createPublicKey,
  sign,
  verify,
  randomUUID,
} from "node:crypto";
export const LOCAL_AI_ISSUER = "urn:jenfu:dev023:local-workload:v1";
const hash = (v) => createHash("sha256").update(v).digest("base64url");
/** Local-only Ed25519 detached request proof. Private keys never leave their owner process. */
export function signLocalAiRequest({
  privateKey,
  subject,
  audience,
  method,
  url,
  body = "",
  now = Date.now(),
  nonce = randomUUID(),
}) {
  const u = new URL(url);
  if (
    u.protocol !== "http:" ||
    !["localhost", "127.0.0.1", "[::1]"].includes(u.hostname) ||
    u.origin !== audience
  )
    throw Error("local_workload_target_invalid");
  const payload = Buffer.from(
    JSON.stringify({
      iss: LOCAL_AI_ISSUER,
      sub: subject,
      aud: audience,
      iat: Math.floor(now / 1000),
      exp: Math.floor(now / 1000) + 30,
      jti: nonce,
      method,
      path: u.pathname,
      body: hash(body),
    }),
  ).toString("base64url");
  return (
    payload +
    "." +
    sign(null, Buffer.from(payload), createPrivateKey(privateKey)).toString(
      "base64url",
    )
  );
}
export function verifyLocalAiRequest({
  proof,
  publicKey,
  subject,
  audience,
  method,
  url,
  body = "",
  now = Date.now(),
}) {
  const u = new URL(url);
  if (
    u.protocol !== "http:" ||
    !["localhost", "127.0.0.1", "[::1]"].includes(u.hostname) ||
    u.origin !== audience
  )
    throw Error("local_workload_target_invalid");
  const [p, s, ...extra] = String(proof).split(".");
  if (
    extra.length ||
    !p ||
    !s ||
    !verify(
      null,
      Buffer.from(p),
      createPublicKey(publicKey),
      Buffer.from(s, "base64url"),
    )
  )
    throw Error("local_workload_invalid");
  const c = JSON.parse(Buffer.from(p, "base64url").toString("utf8"));
  const time = Math.floor(now / 1000);
  if (
    c.iss !== LOCAL_AI_ISSUER ||
    c.sub !== subject ||
    c.aud !== audience ||
    !Number.isSafeInteger(c.iat) ||
    !Number.isSafeInteger(c.exp) ||
    c.iat > time + 3 ||
    c.iat < time - 33 ||
    c.exp <= time ||
    c.exp - c.iat !== 30 ||
    typeof c.jti !== "string" ||
    c.jti.length < 20 ||
    c.method !== method ||
    c.path !== u.pathname ||
    c.body !== hash(body) ||
    u.search
  )
    throw Error("local_workload_invalid");
  return c;
}
