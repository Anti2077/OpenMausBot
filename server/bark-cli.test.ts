import { describe, expect, it } from "vitest";

import { parseBarkArgs } from "./bark-cli.ts";

describe("parseBarkArgs", () => {
  it("parses set with key, server and kinds", () => {
    expect(parseBarkArgs(["set", "--device-key", "k", "--server", "https://bark.example", "--kinds", "done,approval"], {}))
      .toMatchObject({ command: "set", deviceKey: "k", server: "https://bark.example", kinds: ["done", "approval"] });
  });

  it("rejects unknown kinds and empty set", () => {
    expect(parseBarkArgs(["set", "--kinds", "spend"], {})).toMatchObject({ error: expect.stringContaining("--kinds") });
    expect(parseBarkArgs(["set"], {})).toMatchObject({ error: expect.stringContaining("set needs") });
    expect(parseBarkArgs(["wat"], {})).toMatchObject({ error: expect.stringContaining("unknown command") });
  });
});
