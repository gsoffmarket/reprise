import type { EIP1193Provider } from "viem";
import { expect, test } from "vitest";
import { connect, explain } from "./wallet.ts";

// Wallets reject with plain objects as often as with Error instances; EIP-1193 only asks for a code and message.
const rejections = [
  { name: "an unanswered earlier request", thrown: { code: -32002, message: "Request already pending." }, says: "your wallet already has a request waiting; open the wallet extension and answer it" },
  { name: "a refusal", thrown: { code: 4001, message: "User rejected the request." }, says: "you declined the request in your wallet" },
  { name: "an internal wallet error", thrown: { code: -32603, message: "Wallet is locked." }, says: "Wallet is locked" },
  { name: "an error without a known code", thrown: { message: "No EVM account selected" }, says: "No EVM account selected" },
];

test.each(rejections)("explains $name when connecting", async ({ thrown, says }) => {
  const provider = { request: () => Promise.reject(thrown), on: () => {} } as unknown as EIP1193Provider;
  const failure = connect({ info: { uuid: "1", name: "Test", icon: "", rdns: "test" }, provider });
  expect(await failure.catch(explain)).toBe(says);
});
