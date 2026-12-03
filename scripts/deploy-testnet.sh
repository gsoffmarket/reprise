#!/usr/bin/env bash
# Deploys one Reprise instance to Ethereum Sepolia, Base Sepolia and Reactive Lasna with the Foundry
# keystore account named in REPRISE_ACCOUNT (default: reprise-deployer). Each step is skipped when the
# manifest already records its result, so a failed run can simply be re-run.
#
# Funding defaults are sized from measured costs: Lasna base fee is 100 gwei, a reaction costs about
# 0.015 lREACT and Cron100 ticks roughly 800 times a day; Base Sepolia callbacks cost a fraction of that.
set -euo pipefail

account="${REPRISE_ACCOUNT:-reprise-deployer}"
# Unattended runs read the keystore password from a file the operator created (mode 600); without it,
# Foundry prompts as usual. The password itself never appears in this script or its output.
password_file="${REPRISE_PASSWORD_FILE:-$HOME/.foundry/$account.password}"
signer=(--account "$account")
[ -f "$password_file" ] && signer+=(--password-file "$password_file")
# Forge needs the broadcaster's address up front; reading it from the keystore would ask for the
# password one extra time.
deployer="${REPRISE_DEPLOYER:?set REPRISE_DEPLOYER to the address of $account}"
reactive_funding="${REPRISE_REACTIVE_FUNDING:-10ether}"
executor_funding="${REPRISE_EXECUTOR_FUNDING:-0.02ether}"
root="$(cd "$(dirname "$0")/.." && pwd)"
manifest="$root/deployments/testnet/manifest.json"
system=0x8888888888888888888888888888888888888888
base_proxy=0x476F44b11F5C942c58f4c8E3d0300E5710743585
endpoint=0x6EDCE65403992e310A62460808c4b910D972f10f

cd "$root/packages/contracts"

# A step counts as done only if its address is recorded *and* has code: Forge writes the manifest
# during simulation, so a broadcast that later fails would otherwise look complete.
recorded() {
  local address
  address="$(jq -r ".$1 // empty" "$manifest")"
  [ -n "$address" ] && [ "$(cast codesize "$address" --rpc-url "$2")" != "0" ]
}

# Gas comes from each chain's own node (--skip-simulation). Sepolia now charges far more to create
# contract code than Forge's local EVM assumes: the node estimated 8.1M gas for the demo sender where
# Forge simulated about 1.2M, and two broadcasts ran out of gas.
# Extra arguments are passed to forge script.
step() {
  local function_name="$1" rpc="$2"
  shift 2
  echo "deploy: $function_name on $rpc"
  forge script script/Deploy.s.sol --sig "$function_name()" --rpc-url "$rpc" "${signer[@]}" \
    --sender "$deployer" --broadcast --slow --skip-simulation "$@"
}

# Lasna's RPC rejects any transaction whose maximum fee exceeds 1 lREACT. Forge's default fee cap
# (twice the 100 gwei base fee) on the padded 5M-gas reactive deploy came to 1.01, so the price is
# pinned just above the base fee instead.
lasna_gas_price=(--with-gas-price 150gwei --priority-gas-price 1gwei)

recorded registry base_sepolia || step base base_sepolia
# Forge's script runner forks the chain locally, and public Sepolia RPCs intermittently refuse the
# block it asks for. The sender is a single contract, so it is created directly instead.
if ! recorded demoSender sepolia; then
  echo "deploy: source on sepolia"
  receiver="$(jq -r .demoReceiver "$manifest")"
  sender="$(forge create src/demo/RecoveryDemoSender.sol:RecoveryDemoSender --rpc-url sepolia \
    "${signer[@]}" --broadcast --json --constructor-args \
    "$endpoint" "$deployer" 84532 40245 "$endpoint" "$receiver" | jq -r .deployedTo)"
  jq --arg sender "$sender" '.demoSender = $sender' "$manifest" > "$manifest.tmp" && mv "$manifest.tmp" "$manifest"
  cast send "$sender" 'setPeer(uint32,bytes32)' 40245 "$(cast to-uint256 "$receiver")" \
    --rpc-url sepolia "${signer[@]}"
fi
if ! recorded reactive lasna; then
  step reactive lasna "${lasna_gas_price[@]}"
  echo "deploy: funding reactive contract reserves with $reactive_funding"
  cast send "$system" 'depositTo(address)' "$(jq -r .reactive "$manifest")" \
    --value "$reactive_funding" --rpc-url lasna "${signer[@]}"
fi
if ! recorded executor base_sepolia; then
  step destination base_sepolia
  echo "deploy: funding executor reserves with $executor_funding"
  cast send "$base_proxy" 'depositTo(address)' "$(jq -r .executor "$manifest")" \
    --value "$executor_funding" --rpc-url base_sepolia "${signer[@]}"
  step activate lasna "${lasna_gas_price[@]}"
fi

echo "deploy: complete"
jq . "$manifest"
