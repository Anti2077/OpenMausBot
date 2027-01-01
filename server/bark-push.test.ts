import { describe, expect, it, vi } from "vitest";

import { barkPayload, resolveBarkConfig, sendBark } from "./bark-push.ts";

const note = { kind: "approval" as const, title: "Scout needs approval", body: "Run the deploy?" };

describe("resolveBarkConfig", () => {
  it("stays off until a device key is configured", () => {
    expect(resolveBarkConfig(undefined, {}).enabled).toBe(false);
    expect(resolveBarkConfig({ enabled: true }, {}).enabled).toBe(false);
    expect(resolveBarkConfig({ deviceKey: " key " }, {})).toMatchObject({ enabled: true, deviceKey: "key", server: "https://api.day.app" });
  });

  it("lets the environment win, including the kill switch", () => {
    const cfg = { deviceKey: "file", server: "https://bark.example/" };
    expect(resolveBarkConfig(cfg, { OMB_BARK: "0" }).enabled).toBe(false);
    expect(resolveBarkConfig(cfg, { OMB_BARK_DEVICE_KEY: "env", OMB_BARK_SERVER: "https://push.example/" }))
      .toMatchObject({ deviceKey: "env", server: "https://push.example" });
  });

  it("drops kinds Bark does not forward", () => {
    expect(resolveBarkConfig({ deviceKey: "k", kinds: ["done", "spend" as never] }, {}).kinds).toEqual(["done"]);
  });
});

describe("sendBark", () => {
  it("posts the Bark payload and reports acceptance", async () => {
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ code: 200 }), { status: 200 }));
    const config = resolveBarkConfig({ deviceKey: "secret" }, {});
    await expect(sendBark(config, note, fetchImpl as typeof fetch)).resolves.toBe(true);
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.day.app/push");
    expect(JSON.parse(String(init.body))).toMatchObject({
      device_key: "secret", title: note.title, body: note.body, group: "OpenMausBot", level: "timeSensitive",
    });
  });

  it("never throws on a Bark outage or a kind it does not forward", async () => {
    const config = resolveBarkConfig({ deviceKey: "secret" }, {});
    const down = vi.fn(async () => { throw new Error("down"); });
    await expect(sendBark(config, note, down as typeof fetch)).resolves.toBe(false);
    await expect(sendBark(config, { ...note, kind: "spend" as never }, down as typeof fetch)).resolves.toBe(false);
    expect(down).toHaveBeenCalledTimes(1);
  });

  it("clips long titles and bodies", () => {
    const payload = barkPayload({ kind: "done", title: "t".repeat(300), body: "b".repeat(900) }, "k");
    expect(payload.title).toHaveLength(200);
    expect(payload.body).toHaveLength(500);
  });
});
