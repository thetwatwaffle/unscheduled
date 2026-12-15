# Waffle Dash: best times saved to the member's TRS account

## What I checked first
- This draft has its own separate test database; nothing here touches the live app or its data.
- The earlier Waffle Dash polish and depth work is on the main project (commit 7089b51 is in main's history) and in this draft, so nothing is being overwritten or assumed.
- Waffle Dash today: the engine produces one exact finish time per completed run (`finishMs`, fixed 120-steps-per-second simulation, fixed course seed, 3 laps). Results live only in the browser, per account, and are wiped at the start of every new round, so there is no long-term best time anywhere yet and nothing old to import.
- The signed-in member's account UUID already reaches the game from the protected page (`myAccountOptions` -> `memberId`); additional players are local guests with made-up local ids.
- Database conventions in the 86 existing migrations: tables reference `profiles(id)` with cascade delete, row-level security on every member table, a restrictive "active session" policy (`member_session_active()`), sensitive writes done through session-checked database functions, and "View as member" sessions refused for writes (`current_session_is_view_as()`).

## What members will see
- Lobby and handoff screen: "Your account best: 0:43.210" for the signed-in member, "No account best yet" before their first finish, a quiet "Loading your best time..." while it loads, and "Couldn't load your account best" with a Retry button if it fails. The game stays fully playable in every case.
- After the member's own finished run:
  - Faster than the stored time (or first ever): "New account best - saved" only after the database confirms it.
  - Not faster: "Your account best still stands: ...".
  - Save failed or offline: "Not saved to your account" with a "Try saving again" button; the run still counts for the local round. The pending time is kept in memory for that visit and retried on demand or when the connection returns; it is never shown as saved until confirmed.
- Additional local players: unchanged. Their names and times stay on the device for that round only and show no account wording.
- No leaderboard, no other members' times, no ranking between accounts.

## Rules
1. Only a run that the engine marked finished is submitted; quitting, pausing out or leaving mid-race submits nothing.
2. Only the run of the player whose id equals the signed-in account UUID is submitted. Guest runs never call the database.
3. The stored time changes only when the new time is strictly faster. This is enforced in the database, not just on the screen.
4. Records are keyed by account UUID + track + character. Today that is one track and one character; future ones get their own records with no redesign.
5. Runs made during an admin "View as member" session are not saved, so an admin's run can never land on a member's record.
6. Times come from the member's browser and are treated as a personal record only. Light sanity limits apply (whole milliseconds, above zero, no longer than the game's own time limit); nothing claims the time is verified or cheat-proof.
7. Deleting an account deletes its records.

## Build steps
1. One new database change in this draft (recorded with the project's normal migration tool, never run directly on the live app): the records table, its access rules and one save function.
2. Game ids: add `TRACK_ID` and `CHARACTER_ID` constants beside the engine for the current default track and character.
3. A small records module (`src/games/waffle-dash/records.ts` + a query helper) that loads the member's best and submits a finished run, returning "saved / not faster / failed".
4. Wire into `WaffleDashApp`: load on open, submit in `onFinish` only for the member's own run, pass status to the lobby, handoff and result screens.
5. Wording changes on those three screens only; no gameplay, rendering, audio or control changes.
6. Tests: member run saves and guest run does not; slower time leaves the record alone; failed save shows "Not saved" and never "saved"; loading and error states; plus database checks in this draft with two test members (member A cannot read or change member B's record, signed-out callers get nothing, slower time is ignored, view-as session is refused).
7. Update the Games notes and `src/games/AGENTS.md` with the new rule.

## Technical details
```text
public.waffle_dash_records
  user_id       uuid  -> profiles(id) ON DELETE CASCADE
  track_id      text
  character_id  text
  best_time_ms  integer  CHECK (> 0 AND <= game hard limit)
  achieved_at   timestamptz
  created_at / updated_at
  PRIMARY KEY (user_id, track_id, character_id)
```
- RLS enabled. `SELECT` policy: `user_id = auth.uid()` for `authenticated`. Restrictive policy `member_session_active()` for all commands, matching other member tables. `anon` has no access.
- No `INSERT`/`UPDATE`/`DELETE` grant to browser roles. Writes go only through `record_waffle_dash_run(_track_id, _character_id, _time_ms)`: SECURITY DEFINER with fixed `search_path`, takes the user from `auth.uid()` only (no user id parameter), refuses signed-out, inactive and view-as sessions, accepts only the known track/character ids, validates the time range, then `INSERT ... ON CONFLICT DO UPDATE ... WHERE excluded.best_time_ms < current`, and returns the stored best plus whether it improved. Execute revoked from PUBLIC/anon, granted to `authenticated`.
- Why a function for writes rather than own-row write policies: a plain update policy cannot enforce "only faster", and this matches how the project already handles session-checked writes.
- Browser side uses the existing signed-in browser client and TanStack Query (`ensureQueryData` in the route loader, cache updated from the function's reply). The record query is cleared with the other private caches on sign-out by the existing root handler.
- Accepting this draft later would carry the new table and function into the app; the draft's test rows never move. Nothing is accepted, merged or published as part of this task.

## Out of scope
Characters, extra tracks, store, purchases, payments, analytics/telemetry, leaderboards, anti-cheat, and any change to login, existing tables or existing access rules.

## Assumptions (tell me if any is wrong; none blocks the build)
- Staff and admins get no screen for viewing members' game times.
- Members get no "reset my best time" button in this task.
- One row per member per track and character (the best only); no history of every run is kept.
