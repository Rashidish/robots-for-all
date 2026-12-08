# ADR-0024: Build together rooms

- **Status:** Accepted (follows the Build together spec §5, approved in principle 2026-12-02)
- **Date:** 2026-12-08
- **Decider:** Rashid Ishmail (spec); Claude Code (how)

## Context
Build together (`docs/specs/build-together.md`, BT-A) lets members of one class, team, family group
or school staff see the same block program live on their own phones, with one driver at a time,
pointing, picture messages and Run together. The spec (§5) asks for a Worker on `/rooms/` with a
Durable Object per room, the membership checked on every join, no program kept after a room closes,
and later short-lived tokens for the live sessions media server (voice, BT-B and BT-C). CLAUDE.md:
secrets only in Workers, each Worker holding one kind of secret, least privilege, same origin, low
data, no new dependencies.

## Options considered
| Option | Notes |
|---|---|
| A. Supabase Realtime channels | Rejected: rules about who drives, Ask for control and the one-to-one safeguard would live on the phones, where anyone can change them |
| B. Peer-to-peer WebRTC data channels | Rejected: children's phones would see each other's addresses (spec §6), and it needs a signalling server anyway |
| C. A CRDT library (Yjs and its server) | Rejected: one driver at a time needs no merging; a new dependency and more bytes on the phone |
| D. **A Worker on `/rooms/` with one Durable Object per room**, relaying the driver's Blockly change events | Chosen |

## Decision
- `apps/rooms` (route `robotsforall.org.za/rooms/*`) is the only holder of the rooms binding and of
  `ROOM_KEY`, which signs join tickets and room QR codes (and, from BT-B, media-server tokens).
- **Joining:** the phone asks `POST /rooms/ticket` with its own session (a learner's or an adult's).
  The service asks the database **as that person** (`room_join`, migration 0120), which checks the
  platform, organisation, class and child switches and that the person is in the circle, and opens a
  room when none is named. The service then signs a 60-second ticket naming the room and the person.
  Browsers can't send headers with a WebSocket, so the WebSocket (`/rooms/ws/<room>?ticket=`) carries
  the ticket, checked before the room's Durable Object is reached.
- **Room QR codes** are signed for 10 minutes and name the room and its circle; scanning one still goes
  through `room_join`, so a copied code is useless to anyone outside the circle.
- **The room** (`room.ts`, plain code with tests) keeps the people in it and the driver's latest
  program snapshot **in memory only**; nothing is written to Durable Object storage. It relays the
  driver's change events in order, refuses changes from anyone else, runs Ask for control (30 seconds),
  pointing, the six picture messages (ids, never text), Run together (a seed), and Report. Rooms hold
  4 learners and 5 people, and last at most 2 hours.
- **Safeguarding:** an adult who isn't a guardian of a child in the room may only be in a class or team
  room while at least two learners are there; if it drops to one, that adult is moved out. Staff rooms
  are adults only.
- **When the room empties** it tells the database (`room_closed`, service role): peak members, member
  minutes and reports. The opener and invitations are forgotten; `room_log` keeps counts and times
  only. The daily job closes any room a stopped service left open (`close_stale_rooms`).
- No WebSocket hibernation for now: a room stays awake only while people are connected, and keeping
  state in memory is simpler to check. Revisit if Durable Object duration costs show up in monitoring.

## Consequences
- Edits cost a few small WebSocket messages; Durable Objects bill by use, and an empty room costs
  nothing.
- If a room's object is restarted, everyone reconnects (BT-12) and the driver sends a fresh snapshot.
- A switch turned off stops new joins at once; closing rooms already open when a switch goes off
  comes with the teacher and back-office screens (BT-A3), which re-check the switches while a room is
  open.
- Voice (BT-B, BT-C) adds media-server tokens signed here, after LS-1 chooses the media server
  (ADR-0022).
