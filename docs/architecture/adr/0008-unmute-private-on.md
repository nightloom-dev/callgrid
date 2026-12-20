# ADR-0008: Tile unmute is a private "on", handled by the engine

- Status: accepted
- Date: 2026-12-20

## Context

Muting Switchboard enables `$0-only` mode, and unmuting returns to `paid` mode. Jitsi does not let a moderator turn on
someone else's microphone, and there is no "ask to unmute" event without AV moderation. ADR-0004 assigned unmute to a
private message `"on"`, but did not specify who handles it: `brain` ignores `chat.received` with `toKey`, and `Bot` in
`engine` cannot turn its own audio track back on. After a remote Mute the tile stays muted forever.

## Options

1. **Engine**: a private `"on"` to a tile → the bot turns its own local audio track back on (Jitsi allows self-unmute) →
   the engine sends `tile.muted {muted:false, by}`. `brain` gets the same event as from Mute and already
   handles it (`setZeroOnly(false)`, `host.mute(key,false)`). The protocol contract does not change.
2. **brain**: handles `chat.received` with `toKey` and the text `"on"`, and treats the tile as unmuted itself. The bot's track
   stays muted in Jitsi: in the room UI the tile shows a crossed-out microphone and the expert's voice is not heard.
3. Wait for a Jitsi ask-to-unmute event: not available without AV moderation.

## Decision

Option 1. In `src/modules/engine/core.ts` (`wire`), a private message to a tile equal to `"on"` (case-insensitive, edge whitespace
trimmed) does not go to `chat.received`: the engine calls `bot.unmute?.()` and sends `tile.muted` with `muted:false` and
`by` = the sender. `Bot.unmute` (`engine/jitsi-bot.ts`) calls `unmute()` on the local audio track. A self-unmute without
an actor is still not reported by `onMuted`; only the `"on"` branch sends the event, with no duplicate. `"on"` to a tile that was not
muted sends no event. Other private messages go to `chat.received` with `toKey`, as before.

## Consequences

- Invariants: none (covered by engine unit tests and live e2e unmute tests).
- Dependencies: none.
- Affected modules and contracts: `engine` (`Bot.unmute`, `wire`); the `src/contracts/` protocol does not change.
  `e2e/stand.ts`: `robot.api` sends a private `"on"` to the tile.
