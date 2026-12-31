import { describe, expect, it } from "vitest";
import { fazBaslangici } from "@/lib/planning/phase";

describe("çizelgeden faz", () => {
  it("ardışık iki sabah gününün ilkini 1. gündüz sayar", () => {
    expect(
      fazBaslangici([
        { tarih: "2026-03-03", vardiya: "SABAH" },
        { tarih: "2026-03-04", vardiya: "SABAH" },
      ]),
    ).toBe("2026-03-03");
  });

  it("tek sabah gününden faz uydurmaz", () => {
    expect(fazBaslangici([{ tarih: "2026-03-03", vardiya: "SABAH" }])).toBeNull();
  });

  it("yerine adam yazılan gün eksikse tek görünen gün faz üretmez", () => {
    expect(fazBaslangici([{ tarih: "2026-03-04", vardiya: "SABAH" }])).toBeNull();
  });

  it("ardışık iki gece gününü 1. gece başlangıcına çevirir", () => {
    expect(
      fazBaslangici([
        { tarih: "2026-03-05", vardiya: "GECE" },
        { tarih: "2026-03-06", vardiya: "GECE" },
      ]),
    ).toBe("2026-03-03");
  });
});
