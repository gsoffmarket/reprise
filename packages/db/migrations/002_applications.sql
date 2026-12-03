-- Applications found on chain: a genuine Reprise registry, the executor and reactive contract bound to
-- it, and the route it recovers. The indexer discovers them from the registry's first policy event.
CREATE TABLE applications (
    registry text PRIMARY KEY CHECK (registry ~ '^0x[0-9a-f]{40}$'),
    executor text NOT NULL CHECK (executor ~ '^0x[0-9a-f]{40}$'),
    reactive text NOT NULL CHECK (reactive ~ '^0x[0-9a-f]{40}$'),
    sender text NOT NULL CHECK (sender ~ '^0x[0-9a-f]{40}$'),
    receiver text NOT NULL CHECK (receiver ~ '^0x[0-9a-f]{40}$'),
    lane_id text NOT NULL CHECK (lane_id ~ '^0x[0-9a-f]{64}$'),
    registered_block bigint NOT NULL CHECK (registered_block >= 0),
    registered_at timestamptz NOT NULL
);

CREATE INDEX applications_lane ON applications (lane_id);
