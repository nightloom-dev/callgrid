# callgrid

A video call instead of a chat window. One person joins a real Jitsi Meet room and types a request in the
call chat. The model answers in OpenUI Lang, and each component of the answer joins the call as its own
participant tile: its "webcam" is a drawn chart, card or map. Data comes from Monid tools: they knock on the
Lobby (waiting room) with a price tag, and the person presses `Admit` or `Deny`. All control goes through the
standard Jitsi buttons (`Mute`, `Kick`, Poll, reactions, chat). No other people take part: the call itself
is the interface.

**Live demo:** https://193-7-203-168.sslip.io/callgrid/

Hackathon project for Burn The Chat (Wildcard track, Best Use of Monid).

## Run locally

Requires Node 24 and Docker (for the local Jitsi).

```bash
npm ci
cp .env.example .env     # keys and URLs go only in the local .env (it is in .gitignore)
npm run jitsi:dev        # local Jitsi
npm run dev -- --fake-llm --fake-monid   # no keys needed: the session runs on recordings
npm run dev              # live: needs ANTHROPIC_API_KEY and MONID_API_KEY in .env
```

The launcher listens on `PORT`; the "Start my call" button creates a session and opens the Jitsi room.
Checks: `npm test`, `npm run e2e`, `npm run build`.

## Demo

- **Scenario A.** A request in the call chat brings component tiles into the call; a Monid tool knocks on
  the Lobby with a price tag, `Admit` starts a real run, `Deny` costs `$0.00`. `Mute` on a filter tile
  recalculates the neighbouring charts without the LLM, `Kick` on a tool tile switches to an alternative
  (failover).
- **Scenario B.** A follow-up in the chat or a Poll changes `$state`: the map and the route are rebuilt;
  `Mute` on `MonidSwitchboard` turns on `$0-only` mode. Share the link with a second person: they knock on
  the Lobby.

## Stack and architecture

TypeScript on Node, Jitsi Meet, OpenUI Lang, Anthropic SDK, Monid. Modules, boundaries and flows:
[docs/architecture/ARCHITECTURE.md](docs/architecture/ARCHITECTURE.md).
