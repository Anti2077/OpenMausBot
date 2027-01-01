// `openmausbot bark`: configure and test Bark iOS push from a terminal, for
// headless installs with no Settings screen open. The device key is written
// to config.json and never printed back.
import { resolve } from "node:path";

import { BARK_KINDS, type BarkKind } from "./bark-push.ts";
import { defaultDataDir, type DataHomes } from "./data-dir.ts";

export const BARK_USAGE = `openmausbot bark status [--data-dir DIR] [--json]
openmausbot bark set --device-key KEY [--server URL] [--kinds done,question,approval,routine-failed] [--data-dir DIR]
openmausbot bark on | off [--data-dir DIR]
openmausbot bark test [--data-dir DIR]

Bark push to an iPhone (the Bark app, or your own Bark server): a bot
finishing, asking a question, waiting for approval, or a routine failing.
The same settings live in Settings; the environment wins over both
(OMB_BARK=0|1, OMB_BARK_DEVICE_KEY, OMB_BARK_SERVER).

set     save the device key from the Bark app (and optionally the server,
        default https://api.day.app, and which kinds push)
on/off  the switch; off keeps the saved key
test    send one test push now
status  what is configured; the key itself is never printed

--data-dir DIR  the OpenMausBot data folder (default ~/.openmausbot)
--json          print the result as JSON`;

export interface BarkCliArgs {
  command: "status" | "set" | "on" | "off" | "test" | "help";
  dataDir: string;
  deviceKey?: string;
  server?: string;
  kinds?: BarkKind[];
  json: boolean;
}

export function parseBarkArgs(argv: string[], env: NodeJS.ProcessEnv = process.env, homes: DataHomes = {}): BarkCliArgs | { error: string; json: boolean } {
  const json = argv.includes("--json");
  const fail = (error: string) => ({ error, json });
  if (argv.includes("--help") || argv.includes("-h")) {
    return { command: "help", dataDir: defaultDataDir(env, homes.under, homes.realHome), json };
  }
  const words = argv.filter((arg) => arg !== "--json");
  const command = words[0];
  if (command !== "status" && command !== "set" && command !== "on" && command !== "off" && command !== "test") {
    return fail(command ? `unknown command "${command}"; say status, set, on, off or test` : "say what to do: status, set, on, off or test");
  }
  const args: BarkCliArgs = { command, dataDir: defaultDataDir(env, homes.under, homes.realHome), json };
  for (let index = 1; index < words.length; index += 1) {
    const arg = words[index]!;
    const value = words[index + 1];
    const take = (name: string): string | null => (value === undefined || value.startsWith("--") ? null : value);
    if (arg === "--data-dir" || arg === "--device-key" || arg === "--server" || arg === "--kinds") {
      const taken = take(arg);
      if (taken === null) return fail(`${arg} needs a value`);
      index += 1;
      if (arg === "--data-dir") args.dataDir = resolve(taken);
      else if (command !== "set") return fail(`${arg} only goes with "bark set"`);
      else if (arg === "--device-key") args.deviceKey = taken;
      else if (arg === "--server") args.server = taken;
      else {
        const kinds = taken.split(",").map((kind) => kind.trim()).filter(Boolean);
        if (!kinds.length || kinds.some((kind) => !(BARK_KINDS as readonly string[]).includes(kind))) {
          return fail(`--kinds takes a comma list of: ${BARK_KINDS.join(", ")}`);
        }
        args.kinds = kinds as BarkKind[];
      }
    } else return fail(`unknown argument "${arg}"; see openmausbot bark --help`);
  }
  if (command === "set" && args.deviceKey === undefined && args.server === undefined && args.kinds === undefined) {
    return fail("set needs --device-key, --server or --kinds");
  }
  return args;
}

export async function runBarkCli(
  argv: string[],
  io: { log(line: string): void; error(line: string): void } = console,
  env: NodeJS.ProcessEnv = process.env,
): Promise<number> {
  const args = parseBarkArgs(argv, env);
  if ("error" in args) {
    if (args.json) io.log(JSON.stringify({ ok: false, error: args.error }));
    else io.error(`bark: ${args.error}`);
    return 2;
  }
  if (args.command === "help") {
    io.log(BARK_USAGE);
    return 0;
  }
  // config.ts fixes its data folder at import; point it at --data-dir first.
  process.env.OMB_DATA_DIR = args.dataDir;
  const [{ loadConfig, saveConfig }, { resolveBarkConfig, sendBark }] = await Promise.all([
    import("./config.ts"),
    import("./bark-push.ts"),
  ]);
  if (args.command === "set" || args.command === "on" || args.command === "off") {
    saveConfig({
      bark: {
        ...loadConfig().bark,
        ...(args.command === "set"
          ? { enabled: true, ...(args.deviceKey !== undefined ? { deviceKey: args.deviceKey } : {}), ...(args.server !== undefined ? { server: args.server } : {}), ...(args.kinds !== undefined ? { kinds: args.kinds } : {}) }
          : { enabled: args.command === "on" }),
      },
    });
  }
  const config = resolveBarkConfig(loadConfig().bark, env);
  if (args.command === "test") {
    if (!config.deviceKey) {
      io.error("bark: no device key configured; run openmausbot bark set --device-key KEY first");
      return 1;
    }
    const sent = await sendBark(
      { ...config, enabled: true, kinds: BARK_KINDS },
      { kind: "done", title: "OpenMausBot", body: "Bark notifications are working." },
    );
    if (args.json) io.log(JSON.stringify({ ok: sent }));
    else io.log(sent ? "bark: test push sent" : "bark: the Bark server did not accept the test push");
    return sent ? 0 : 1;
  }
  const status = { enabled: config.enabled, configured: config.deviceKey.length > 0, server: config.server, kinds: config.kinds };
  if (args.json) io.log(JSON.stringify({ ok: true, ...status }));
  else io.log(`bark: ${status.enabled ? "on" : "off"}, device key ${status.configured ? "set" : "not set"}, server ${status.server}, kinds ${status.kinds.join(", ")}`);
  return 0;
}
