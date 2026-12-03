import { describe, expect, test } from "vitest";
import { addressToBytes32, laneId, messageId } from "./identity.ts";

// Values produced by the contracts deployed on 2026-12-03 (deployments/testnet/manifest.json and
// evidence/runs/2026-12-03-condition-recovery.json).
const endpoint = "0x6EDCE65403992e310A62460808c4b910D972f10f";
const receiver = "0x0ceDade885040904cDCe19412b452228a0FAeb2E";
const sender = addressToBytes32("0x82fDaA51646dF5ca971CF7F7fDBeEc7021feBA6E");

describe("identity", () => {
  test("laneId matches the lane registered on Base Sepolia", () => {
    const id = laneId(
      { srcChainId: 11155111n, srcEid: 40161, sender, dstEid: 40245, receiver, endpoint },
      84532n,
    );
    expect(id).toBe("0xac37f93be80e80e8e31d239b669592a489fe2d3b09bb2508a8e121ee7a791d32");
  });

  test("messageId matches the id enrolled by the live sender", () => {
    const id = messageId(
      { chainId: 84532n, endpoint, receiver },
      { srcEid: 40161, sender, nonce: 2n },
      "0xf2e24e53f9778c4629c41837f23ae4b39be99e25bf130ec55d246f9344bebc96",
    );
    expect(id).toBe("0x296631846abd37b90aa0430034130967689f9cd49f4c757d777538022f511a4b");
  });

  test("pads addresses to LayerZero bytes32 form", () => {
    expect(addressToBytes32("0x82fDaA51646dF5ca971CF7F7fDBeEc7021feBA6E")).toBe(
      "0x00000000000000000000000082fdaa51646df5ca971cf7f7fdbeec7021feba6e",
    );
  });
});
