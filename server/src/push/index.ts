import webpush from 'web-push';
import { config } from '../config.js';
import { getDb } from '../db/index.js';

let publicKey = config.vapidPublicKey;
let privateKey = config.vapidPrivateKey;
let configured = false;

export function initWebPush() {
  if (!publicKey || !privateKey) {
    const generated = webpush.generateVAPIDKeys();
    publicKey = generated.publicKey;
    privateKey = generated.privateKey;
  }
  webpush.setVapidDetails(config.vapidSubject, publicKey, privateKey);
  configured = true;
}

export function getVapidPublicKey(): string {
  if (!configured) initWebPush();
  return publicKey;
}

export async function savePushSubscription(input: {
  endpoint: string;
  p256dh: string;
  auth: string;
  userId?: string | null;
  matchId?: string;
}) {
  const db = getDb();
  await db.query(
    `INSERT INTO push_subscriptions (endpoint, p256dh, auth, user_id, match_id)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (endpoint) DO UPDATE
       SET p256dh = EXCLUDED.p256dh,
           auth = EXCLUDED.auth,
           user_id = EXCLUDED.user_id,
           match_id = EXCLUDED.match_id`,
    [input.endpoint, input.p256dh, input.auth, input.userId ?? null, input.matchId ?? 'demo']
  );
}

export async function removePushSubscription(endpoint: string) {
  const db = getDb();
  await db.query('DELETE FROM push_subscriptions WHERE endpoint = $1', [endpoint]);
}

export async function sendWicketPushNotifications(
  matchId: string,
  payload: { title: string; body: string; url: string }
): Promise<void> {
  if (!configured) return;
  try {
    const db = getDb();
    const { rows } = await db.query<{ endpoint: string; p256dh: string; auth: string }>(
      'SELECT endpoint, p256dh, auth FROM push_subscriptions WHERE match_id = $1',
      [matchId]
    );
    if (rows.length === 0) return;

    const json = JSON.stringify(payload);
    await Promise.allSettled(
      rows.map(async (sub) => {
        try {
          await webpush.sendNotification(
            {
              endpoint: sub.endpoint,
              keys: { p256dh: sub.p256dh, auth: sub.auth },
            },
            json
          );
        } catch (err: unknown) {
          const statusCode = (err as { statusCode?: number }).statusCode;
          if (statusCode === 404 || statusCode === 410) {
            await db.query('DELETE FROM push_subscriptions WHERE endpoint = $1', [sub.endpoint]);
          }
        }
      })
    );
  } catch {
    // Non-critical bonus notification path; never crash live ball delivery.
  }
}
