// ONYX phone alerts. The database calls this when someone comments, reacts or tags you.
// Secrets needed (Edge Functions > Secrets): VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, PUSH_SECRET, VAPID_SUBJECT
import webpush from "npm:web-push@3.6.7";
import { createClient } from "npm:@supabase/supabase-js@2";

Deno.serve(async (req) => {
  if (req.headers.get("x-push-secret") !== Deno.env.get("PUSH_SECRET")) {
    return new Response("no", { status: 401 });
  }
  const { subs, title, body, tag } = await req.json();
  webpush.setVapidDetails(
    Deno.env.get("VAPID_SUBJECT") || "mailto:onyx@example.com",
    Deno.env.get("VAPID_PUBLIC_KEY")!,
    Deno.env.get("VAPID_PRIVATE_KEY")!,
  );
  const dead: string[] = [];
  const failed: { status?: number; body?: string }[] = [];
  let sent = 0;
  await Promise.all((subs || []).map(async (s: any) => {
    try {
      await webpush.sendNotification(
        { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
        JSON.stringify({ title, body, tag }),
        { TTL: 86400 },
      );
      sent++;
    } catch (e) {
      console.error("push failed", e.statusCode, e.body);
      failed.push({ status: e.statusCode, body: String(e.body || e.message || "").slice(0, 150) });
      if (e.statusCode === 404 || e.statusCode === 410) dead.push(s.endpoint);
    }
  }));
  if (dead.length) {
    try {
      const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
      await sb.rpc("push_prune", { p_endpoints: dead });
    } catch (_) { /* pruning is optional */ }
  }
  return new Response(JSON.stringify({ sent, failed }), { headers: { "Content-Type": "application/json" } });
});
