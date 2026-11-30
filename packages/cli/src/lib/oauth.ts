import open from "open";
import { saveAuth } from "./auth";
import { getErrorMessage } from "./http-errors";

const POLL_INTERVAL_MS = 1_000;
const REQUEST_TIMEOUT_MS = 20_000;

function toBase64Url(input: Uint8Array) {
  return Buffer.from(input).toString("base64url");
}

async function createPkceChallenge(verifier: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  return toBase64Url(new Uint8Array(digest));
}

export async function performLogin() {
  const clerkFrontendApi = process.env.CLERK_FRONTEND_API;
  const clientId = process.env.CLERK_OAUTH_CLIENT_ID;
  const apiUrl = process.env.API_URL?.replace(/\/+$/, "") || "http://localhost:3000";

  if (!clerkFrontendApi) throw new Error("CLERK_FRONTEND_API not set");
  if (!clientId) throw new Error("CLERK_OAUTH_CLIENT_ID not set");

  const redirectUri = apiUrl + "/auth/callback";
  const authorizeUrl = new URL("/oauth/authorize", clerkFrontendApi);
  const tokenUrl = new URL("/oauth/token", clerkFrontendApi);
  const codeVerifier = toBase64Url(crypto.getRandomValues(new Uint8Array(32)));
  const codeChallenge = await createPkceChallenge(codeVerifier);

  const start = await fetch(apiUrl + "/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: "{}",
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (!start.ok) throw new Error(await getErrorMessage(start));

  const { state, pollToken, expiresInMs } = await start.json() as {
    state: string;
    pollToken: string;
    expiresInMs: number;
  };
  const deadline = Date.now() + expiresInMs;

  authorizeUrl.search = new URLSearchParams({
    response_type: "code",
    client_id: clientId,
    redirect_uri: redirectUri,
    scope: "openid email profile",
    state,
    prompt: "login",
    code_challenge: codeChallenge,
    code_challenge_method: "S256",
  }).toString();

  await open(authorizeUrl.toString());

  while (Date.now() < deadline) {
    const status = await fetch(apiUrl + "/auth/login/" + encodeURIComponent(state), {
      headers: { Authorization: "Bearer " + pollToken },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (status.status === 202) {
      await Bun.sleep(POLL_INTERVAL_MS);
      continue;
    }

    if (!status.ok) throw new Error(await getErrorMessage(status));

    const { code } = await status.json() as { code: string };
    const tokenResponse = await fetch(tokenUrl, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      body: new URLSearchParams({
        grant_type: "authorization_code",
        code,
        redirect_uri: redirectUri,
        client_id: clientId,
        code_verifier: codeVerifier,
      }),
    });

    if (!tokenResponse.ok) {
      throw new Error("Clerk could not complete sign-in (HTTP " + tokenResponse.status + "). Run /login to retry.");
    }

    const data = await tokenResponse.json() as { access_token?: string };
    if (typeof data.access_token !== "string" || !data.access_token) {
      throw new Error("Clerk did not return an access token. Run /login to retry.");
    }

    saveAuth({ token: data.access_token });
    return { token: data.access_token };
  }

  throw new Error("Login expired. Run /login again and keep PatchSpool open until you finish.");
}
