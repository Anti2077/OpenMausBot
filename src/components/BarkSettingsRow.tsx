import { useEffect, useState } from "react";

import { api } from "@/state/api";
import { SettingRow, Switch } from "./SettingsPrimitives";

interface BarkStatus {
  enabled: boolean;
  configured: boolean;
  server: string;
  kinds: string[];
  envForced: boolean;
}

/** Bark iOS push: switch, device key, server and a test push. The key is write-only here. */
export function BarkSettingsRow() {
  const [status, setStatus] = useState<BarkStatus | null>(null);
  const [deviceKey, setDeviceKey] = useState("");
  const [server, setServer] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    api<BarkStatus>("/api/bark")
      .then((next) => { if (live) { setStatus(next); setServer(next.server); } })
      .catch(() => { if (live) setStatus(null); });
    return () => { live = false; };
  }, []);

  if (!status) return null;

  const save = async (patch: Record<string, unknown>) => {
    setBusy(true);
    setMessage(null);
    try {
      const next = await api<BarkStatus>("/api/bark", { method: "PUT", body: JSON.stringify(patch) });
      setStatus(next);
      setServer(next.server);
      setDeviceKey("");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  };

  const test = async () => {
    setBusy(true);
    setMessage(null);
    try {
      await api("/api/bark/test", { method: "POST", body: "{}" });
      setMessage("Test push sent.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  };

  const inputClass = "w-full max-w-xs rounded-lg border border-hairline/40 bg-inset px-3 py-2 text-[13px] text-ink placeholder:text-ink-secondary focus:outline-none";
  return (
    <div data-settings-block="bark-notifications" className="contents">
      <SettingRow
        title="Bark"
        subtitle={status.envForced
          ? "iOS push through Bark, set by this server's environment (OMB_BARK_*)."
          : "iOS push through the Bark app: finished, question, approval and routine-failed alerts."}
        message={message && <span role="status" className="select-text break-words">{message}</span>}
      >
        <Switch
          checked={status.enabled}
          disabled={busy || status.envForced || !status.configured}
          aria-label="Bark notifications"
          onClick={() => void save({ enabled: !status.enabled })}
        />
      </SettingRow>
      <SettingRow title="Bark device key" subtitle={status.configured ? "A key is saved. Paste a new one to replace it." : "From the Bark app on your iPhone."}>
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="password"
            value={deviceKey}
            disabled={busy || status.envForced}
            placeholder={status.configured ? "••••••••" : "device key"}
            aria-label="Bark device key"
            onChange={(event) => setDeviceKey(event.target.value)}
            className={inputClass}
          />
          <button type="button" className="ui-button" disabled={busy || status.envForced || !deviceKey.trim()}
            onClick={() => void save({ deviceKey: deviceKey.trim(), enabled: true })}>
            Save
          </button>
        </div>
      </SettingRow>
      <SettingRow title="Bark server" subtitle="Leave the public server, or point at your own Bark server.">
        <div className="flex flex-wrap items-center gap-2">
          <input
            value={server}
            disabled={busy || status.envForced}
            placeholder="https://api.day.app"
            aria-label="Bark server"
            onChange={(event) => setServer(event.target.value)}
            onBlur={() => { if (server.trim() && server.trim() !== status.server) void save({ server: server.trim() }); }}
            className={inputClass}
          />
          <button type="button" className="ui-button" disabled={busy || !status.configured} onClick={() => void test()}>
            Test
          </button>
        </div>
      </SettingRow>
    </div>
  );
}
