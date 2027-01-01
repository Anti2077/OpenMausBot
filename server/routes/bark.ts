// /api/bark: the Settings row for Bark iOS push. Owner/admin only; the
// device key goes in and is never read back out (only whether one is set).
import { z } from "zod";

import { BARK_KINDS, resolveBarkConfig, sendBark } from "../bark-push.ts";
import { loadConfig, saveConfig } from "../config.ts";
import { ownerOrAdmin } from "../request-auth.ts";
import { PASS, type RouteHandler } from "./table.ts";

const patchSchema = z.object({
  enabled: z.boolean().optional(),
  // "" clears the saved key.
  deviceKey: z.string().trim().max(512).optional(),
  server: z.string().trim().max(512).optional(),
  kinds: z.array(z.enum(BARK_KINDS)).max(BARK_KINDS.length).optional(),
}).strict();

function status() {
  const saved = loadConfig().bark;
  const resolved = resolveBarkConfig(saved);
  return {
    enabled: resolved.enabled,
    configured: resolved.deviceKey.length > 0,
    server: resolved.server,
    kinds: resolved.kinds,
    // The switch in Settings only bites when the environment is not forcing it.
    envForced: process.env.OMB_BARK === "0" || process.env.OMB_BARK === "1"
      || process.env.OMB_BARK_DEVICE_KEY !== undefined || process.env.OMB_BARK_SERVER !== undefined,
  };
}

export const barkRoutes: RouteHandler = async ({ req, res, path, method, auth, json, readBody }) => {
  if (path !== "/api/bark" && path !== "/api/bark/test") return PASS;
  res.setHeader("Cache-Control", "no-store");
  if (!ownerOrAdmin(auth)) return json(res, 403, { error: "Only the owner can change Bark push" });
  if (method === "GET" && path === "/api/bark") return json(res, 200, status());
  if (method !== "PUT" && method !== "POST") return json(res, 405, { error: "Method not allowed" });
  if (path === "/api/bark/test") {
    if (method !== "POST") return json(res, 405, { error: "Method not allowed" });
    const config = resolveBarkConfig(loadConfig().bark);
    if (!config.deviceKey) return json(res, 400, { error: "Set a Bark device key first" });
    const sent = await sendBark(
      { ...config, enabled: true, kinds: BARK_KINDS },
      { kind: "done", title: "OpenMausBot", body: "Bark notifications are working." },
    );
    return json(res, sent ? 200 : 502, sent ? { ok: true } : { error: "Bark did not accept the test push" });
  }
  if (method !== "PUT") return json(res, 405, { error: "Method not allowed" });
  if (!/^application\/json\b/i.test(String(req.headers["content-type"] ?? ""))) return json(res, 415, { error: "JSON required" });
  const parsed = patchSchema.safeParse(await readBody(req, 8_192));
  if (!parsed.success) return json(res, 400, { error: "Invalid Bark settings" });
  if (parsed.data.server) {
    let url: URL;
    try {
      url = new URL(parsed.data.server);
    } catch {
      return json(res, 400, { error: "Bark server must be a URL" });
    }
    if (url.protocol !== "https:" && url.hostname !== "localhost" && url.hostname !== "127.0.0.1") {
      return json(res, 400, { error: "Bark server must use https (the device key travels to it)" });
    }
  }
  saveConfig({ bark: { ...loadConfig().bark, ...parsed.data } });
  return json(res, 200, status());
};
