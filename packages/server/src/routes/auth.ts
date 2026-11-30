import { Hono } from "hono";

const LOGIN_TIMEOUT_MS = 10 * 60 * 1000;
const MAX_PENDING_LOGINS = 256;

type PendingLogin = {
  pollToken: string;
  expiresAt: number;
  result?: { code: string } | { error: string };
};

const pendingLogins = new Map<string, PendingLogin>();

function findLogin(state: string) {
  const login = pendingLogins.get(state);
  if (login && Date.now() >= login.expiresAt) {
    pendingLogins.delete(state);
    return undefined;
  }
  return login;
}

const app = new Hono()
  .use("*", async (c, next) => {
    c.header("Cache-Control", "no-store");
    c.header("Referrer-Policy", "no-referrer");
    await next();
  })
  .post("/login", (c) => {
    if (c.req.header("Content-Type")?.split(";")[0]?.trim().toLowerCase() !== "application/json") {
      return c.json({ error: "Expected an application/json request." }, 415);
    }

    const now = Date.now();
    for (const [state, login] of pendingLogins) {
      if (now >= login.expiresAt) pendingLogins.delete(state);
    }
    if (pendingLogins.size >= MAX_PENDING_LOGINS) {
      return c.json({ error: "Too many sign-in attempts are open. Wait and try again." }, 429);
    }

    // Clerk receives the state through the browser. Only the CLI receives the polling token.
    const state = crypto.randomUUID();
    const pollToken = crypto.randomUUID();
    pendingLogins.set(state, { pollToken, expiresAt: now + LOGIN_TIMEOUT_MS });
    return c.json({ state, pollToken, expiresInMs: LOGIN_TIMEOUT_MS }, 201);
  })
  .get("/login/:state", (c) => {
    const state = c.req.param("state");
    const login = findLogin(state);
    if (!login || c.req.header("Authorization") !== "Bearer " + login.pollToken) {
      return c.json({ error: "This login attempt is unavailable. Run /login again." }, 404);
    }
    if (!login.result) return c.body(null, 202);

    pendingLogins.delete(state);
    if ("error" in login.result) return c.json(login.result, 400);
    return c.json(login.result);
  })
  .get("/callback", (c) => {
    const state = c.req.query("state");
    const login = state ? findLogin(state) : undefined;
    if (!login) {
      return c.text("This login attempt is unavailable. Return to PatchSpool and run /login again.", 410);
    }
    if (login.result) {
      return c.text("This sign-in was already processed. Return to PatchSpool.");
    }

    const error = c.req.query("error");
    const code = c.req.query("code");
    if (error) {
      login.result = { error: "Clerk declined or canceled sign-in. Run /login to retry." };
      return c.text("Sign-in was canceled or declined. Return to PatchSpool to retry.", 400);
    }
    if (!code) return c.text("Missing authorization code.", 400);

    login.result = { code };
    return c.text("Sign-in approved. You can close this tab and return to PatchSpool.");
  });

export default app;
