// Supabase Edge Function: dispatch-notifications
// Polls pending notifications whose scheduled_for <= now(), signs an OAuth2 JWT
// using FIREBASE_SERVICE_ACCOUNT_JSON, sends via FCM v1 HTTP API, and records status.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const FIREBASE_SA_RAW = Deno.env.get("FIREBASE_SERVICE_ACCOUNT_JSON") ?? "";

function base64UrlEncode(input: Uint8Array | string): string {
  const bytes = typeof input === "string" ? new TextEncoder().encode(input) : input;
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function getFirebaseAccessToken(serviceAccount: {
  client_email: string;
  private_key: string;
}): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const header = base64UrlEncode(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claim = base64UrlEncode(
    JSON.stringify({
      iss: serviceAccount.client_email,
      scope: "https://www.googleapis.com/auth/firebase.messaging",
      aud: "https://oauth2.googleapis.com/token",
      iat: now,
      exp: now + 3600,
    }),
  );
  const unsigned = `${header}.${claim}`;
  const pemBody = serviceAccount.private_key
    .replace(/-----BEGIN PRIVATE KEY-----/g, "")
    .replace(/-----END PRIVATE KEY-----/g, "")
    .replace(/\s+/g, "");
  const keyDer = Uint8Array.from(atob(pemBody), (c) => c.charCodeAt(0));
  const cryptoKey = await crypto.subtle.importKey(
    "pkcs8",
    keyDer.buffer,
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign(
    "RSASSA-PKCS1-v1_5",
    cryptoKey,
    new TextEncoder().encode(unsigned),
  );
  const jwt = `${unsigned}.${base64UrlEncode(new Uint8Array(sig))}`;

  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: jwt,
    }),
  });
  const tokenJson = await tokenRes.json();
  if (!tokenRes.ok) {
    throw new Error(`FCM OAuth error: ${JSON.stringify(tokenJson)}`);
  }
  return tokenJson.access_token;
}

Deno.serve(async () => {
  const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);
  const nowIso = new Date().toISOString();

  const { data: pending, error } = await supabase
    .from("notifications")
    .select("id, recipient_profile_id, type, title, body, data, retry_count")
    .eq("status", "pending")
    .lte("scheduled_for", nowIso)
    .lt("retry_count", 3)
    .order("scheduled_for", { ascending: true })
    .limit(100);

  if (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }

  if (!pending || pending.length === 0) {
    return Response.json({ dispatched: 0 });
  }

  let accessToken: string | null = null;
  let projectId: string | null = null;
  if (FIREBASE_SA_RAW) {
    const sa = JSON.parse(FIREBASE_SA_RAW);
    projectId = sa.project_id;
    accessToken = await getFirebaseAccessToken(sa);
  }

  let sentCount = 0;
  let failedCount = 0;

  for (const notif of pending) {
    // Load active FCM tokens for recipient
    const { data: devices } = await supabase
      .from("notification_devices")
      .select("id, fcm_token")
      .eq("profile_id", notif.recipient_profile_id)
      .eq("is_active", true);

    if (!devices || devices.length === 0) {
      // Mark sent in-app even if no push device registered yet so in-app inbox shows it
      await supabase
        .from("notifications")
        .update({ status: "sent", sent_at: new Date().toISOString() })
        .eq("id", notif.id);
      sentCount++;
      continue;
    }

    if (!accessToken || !projectId) {
      await supabase
        .from("notifications")
        .update({
          status: "failed",
          retry_count: notif.retry_count + 1,
          error_message: "FIREBASE_SERVICE_ACCOUNT_JSON not configured",
        })
        .eq("id", notif.id);
      failedCount++;
      continue;
    }

    let anySuccess = false;
    let lastErr = "";
    const stringData: Record<string, string> = {
      notification_id: String(notif.id),
      type: String(notif.type),
    };
    for (const [k, v] of Object.entries(notif.data ?? {})) {
      stringData[k] = String(v);
    }

    for (const dev of devices) {
      const fcmRes = await fetch(
        `https://fcm.googleapis.com/v1/projects/${projectId}/messages:send`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${accessToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            message: {
              token: dev.fcm_token,
              notification: {
                title: notif.title,
                body: notif.body,
              },
              data: stringData,
              android: {
                priority: "high",
                notification: {
                  channel_id: "school_timetable_high",
                  sound: "default",
                },
              },
              apns: {
                headers: { "apns-priority": "10" },
                payload: { aps: { sound: "default" } },
              },
            },
          }),
        },
      );

      if (fcmRes.ok) {
        anySuccess = true;
      } else {
        const errBody = await fcmRes.text();
        lastErr = errBody;
        if (errBody.includes("UNREGISTERED") || errBody.includes("NOT_FOUND")) {
          await supabase
            .from("notification_devices")
            .update({ is_active: false })
            .eq("id", dev.id);
        }
      }
    }

    if (anySuccess) {
      await supabase
        .from("notifications")
        .update({ status: "sent", sent_at: new Date().toISOString(), error_message: null })
        .eq("id", notif.id);
      sentCount++;
    } else {
      const nextRetry = notif.retry_count + 1;
      await supabase
        .from("notifications")
        .update({
          status: nextRetry >= 3 ? "failed" : "pending",
          retry_count: nextRetry,
          error_message: lastErr.slice(0, 500),
        })
        .eq("id", notif.id);
      failedCount++;
    }
  }

  return Response.json({ ok: true, sentCount, failedCount });
});
