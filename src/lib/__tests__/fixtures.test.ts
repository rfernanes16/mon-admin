import { describe, expect, it } from "vitest";
import { buildForecast } from "../forecast";
import { makeSnapshot } from "./fixtures";

describe("makeSnapshot", () => {
  it("donne un snapshot vide utilisable par la projection", () => {
    const fc = buildForecast(makeSnapshot(), 90);
    expect(fc.points.length).toBe(91);
    expect(fc.end).toBe(0);
  });
});
