import { randomBytes } from "node:crypto";
import { FieldValue, getFirestore, Timestamp } from "firebase-admin/firestore";
import { HttpsError, onCall, onRequest, type CallableRequest } from "firebase-functions/https";
import * as logger from "firebase-functions/logger";
import { APP_URL, OWNER_UID, STRAVA_CLIENT_ID, STRAVA_CLIENT_SECRET } from "../lib/params";
import { readUpload, strengthFile, type StoredSet, type UploadStatus } from "./file";

/**
 * Sends the guided strength sessions to Strava. Write only: no activity is ever read
 * from Strava's API, whose agreement forbids passing its data to an AI (activities come
 * in through Claude's own Strava connector instead).
 */
const STRAVA = "https://www.strava.com";
const STATE_TTL_MS = 30 * 60_000;
/** A send older than this died on the way: it can be tried again. */
const STUCK_MS = 2 * 60_000;
const NOT_CONFIGURED = "L'application Strava n'est pas encore configurée (voir docs/strava.md)";

const secrets = STRAVA_CLIENT_SECRET ? [STRAVA_CLIENT_SECRET] : [];

function credentials() {
  const id = STRAVA_CLIENT_ID.value().trim();
  const secret = STRAVA_CLIENT_SECRET?.value().trim();
  return id && secret ? { id, secret } : null;
}

/** Tokens live outside users/{uid}: the rules let nobody read this collection, not even the app. */
const tokenRef = (uid: string) => getFirestore().collection("private").doc(`strava_${uid}`);
const activitiesRef = (uid: string) => getFirestore().collection("users").doc(uid).collection("activities");
/** What the app may know: connected or not. */
const connectionRef = (uid: string) => getFirestore().collection("users").doc(uid).collection("strava").doc("connection");

function requireOwner(req: CallableRequest): string {
  const owner = OWNER_UID.value();
  if (!owner || req.auth?.uid !== owner) throw new HttpsError("permission-denied", "Réservé au propriétaire");
  return owner;
}

interface TokenAnswer {
  access_token: string;
  refresh_token: string;
  /** Seconds since 1970. */
  expires_at: number;
}

async function requestToken(app: { id: string; secret: string }, body: Record<string, string>): Promise<TokenAnswer> {
  const res = await fetch(`${STRAVA}/oauth/token`, { method: "POST", body: new URLSearchParams({ client_id: app.id, client_secret: app.secret, ...body }) });
  if (!res.ok) throw new Error(`Strava refuse la connexion (${res.status})`);
  return (await res.json()) as TokenAnswer;
}

const storeToken = (uid: string, t: TokenAnswer) =>
  tokenRef(uid).set({ accessToken: t.access_token, refreshToken: t.refresh_token, expiresAt: Timestamp.fromMillis(t.expires_at * 1000), updatedAt: FieldValue.serverTimestamp() });

/** A valid access token. The refresh token can change every time, so the answer is stored at once. */
async function accessToken(uid: string, app: { id: string; secret: string }): Promise<string> {
  const saved = await tokenRef(uid).get();
  const refreshToken = saved.get("refreshToken") as string | undefined;
  if (!refreshToken) throw new HttpsError("failed-precondition", "Strava n'est pas connecté");
  if ((saved.get("expiresAt") as Timestamp).toMillis() > Date.now() + 5 * 60_000) return saved.get("accessToken") as string;
  const fresh = await requestToken(app, { grant_type: "refresh_token", refresh_token: refreshToken });
  await storeToken(uid, fresh);
  return fresh.access_token;
}

/** Returns Strava's consent page. */
export const stravaConnect = onCall({ secrets }, async (req) => {
  const uid = requireOwner(req);
  const app = credentials();
  if (!app) throw new HttpsError("failed-precondition", NOT_CONFIGURED);
  const state = randomBytes(16).toString("hex");
  await tokenRef(uid).set({ state, stateAt: FieldValue.serverTimestamp() }, { merge: true });
  const query = new URLSearchParams({
    client_id: app.id,
    redirect_uri: `${APP_URL.value()}/api/strava/callback`,
    response_type: "code",
    approval_prompt: "auto",
    scope: "activity:write",
    state,
  });
  return { url: `${STRAVA}/oauth/authorize?${query}` };
});

const page = (title: string, text: string, link: string) =>
  `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title>` +
  `<body style="font:17px -apple-system,system-ui,sans-serif;max-width:32rem;margin:3rem auto;padding:0 16px">` +
  `<h1 style="font-size:1.4rem">${title}</h1><p>${text}</p><p><a href="${link}">Revenir à l'app</a></p></body>`;

/** Where Strava sends you back after the consent. */
export const stravaCallback = onRequest({ secrets, cors: false }, async (req, res) => {
  const back = `${APP_URL.value()}/#sport/profil`;
  const uid = OWNER_UID.value();
  const app = credentials();
  const param = (name: string) => (typeof req.query[name] === "string" ? req.query[name] : "");
  if (!uid || !app || !param("code")) {
    res.status(400).send(page("Connexion annulée", "Strava n'a pas donné d'autorisation.", back));
    return;
  }
  const pending = await tokenRef(uid).get();
  const at = (pending.get("stateAt") as Timestamp | undefined)?.toMillis() ?? 0;
  if (!pending.get("state") || pending.get("state") !== param("state") || Date.now() - at > STATE_TTL_MS) {
    res.status(400).send(page("Lien expiré", "Relance la connexion depuis l'app.", back));
    return;
  }
  if (!param("scope").split(",").includes("activity:write")) {
    res.status(400).send(page("Il manque une autorisation", "Recommence en laissant cochée la case qui permet d'ajouter des activités.", back));
    return;
  }
  try {
    await storeToken(uid, await requestToken(app, { grant_type: "authorization_code", code: param("code") }));
    await connectionRef(uid).set({ connectedAt: FieldValue.serverTimestamp() });
    res.redirect(302, back);
  } catch (error) {
    logger.error("stravaCallback", { error: (error as Error).message });
    res.status(502).send(page("Strava a refusé", "Vérifie l'identifiant et le secret de l'application, puis recommence.", back));
  }
});

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Sends one session, then files it under its Strava id: the evening routine finds it
 * there and completes it instead of adding a second one. Never sent twice: a lock while
 * it runs, the upload's id kept to pick up where it stopped, and Strava's own check on
 * `external_id` as a last resort.
 */
export const stravaSend = onCall({ secrets, timeoutSeconds: 90 }, async (req) => {
  const uid = requireOwner(req);
  const id = typeof req.data?.id === "string" ? req.data.id : "";
  if (!/^app_\d+$/.test(id)) throw new HttpsError("invalid-argument", "Séance inconnue");
  const app = credentials();
  if (!app) throw new HttpsError("failed-precondition", NOT_CONFIGURED);
  const headers = { Authorization: `Bearer ${await accessToken(uid, app)}` };
  const ref = activitiesRef(uid).doc(id);

  const session = await getFirestore().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists || !snap.get("strength")) throw new HttpsError("not-found", "Séance introuvable");
    const lock = snap.get("strava") as { state?: string; at?: Timestamp } | undefined;
    if (lock?.state === "sending" && Date.now() - (lock.at?.toMillis() ?? 0) < STUCK_MS) throw new HttpsError("aborted", "Envoi déjà en cours");
    tx.update(ref, { "strava.state": "sending", "strava.at": Timestamp.now() });
    return snap.data()!;
  });

  const status = async (uploadId: string) => {
    const res = await fetch(`${STRAVA}/api/v3/uploads/${uploadId}`, { headers });
    if (!res.ok) throw new Error(`Strava répond ${res.status}`);
    return (await res.json()) as UploadStatus;
  };

  try {
    let uploadId = session.strava?.uploadId as string | undefined;
    let answer: UploadStatus;
    if (uploadId) answer = await status(uploadId);
    else {
      const file = strengthFile((session.date as Timestamp).toDate(), session.durationS as number, session.strength.sets as StoredSet[]);
      const form = new FormData();
      form.set("file", new Blob([JSON.stringify(file)], { type: "application/json" }), `${id}.json`);
      form.set("data_type", "json");
      form.set("sport_type", "WeightTraining");
      form.set("name", session.name as string);
      form.set("external_id", id);
      const res = await fetch(`${STRAVA}/api/v3/uploads`, { method: "POST", headers, body: form });
      answer = (await res.json().catch(() => ({}))) as UploadStatus;
      if (!res.ok && !answer.error) throw new Error(`Strava répond ${res.status}`);
      uploadId = answer.id_str ?? (answer.id ? String(answer.id) : undefined);
      if (uploadId) await ref.update({ "strava.uploadId": uploadId });
    }

    let result = readUpload(answer);
    for (let i = 0; i < 25 && result.state === "pending" && uploadId; i++) {
      await wait(1500);
      result = readUpload(await status(uploadId));
    }
    if (result.state === "pending") throw new Error("Strava traite encore la séance. Réessaie dans une minute.");
    if (result.state === "failed") {
      // That upload is over: the next try starts a new one.
      await ref.update({ "strava.uploadId": FieldValue.delete() });
      throw new Error(result.error);
    }

    const next = activitiesRef(uid).doc(`strava_${result.activityId}`);
    // Read again: how it felt may have been typed while it was being sent.
    const { strava: _strava, ...data } = (await ref.get()).data() ?? session;
    const batch = getFirestore().batch();
    batch.set(next, { ...data, source: "strava", sentAt: FieldValue.serverTimestamp() }, { merge: true });
    batch.delete(ref);
    await batch.commit();
    logger.info("stravaSend", { id, activityId: result.activityId });
    return { id: next.id };
  } catch (error) {
    const message = (error as Error).message.slice(0, 300);
    await ref.update({ "strava.state": "error", "strava.error": message }).catch(() => {});
    logger.error("stravaSend", { id, error: message });
    throw new HttpsError("internal", message);
  }
});
