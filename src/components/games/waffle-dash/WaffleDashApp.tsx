import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { sfx } from "@/games/waffle-dash/audio";
import {
  addPlayer,
  advanceTurn,
  backToLobby,
  characterIdOf,
  enforceOutfits,
  lookIdOf,
  setOutfit,
  emptyParty,
  movePlayer,
  parseParty,
  recordRun,
  removePlayer,
  runVerdict,
  setCharacter,
  setTrack,
  startParty,
  trackIdOf,
  STORAGE_KEY,
  withMemberPlayer,
  type Party,
} from "@/games/waffle-dash/party";
import { isCharacterUnlocked } from "@/games/waffle-dash/characters";
import { WEARABLE_CHARACTERS } from "@/games/waffle-dash/outfits";
import type { AccountRecord, RaceProgress } from "@/games/waffle-dash/records";
import { GameScreen } from "./GameScreen";
import { HowToPlay } from "./HowToPlay";
import { OpeningSelectionOverlay, type OutfitShop } from "./OpeningSelectionOverlay";
import { Handoff, Lobby, Podium, RunResultScreen } from "./screens";
import { ConfirmDialog, UnlockDialog, WaffleHero } from "./ui";

const SOUND_KEY = "waffle-dash:sound";
const SEEN_KEY = "waffle-dash:seen-how-to";

const NO_PACKS: ReadonlySet<string> = new Set();
type View = { kind: "party" } | { kind: "race"; run: number } | { kind: "result"; timeMs: number };

export function WaffleDashApp({
  memberId,
  memberName,
  record,
  progress,
  onMemberCharacter,
  onTrack,
  ownedPacks,
  outfitShop,
  openingSelection = false,
}: {
  memberId: string;
  memberName: string;
  record?: AccountRecord | undefined;
  /** The member's finished-race count, which unlocks the secret character. */
  progress?: RaceProgress | undefined;
  /** Tells the page which character the member races as, so their account best follows it. */
  onMemberCharacter?: ((characterId: string) => void) | undefined;
  /** Tells the page which track the party races, so the account best shown and saved is that track's. */
  onTrack?: ((trackId: string) => void) | undefined;
  /** Characters whose outfit pack the member owns; undefined while that is still loading. Guests never wear outfits. */
  ownedPacks?: ReadonlySet<string> | undefined;
  /** How the in-game outfit shop takes payment; without it the shop button is not shown. */
  outfitShop?: Pick<OutfitShop, "canBuy" | "renderCheckout" | "onPaid"> | undefined;
  /** Temporary character-then-track experiment; the original lobby remains the default. */
  openingSelection?: boolean;
}) {
  const member = { id: memberId, name: memberName };
  const storageKey = `${STORAGE_KEY}:${memberId}`;
  const [loaded, setLoaded] = useState(false);
  const [storedParty, setParty] = useState<Party>(emptyParty);
  // Until the member's packs are known, nothing is drawn in an outfit: a saved or edited outfit never shows unverified.
  const party = useMemo(() => (ownedPacks ? storedParty : enforceOutfits(storedParty, memberId, NO_PACKS)), [storedParty, ownedPacks, memberId]);
  const [view, setView] = useState<View>({ kind: "party" });
  const [soundOn, setSoundOn] = useState(true);
  const [help, setHelp] = useState<null | "info" | "before-start">(null);
  const [ask, setAsk] = useState<null | "end" | "clear">(null);
  const [selectionOpen, setSelectionOpen] = useState(openingSelection);
  const ids = useRef(0);
  const firstScreen = useRef(true);

  // Browser storage is read after hydration so the server and first client render match.
  useEffect(() => {
    try {
      setParty(withMemberPlayer(parseParty(window.localStorage.getItem(storageKey)), { id: memberId, name: memberName }));
      const on = window.localStorage.getItem(SOUND_KEY) !== "off";
      setSoundOn(on);
      sfx.enabled = on;
    } catch {
      // storage unavailable: play without saving
      setParty(withMemberPlayer(emptyParty(), { id: memberId, name: memberName }));
    }
    setLoaded(true);
  }, [storageKey, memberId, memberName]);

  useEffect(() => {
    if (!loaded) return;
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(storedParty));
    } catch {
      // ignore
    }
  }, [storedParty, loaded, storageKey]);

  useEffect(() => {
    window.scrollTo(0, 0);
    // The button that led here is gone, so keyboard and screen-reader users would be dropped at
    // the top of the page: put them on the new screen instead. Never on first load, never mid-race.
    if (firstScreen.current) {
      if (loaded) firstScreen.current = false;
      return;
    }
    if (view.kind === "race") return;
    const active = document.activeElement;
    if (active && active !== document.body) return;
    document.querySelector<HTMLElement>("[data-wd-screen]")?.focus({ preventScroll: true });
  }, [view.kind, party.phase, party.turn, loaded]);

  // Leaving the game silences it; the next tap inside the game wakes the sound again.
  useEffect(() => () => sfx.pause(), []);

  const toggleSound = useCallback(() => {
    setSoundOn((on) => {
      const next = !on;
      sfx.enabled = next;
      try {
        window.localStorage.setItem(SOUND_KEY, next ? "on" : "off");
      } catch {
        // ignore
      }
      if (next) {
        sfx.unlock();
        sfx.click();
      }
      return next;
    });
  }, []);

  const tap = () => {
    sfx.unlock();
    sfx.click();
  };

  const beginParty = () => {
    setParty((p) => startParty(p));
    setView({ kind: "party" });
  };

  const current = party.players[party.turn];
  const memberPlayer = party.players.find((p) => p.id === memberId);
  const memberCharacter = memberPlayer ? characterIdOf(memberPlayer) : null;
  useEffect(() => {
    if (loaded && memberCharacter) onMemberCharacter?.(memberCharacter);
  }, [loaded, memberCharacter, onMemberCharacter]);

  // Once ownership is known, take off any outfit the member does not own (a removed pack, or an edited save).
  useEffect(() => {
    if (loaded && ownedPacks) setParty((p) => enforceOutfits(p, memberId, ownedPacks));
  }, [loaded, ownedPacks, memberId]);
  const canOutfit = Boolean(memberCharacter && ownedPacks?.has(memberCharacter) && WEARABLE_CHARACTERS.has(memberCharacter));
  const changeOutfit = (outfitId: string | null) => {
    if (!canOutfit) return;
    tap();
    setParty((p) => setOutfit(p, memberId, outfitId));
  };

  // From the character screen: the character may have just changed, so ownership is checked for the one named.
  const wearOutfit = (characterId: string, outfitId: string | null) => {
    if (!ownedPacks?.has(characterId)) return;
    setParty((p) => {
      const me = p.players.find((q) => q.id === memberId);
      return me && characterIdOf(me) === characterId ? setOutfit(p, memberId, outfitId) : p;
    });
  };

  const trackId = trackIdOf(party);
  useEffect(() => {
    if (loaded) onTrack?.(trackId);
  }, [loaded, trackId, onTrack]);

  const changeCharacter = (id: string, characterId: string) => {
    if (!isCharacterUnlocked(characterId, progress?.racesFinished ?? 0)) return;
    tap();
    setParty((p) => setCharacter(p, id, characterId));
  };
  const changeTrack = (id: string) => {
    tap();
    setParty((p) => setTrack(p, id));
  };

  // The pop-up waits for the result screen, so it never covers a race in progress.
  const celebrating = Boolean(progress?.celebrate) && view.kind !== "race";
  useEffect(() => {
    if (celebrating) sfx.best();
  }, [celebrating]);

  if (!loaded) {
    return (
      <main className="bg-gingham flex min-h-dvh flex-col items-center justify-center gap-3 px-4 text-center">
        <WaffleHero size={150} />
        <h1 className="arcade-title text-6xl leading-none text-secondary uppercase sm:text-7xl">Waffle Dash</h1>
        <p className="font-display tracking-wide text-muted-foreground uppercase">Setting the table…</p>
      </main>
    );
  }

  let screen;
  if (view.kind === "race" && current) {
    screen = (
      <GameScreen
        key={view.run}
        playerName={current.name}
        characterId={lookIdOf(current)}
        trackId={trackId}
        turnLabel={party.players.length === 1 ? "Your run" : `Runner ${party.turn + 1} of ${party.players.length}`}
        soundOn={soundOn}
        onToggleSound={toggleSound}
        // Only the signed-in member's own race is timed by the site; guests stay local.
        onRaceStart={current.id === memberId ? record?.begin : undefined}
        onFinish={(timeMs, log) => {
          if (runVerdict(recordRun(party, current.id, timeMs), current.id, timeMs).leads) sfx.best();
          setParty((p) => recordRun(p, current.id, timeMs));
          // Only the signed-in member's own finished run goes to their account; guests stay local.
          if (current.id === memberId) {
            // The recorded race goes along: the site replays it, saves its own time and counts the race.
            record?.submit(timeMs, log);
          }
          setView({ kind: "result", timeMs });
        }}
        onQuit={() => {
          tap();
          setView({ kind: "party" });
        }}
      />
    );
  } else if (view.kind === "result" && current) {
    screen = (
      <RunResultScreen
        party={party}
        player={current}
        timeMs={view.timeMs}
        account={current.id === memberId ? record : undefined}
        next={party.players[party.turn + 1] ?? null}
        onNext={() => {
          tap();
          if (!party.players[party.turn + 1]) sfx.podium();
          setParty((p) => advanceTurn(p));
          setView({ kind: "party" });
        }}
        onRetry={() => {
          tap();
          setView({ kind: "race", run: Date.now() });
        }}
      />
    );
  } else if (party.phase === "handoff" && current) {
    screen = (
      <Handoff
        party={party}
        player={current}
        account={current.id === memberId ? record : undefined}
        onGo={() => {
          tap();
          setView({ kind: "race", run: Date.now() });
        }}
        onHelp={() => {
          tap();
          setHelp("info");
        }}
        onQuit={() => {
          tap();
          setAsk("end");
        }}
      />
    );
  } else if (party.phase === "podium") {
    screen = (
      <Podium
        party={party}
        onRematch={() => {
          tap();
          beginParty();
        }}
        onNewParty={() => {
          tap();
          setParty(setTrack(withMemberPlayer(emptyParty(), member), trackId));
        }}
      />
    );
  } else {
    screen = (
      <Lobby
        party={party}
        memberId={memberId}
        account={record}
        racesFinished={progress?.racesFinished ?? 0}
        soundOn={soundOn}
        onToggleSound={toggleSound}
        onAdd={(name) => {
          tap();
          ids.current += 1;
          const id = `p${Date.now().toString(36)}${ids.current}`;
          setParty((p) => addPlayer(p, id, name));
        }}
        onRemove={(id) => {
          if (id === memberId) return;
          tap();
          setParty((p) => removePlayer(p, id));
        }}
        onCharacter={changeCharacter}
        onOutfit={canOutfit ? changeOutfit : undefined}
        onTrack={changeTrack}
        onMove={(id, dir) => {
          tap();
          setParty((p) => movePlayer(p, id, dir));
        }}
        onStart={() => {
          tap();
          let seen = false;
          try {
            seen = window.localStorage.getItem(SEEN_KEY) === "1";
          } catch {
            // ignore
          }
          if (seen) beginParty();
          else setHelp("before-start");
        }}
        onClear={() => {
          tap();
          setAsk("clear");
        }}
        onHelp={() => {
          tap();
          setHelp("info");
        }}
      />
    );
  }

  const opening = selectionOpen && view.kind === "party" && party.phase === "lobby" && !help && !ask && !celebrating;

  return (
    <>
      {opening && memberPlayer ? (
        <OpeningSelectionOverlay
          playerName={memberPlayer.name}
          selectedCharacterId={characterIdOf(memberPlayer)}
          selectedTrackId={trackId}
          racesFinished={progress?.racesFinished ?? 0}
          soundOn={soundOn}
          onToggleSound={toggleSound}
          onCharacter={(characterId) => changeCharacter(memberId, characterId)}
          onTrack={changeTrack}
          outfits={outfitShop ? { ...outfitShop, owned: ownedPacks, selectedOutfitId: memberPlayer.outfitId ?? null, onWear: wearOutfit } : undefined}
          onClose={() => {
            tap();
            setSelectionOpen(false);
          }}
        />
      ) : screen}
      {help && (
        <HowToPlay
          trackId={trackId}
          closeLabel={help === "before-start" ? "Got it — let's race" : "Got it"}
          onClose={() => {
            tap();
            try {
              window.localStorage.setItem(SEEN_KEY, "1");
            } catch {
              // ignore
            }
            if (help === "before-start") beginParty();
            setHelp(null);
          }}
        />
      )}
      {celebrating && (
        <UnlockDialog
          onClose={() => {
            tap();
            progress?.dismissCelebration();
          }}
        />
      )}
      {ask && (
        <ConfirmDialog
          title={ask === "end" ? "End this party?" : "Start a new party?"}
          confirmLabel={ask === "end" ? "End party" : "Clear the table"}
          cancelLabel={ask === "end" ? "Keep racing" : "Keep these players"}
          onCancel={() => {
            tap();
            setAsk(null);
          }}
          onConfirm={() => {
            tap();
            setParty((p) => (ask === "end" ? backToLobby(p) : setTrack(withMemberPlayer(emptyParty(), member), trackId)));
            setAsk(null);
          }}
        >
          {ask === "end"
            ? "Times recorded so far will be cleared. Players stay on the list."
            : "This removes the other players and all times from this device. You stay on the list."}
        </ConfirmDialog>
      )}
    </>
  );
}
