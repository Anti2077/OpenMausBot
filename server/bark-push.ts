// Bark (https://github.com/Finb/Bark) push for iOS: an opt-in, self-hostable
// alternative to the paired-phone relay, for people who run this server
// headless and want done / question / approval / routine-failed alerts on an
// iPhone without the phone app. Off until a device key is configured in
// Settings, with `openmausbot bark`, or through the environment; nothing
// leaves this server before that. The device key is a credential: it is
// stored in config.json like other keys, never logged, and the settings
// route only ever reports whether one is set.
import type { Notification, NotifyKind } from "../shared/notification.ts";

export const BARK_DEFAULT_SERVER = "https://api.day.app";
export const BARK_KINDS = ["done", "question", "approval", "routine-failed"] as const;
export type BarkKind = (typeof BARK_KINDS)[number];

export interface BarkConfig {
  enabled?: boolean;
  deviceKey?: string;
  /** Bark server base URL; absent means the public https://api.day.app. */
  server?: string;
  kinds?: BarkKind[];
}

export interface ResolvedBarkConfig {
  enabled: boolean;
  deviceKey: string;
  server: string;
  kinds: readonly BarkKind[];
}

const isBarkKind = (kind: string): kind is BarkKind => (BARK_KINDS as readonly string[]).includes(kind);

/** Config file first, environment wins: OMB_BARK=0|1, OMB_BARK_DEVICE_KEY, OMB_BARK_SERVER. */
export function resolveBarkConfig(
  cfg: BarkConfig | undefined,
  env: NodeJS.ProcessEnv = process.env,
): ResolvedBarkConfig {
  const deviceKey = (env.OMB_BARK_DEVICE_KEY ?? cfg?.deviceKey ?? "").trim();
  const server = (env.OMB_BARK_SERVER ?? cfg?.server ?? BARK_DEFAULT_SERVER).trim().replace(/\/+$/, "");
  const kinds = (cfg?.kinds ?? BARK_KINDS).filter(isBarkKind);
  const enabled = env.OMB_BARK === "0" ? false
    : env.OMB_BARK === "1" ? deviceKey.length > 0
    : cfg?.enabled !== false && deviceKey.length > 0;
  return { enabled, deviceKey, server: server || BARK_DEFAULT_SERVER, kinds };
}

export function barkPayload(notification: Pick<Notification, "kind" | "title" | "body">, deviceKey: string) {
  return {
    device_key: deviceKey,
    title: notification.title.slice(0, 200),
    body: notification.body.slice(0, 500),
    group: "OpenMausBot",
    // Approvals and questions wait on the person; let Bark ring through Focus.
    ...(notification.kind === "approval" || notification.kind === "question" ? { level: "timeSensitive" } : {}),
  };
}

/** One push. Returns false instead of throwing: a Bark outage must never fail a turn. */
export async function sendBark(
  config: ResolvedBarkConfig,
  notification: Pick<Notification, "kind" | "title" | "body">,
  fetchImpl: typeof fetch = fetch,
): Promise<boolean> {
  if (!config.enabled || !isBarkKind(notification.kind) || !config.kinds.includes(notification.kind)) return false;
  try {
    const response = await fetchImpl(`${config.server}/push`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(barkPayload(notification, config.deviceKey)),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) return false;
    const answer = await response.json().catch(() => null) as { code?: unknown } | null;
    return answer?.code === 200;
  } catch {
    return false;
  }
}

/** Fire-and-forget from notification construction; a no-op until configured. */
export function offerBark(notification: Notification): void {
  if (!isBarkKind(notification.kind)) return;
  // Loaded lazily: config.ts fixes its data folder at import, and the CLI
  // sets --data-dir before importing it.
  void import("./config.ts")
    .then(({ loadConfig }) => {
      const config = resolveBarkConfig(loadConfig().bark);
      if (!config.enabled) return undefined;
      return sendBark(config, notification).then((sent) => {
        if (!sent) console.warn(`[bark] push for a ${notification.kind} notification was not accepted`);
      });
    })
    .catch(() => undefined);
}

export type { NotifyKind };
