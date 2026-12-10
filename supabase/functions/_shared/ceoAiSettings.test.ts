import { describe, expect, it } from "vitest";
import { ceoAiEnabled } from "./ceoAiSettings";

const cloudWith = (data: { enabled: boolean } | null) => ({
  from: () => ({
    select: () => ({
      eq: () => ({ maybeSingle: async () => ({ data, error: null }) }),
    }),
  }),
});

describe("CEO AI global switch", () => {
  it("is on only when the saved global setting is explicitly enabled", async () => {
    await expect(ceoAiEnabled(cloudWith({ enabled: true }))).resolves.toBe(true);
    await expect(ceoAiEnabled(cloudWith({ enabled: false }))).resolves.toBe(false);
  });

  it("fails closed when the setting is missing", async () => {
    await expect(ceoAiEnabled(cloudWith(null))).resolves.toBe(false);
  });
});
