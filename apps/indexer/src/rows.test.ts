import { describe, expect, test } from "vitest";
import { sameCode } from "./discovery.ts";
import { type DecodedLog, toRow } from "./rows.ts";

const demo = {
  registry: "0xcf6e300e100946b3d577ba5bd86a7d82d7c9b499",
  executor: "0x879262d6adcbe09fa618b392f21badd7057c1ffc",
  reactive: "0x9036ee317ea927ee1115ccf7ad8af96231e00c99",
  sender: "0x82fdaa51646df5ca971cf7f7fdbeec7021feba6e",
  receiver: "0x0cedade885040904cdce19412b452228a0faeb2e",
  lane_id: "0xac37f93be80e80e8e31d239b669592a489fe2d3b09bb2508a8e121ee7a791d32",
};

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
    const row = toRow(alert("0x0ceDade885040904cDCe19412b452228a0FAeb2E"), [demo]);
    // The id the live sender enrolled for this GUID (evidence/runs/2026-12-03-condition-recovery.json).
    expect(row?.message_id).toBe("0x296631846abd37b90aa0430034130967689f9cd49f4c757d777538022f511a4b");
    expect(row?.nonce).toBe("2");
    expect(row?.args.gas).toBe("200000");
  });

  test("drops endpoint traffic for other applications", () => {
    expect(toRow(alert("0x000000000000000000000000000000000000dEaD"), [demo])).toBeNull();
  });

  test("keeps the message id an executor result carries", () => {
    const row = toRow({
      ...at,
      address: "0x879262D6aDcbe09Fa618b392f21bAdd7057C1FFC",
      eventName: "AttemptResult",
      args: { messageId: "0x4578D60035692C6FF301C2CC0DF07BB77882E045EC2386A0B0FA62CD8D0BDDC5", outcome: 3 },
    }, [demo]);
    expect(row?.message_id).toBe("0x4578d60035692c6ff301c2cc0df07bb77882e045ec2386a0b0fa62cd8d0bddc5");
    expect(row?.guid).toBeNull();
  });

  test("keeps an enrollment only from the sender it describes", () => {
    const enrollment = (address: `0x${string}`): DecodedLog => ({
      ...at,
      address,
      eventName: "PacketEnrolled",
      args: {
        laneId: demo.lane_id,
        messageId: "0x296631846abd37b90aa0430034130967689f9cd49f4c757d777538022f511a4b",
        guid: "0xf2e24e53f9778c4629c41837f23ae4b39be99e25bf130ec55d246f9344bebc96",
        ...origin,
      },
    });
    expect(toRow(enrollment("0x82fDaA51646dF5ca971CF7F7fDBeEc7021feBA6E"), [demo])?.nonce).toBe("2");
    const imposter = { ...demo, registry: `0x${"2".repeat(40)}`, sender: `0x${"1".repeat(40)}` };
    expect(toRow(enrollment(`0x${"1".repeat(40)}`), [demo, imposter])).toBeNull();
  });
});

describe("sameCode", () => {
  const ours = `0x6080${"aa".repeat(20)}6001` as const;
  test("ignores the addresses a contract was constructed with", () => {
    expect(sameCode({ code: ours, addresses: [`0x${"AA".repeat(20)}`] }, { code: `0x6080${"bb".repeat(20)}6001`, addresses: [`0x${"bb".repeat(20)}`] })).toBe(true);
  });
  test("rejects any other difference and missing code", () => {
    expect(sameCode({ code: ours, addresses: [] }, { code: `0x6080${"aa".repeat(20)}6002`, addresses: [] })).toBe(false);
    expect(sameCode({ code: "0x", addresses: [] }, { code: "0x", addresses: [] })).toBe(false);
  });
});
