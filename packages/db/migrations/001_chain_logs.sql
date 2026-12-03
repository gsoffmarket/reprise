-- Reprise's read model stores decoded chain logs and derives every message's state from them on read.
-- There are no projection tables to drift from the chain: rebuilding means re-indexing.

CREATE TABLE chain_cursors (
    chain_id bigint PRIMARY KEY,
    next_block bigint NOT NULL CHECK (next_block >= 0),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE chain_logs (
    chain_id bigint NOT NULL,
    block_number bigint NOT NULL,
    block_hash text NOT NULL CHECK (block_hash ~ '^0x[0-9a-f]{64}$'),
    block_time timestamptz NOT NULL,
    tx_hash text NOT NULL CHECK (tx_hash ~ '^0x[0-9a-f]{64}$'),
    log_index integer NOT NULL CHECK (log_index >= 0),
    address text NOT NULL CHECK (address ~ '^0x[0-9a-f]{40}$'),
    event_name text NOT NULL CHECK (length(event_name) BETWEEN 1 AND 64),
    -- Decoded arguments; uint256 and friends are stored as decimal strings.
    args jsonb NOT NULL,
    -- Correlation keys, filled when the event carries them.
    message_id text CHECK (message_id ~ '^0x[0-9a-f]{64}$'),
    guid text CHECK (guid ~ '^0x[0-9a-f]{64}$'),
    src_eid bigint,
    sender text CHECK (sender ~ '^0x[0-9a-f]{64}$'),
    nonce numeric(20, 0),
    observed_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (chain_id, tx_hash, log_index)
);

CREATE INDEX chain_logs_message ON chain_logs (message_id) WHERE message_id IS NOT NULL;
CREATE INDEX chain_logs_guid ON chain_logs (guid) WHERE guid IS NOT NULL;
CREATE INDEX chain_logs_channel ON chain_logs (src_eid, sender, nonce) WHERE nonce IS NOT NULL;
CREATE INDEX chain_logs_event ON chain_logs (event_name, block_time DESC);
