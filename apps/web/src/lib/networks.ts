// The three networks a Reprise instance spans, as the browser and the setup plan use them.
import { type Address, type Hex, defineChain } from "viem";
import { baseSepolia, sepolia } from "viem/chains";

/** lasna is Reactive's testnet. */
export const lasna = defineChain({
  id: 5318007,
  name: "Reactive Lasna",
  nativeCurrency: { name: "Lasna REACT", symbol: "lREACT", decimals: 18 },
  rpcUrls: { default: { http: ["https://lasna-rpc.rnk.dev/"] } },
  blockExplorers: { default: { name: "Reactscan", url: "https://lasna.reactscan.net" } },
  testnet: true,
});

/** networks are the supported chains with RPC endpoints that answer browsers. */
export const networks = [
  { chain: { ...sepolia, name: "Ethereum Sepolia" }, rpcUrl: "https://ethereum-sepolia-rpc.publicnode.com", faucet: "https://cloud.google.com/application/web3/faucet/ethereum/sepolia" },
  { chain: baseSepolia, rpcUrl: "https://base-sepolia-rpc.publicnode.com", faucet: "https://docs.base.org/chain/network-faucets" },
  { chain: lasna, rpcUrl: "https://lasna-rpc.rnk.dev/", faucet: "https://dev.reactive.network/reactive-mainnet#get-testnet-react" },
] as const;

/** endpoint is LayerZero's EndpointV2, at the same address on Ethereum Sepolia and Base Sepolia. */
export const endpoint: Address = "0x6EDCE65403992e310A62460808c4b910D972f10f";
export const sourceEid = 40161;
export const destinationEid = 40245;
/** reactiveSystem holds each reactive contract's lREACT reserves. */
export const reactiveSystem: Address = "0x8888888888888888888888888888888888888888";
/** callbackProxy delivers Reactive callbacks on Base Sepolia and holds the executor's ETH reserves. */
export const callbackProxy: Address = "0x476F44b11F5C942c58f4c8E3d0300E5710743585";

/** Transaction is one unsigned wallet transaction on a named chain. */
export type Transaction = { chainId: number; to?: Address; data: Hex; value?: bigint };
