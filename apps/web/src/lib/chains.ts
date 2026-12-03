// Display facts for the three networks. Explorer URL formats were checked against each explorer.
export const chainNames: Record<string, string> = {
  "11155111": "Ethereum Sepolia",
  "84532": "Base Sepolia",
  "5318007": "Reactive Lasna",
};

const explorers: Record<string, string> = {
  "11155111": "https://sepolia.etherscan.io",
  "84532": "https://sepolia.basescan.org",
  "5318007": "https://lasna.reactscan.net",
};

/** txUrl links a transaction on its chain's explorer. */
export function txUrl(chainId: string, hash: string): string {
  return `${explorers[chainId]}/tx/${hash}`;
}

/** addressUrl links an address on its chain's explorer. */
export function addressUrl(chainId: string, address: string): string {
  return `${explorers[chainId]}/address/${address}`;
}

/** short abbreviates a hash or address for tables; the full value is always available on copy. */
export function short(value: string): string {
  return value.length <= 14 ? value : `${value.slice(0, 6)}…${value.slice(-4)}`;
}
