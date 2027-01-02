// Invented secrets of every kind that the redaction knows, and texts that hold them. The key and
// token shapes are built at run time, so no file holds something that looks like a real credential.
const b64 = (s: string): string => Buffer.from(s).toString("base64url");

const accessKey = "AKIA" + "INVENTED00000001";
const secretKey = "Zz9/".repeat(10);
const jwt = [b64('{"alg":"none"}'), b64('{"sub":"nobody","n":1}'), b64("invented signature")].join(".");
const pem = ["-----BEGIN RSA PRIVATE KEY-----", "QUJD".repeat(16), "REVG".repeat(16), "-----END RSA PRIVATE KEY-----"].join("\n");
const KEYS = ["token", "client_secret", "password", "passwd", "api_key", "api-key", "Authorization", "cookie", "credentials", "private_key", "session_id"];
const keyed = Object.fromEntries(KEYS.map((k, i) => [k, `invented-value-${i}`]));

const github = ["ghp", "INVENTED0".repeat(4)].join("_");
const apiKey = ["sk", "invented", "Ab12".repeat(8)].join("-");
const slack = ["xoxb", "000000000000", "INVENTED"].join("-");

/** `kind` is the text of the mask. */
export const SECRETS: { kind: string; value: string }[] = [
  { kind: "aws access key id", value: accessKey },
  { kind: "aws secret key", value: secretKey },
  { kind: "authorization header", value: "Basic aW52ZW50ZWQ6bm9uZQ==" },
  { kind: "cookie header", value: "sid=invented-cookie; theme=dark" },
  { kind: "bearer token", value: "inventedbearer0123456789" },
  { kind: "jwt", value: jwt },
  { kind: "private key", value: pem },
  { kind: "github token", value: github },
  { kind: "api key", value: apiKey },
  { kind: "slack token", value: slack },
  { kind: "url user info", value: "demo:invented-pass" },
  ...Object.values(keyed).map((value) => ({ kind: "secret value", value })),
];

export const SECRET_TEXTS: string[] = [
  `[default]\naws_access_key_id = ${accessKey}\naws_secret_access_key = ${secretKey}\n`,
  "> GET / HTTP/1.1\n> Authorization: Basic aW52ZW50ZWQ6bm9uZQ==\n> Cookie: sid=invented-cookie; theme=dark\n",
  `curl with Bearer inventedbearer0123456789 and ${jwt} sent`,
  `the key:\n${pem}\nend`,
  `gh used ${github}, then ${apiKey} and "${slack}".`,
  "clone https://demo:invented-pass@example.test/repo",
  JSON.stringify({ ...keyed, harmless: "this value stays visible" }),
];
