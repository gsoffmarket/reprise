import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { outcomes, reasons, reasonAt, recoveryStatuses } from "./codes.ts";

const solidity = readFileSync(new URL("../../contracts/src/recovery/Codes.sol", import.meta.url), "utf8");
const reactive = readFileSync(new URL("../../contracts/src/reactive/RepriseReactive.sol", import.meta.url), "utf8");

function solidityEnum(name: string, source = solidity): string[] {
  const body = source.match(new RegExp(`enum ${name} \\{([^}]*)\\}`))?.[1];
  if (body === undefined) throw new Error(`enum ${name} not found in Codes.sol`);
  return body.split(",").map((member: string) => member.trim()).filter(Boolean);
}

describe("codes", () => {
  test("outcome ordinals match Codes.sol", () => {
    expect(outcomes).toEqual(solidityEnum("Outcome"));
  });

  test("reason ordinals match Codes.sol", () => {
    expect(reasons).toEqual(solidityEnum("Reason"));
  });

  test("recovery status ordinals match RepriseReactive.Status", () => {
    expect(recoveryStatuses).toEqual(solidityEnum("Status", reactive));
  });

  test("rejects an ordinal beyond the known range", () => {
    expect(() => reasonAt(reasons.length)).toThrow(/unknown reason ordinal/);
  });
});
