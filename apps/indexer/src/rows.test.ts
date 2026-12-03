import { describe, expect, test } from "vitest";
import { type DecodedLog, toRow } from "./rows.ts";

const at = {
  chainId: 84532n,
  blockNumber: 66956792n,
  blockHash: `0x${"1".repeat(64)}`,
  txHash: "0xd1e8355ce5d82a2c0c4550ae203fc6417d4da840e930f3773dc72f6fedadf258",
  logIndex: 3,
} as const;

const origin = {
  srcEid: 40161,
  sender: "0x00000000000000000000000082fdaa51646df5ca971cf7f7fdbeec7021feba6e",
  nonce: 2n,
} as const;

function alert(receiver: string): DecodedLog {
  return {
    ...at,
    address: "0x6EDCE65403992e310A62460808c4b910D972f10f",
    eventName: "LzReceiveAlert",
    args: {
      receiver,
      executor: "0x8A3D588D9f6AC041476b094f97FF94ec30169d3D",
      origin,
      guid: "0xf2e24e53f9778c4629c41837f23ae4b39be99e25bf130ec55d246f9344bebc96",
      gas: 200000n,
      value: 0n,
      message: "0x",
      extraData: "0x",
      reason: "0x",
    },
  };
}

describe("toRow", () => {
  test("derives the Reprise message id for an endpoint alert", () => {
    const row = toRow(alert("0x0ceDade885040904cDCe19412b452228a0FAeb2E"));
    // The id the live sender enrolled for this GUID (evidence/runs/2026-12-03-condition-recovery.json).
    expect(row?.message_id).toBe("0x296631846abd37b90aa0430034130967689f9cd49f4c757d777538022f511a4b");
    expect(row?.nonce).toBe("2");
    expect(row?.args.gas).toBe("200000");
  });

  test("drops endpoint traffic for other applications", () => {
    expect(toRow(alert("0x000000000000000000000000000000000000dEaD"))).toBeNull();
  });

  test("keeps the message id an executor result carries", () => {
    const row = toRow({
      ...at,
      address: "0x879262D6aDcbe09Fa618b392f21bAdd7057C1FFC",
      eventName: "AttemptResult",
      args: { messageId: "0x4578D60035692C6FF301C2CC0DF07BB77882E045EC2386A0B0FA62CD8D0BDDC5", outcome: 3 },
    });
    expect(row?.message_id).toBe("0x4578d60035692c6ff301c2cc0df07bb77882e045ec2386a0b0fa62cd8d0bddc5");
    expect(row?.guid).toBeNull();
  });
});
