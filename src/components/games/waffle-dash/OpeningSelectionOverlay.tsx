import { useEffect, useRef, useState, type ReactNode } from "react";

import { sfx } from "@/games/waffle-dash/audio";
import { getCharacter, visibleCharacters } from "@/games/waffle-dash/characters";
import { getTrackDef, TRACKS } from "@/games/waffle-dash/tracks";
import { OutfitPreview } from "./OutfitPreview";
import { OUTFIT_PACK_PRICE_LABEL, OUTFIT_SLOTS, WEARABLE_CHARACTERS, isPackCharacterId, lookId, packOnSale } from "@/games/waffle-dash/outfits";
import { cn } from "@/lib/utils";
import { ArcadeButton, CharacterAvatar, ItemIcon, SoundButton, useDialogFocus } from "./ui";

/** The in-game outfit shop: what the member owns and wears, and how to pay. Payment code stays outside the game. */
export interface OutfitShop {
  /** Characters whose pack the member owns; undefined while loading. */
  owned: ReadonlySet<string> | undefined;
  /** The outfit the member currently wears on their selected character. */
  selectedOutfitId: string | null;
  /** False while packs are not on sale for this member. */
  canBuy: boolean;
  onWear: (characterId: string, outfitId: string | null) => void;
  /** The payment form for one pack; calls back once the payment has gone through. */
  renderCheckout: (characterId: string, onPaid: () => void) => ReactNode;
  /** Asks the page to look for the newly paid pack. */
  onPaid: () => void;
}

/**
 * Temporary opening experiment: character first, track second. The ordinary lobby remains
 * untouched underneath, so the page can stop passing `openingSelection` to remove this overlay.
 */
export function OpeningSelectionOverlay({
  playerName,
  selectedCharacterId,
  selectedTrackId,
  racesFinished = 0,
  soundOn,
  onToggleSound,
  onCharacter,
  onTrack,
  onClose,
  outfits,
}: {
  playerName: string;
  selectedCharacterId: string;
  selectedTrackId: string;
  racesFinished?: number;
  soundOn: boolean;
  onToggleSound: () => void;
  onCharacter: (characterId: string) => void;
  onTrack: (trackId: string) => void;
  onClose: () => void;
  /** Without it the Character outfits button is not shown. */
  outfits?: OutfitShop | undefined;
}) {
  const boxRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  useDialogFocus(boxRef, onClose);
  const [step, setStep] = useState<"character" | "outfits" | "track">("character");
  useEffect(() => {
    if (bodyRef.current) bodyRef.current.scrollTop = 0;
  }, [step]);
  const [characterChoice, setCharacterChoice] = useState(getCharacter(selectedCharacterId).id);
  const [trackChoice, setTrackChoice] = useState(getTrackDef(selectedTrackId).id);
  const character = getCharacter(characterChoice);
  // The outfit previewed on the chosen character. Only an owned one is kept when leaving this screen.
  const [outfitChoice, setOutfitChoice] = useState<string | null>(outfits?.selectedOutfitId ?? null);
  const [paying, setPaying] = useState(false);
  const [paid, setPaid] = useState(false);
  const ownsChoice = Boolean(outfits?.owned?.has(character.id));
  const wearable = WEARABLE_CHARACTERS.has(character.id);
  // Only an owned outfit is drawn on the runner; an outfit being tried on is shown as a still picture instead.
  const previewLook = wearable && outfitChoice && ownsChoice ? lookId(character.id, outfitChoice) : character.id;
  const pickCharacter = (id: string) => {
    setCharacterChoice(id);
    setOutfitChoice(id === getCharacter(selectedCharacterId).id ? outfits?.selectedOutfitId ?? null : null);
    setPaying(false);
    setPaid(false);
  };
  const leaveOutfits = () => {
    if (!ownsChoice) setOutfitChoice(null);
    setPaying(false);
    setStep("character");
  };
  const track = getTrackDef(trackChoice);

  const finishCharacter = () => {
    if (characterChoice !== getCharacter(selectedCharacterId).id) onCharacter(characterChoice);
    if (outfits && ownsChoice && wearable) outfits.onWear(characterChoice, outfitChoice);
    setStep("track");
  };

  const finishTrack = () => {
    if (trackChoice !== getTrackDef(selectedTrackId).id) onTrack(trackChoice);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/75 p-3 sm:p-6">
      <div className="mx-auto flex max-h-full w-full max-w-6xl items-center justify-center">
        <div
          ref={boxRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby="wd-opening-selection-title"
          aria-describedby="wd-opening-selection-help"
          tabIndex={-1}
          className="wd-card animate-pop-in flex max-h-[calc(100dvh-1.5rem)] min-h-0 w-full flex-col overflow-hidden rounded-3xl border-4 border-foreground bg-card p-3 shadow-chunk focus-visible:outline-hidden sm:max-h-[calc(100dvh-3rem)] sm:p-5"
        >
          <div className="flex items-center justify-between gap-2">
            <ArcadeButton size="md" className="px-3 text-sm" onClick={onClose} aria-label="Close selection">
              Skip
            </ArcadeButton>
            <div className="flex items-center gap-1 font-display text-xs uppercase sm:text-sm" aria-label={`Step ${step === "track" ? "2 of 2: track" : "1 of 2: character"}`}>
              <span className={cn("rounded-full border-2 border-foreground px-2 py-1", step !== "track" ? "bg-secondary" : "bg-muted text-muted-foreground")}>1 Character</span>
              <span aria-hidden>→</span>
              <span className={cn("rounded-full border-2 border-foreground px-2 py-1", step === "track" ? "bg-secondary" : "bg-muted text-muted-foreground")}>2 Track</span>
            </div>
            <SoundButton on={soundOn} onToggle={onToggleSound} />
          </div>

          <header className="wd-bevel mx-auto mt-4 max-w-3xl rounded-2xl border-4 border-foreground bg-primary px-3 py-3 text-center shadow-chunk-sm">
            <h2 id="wd-opening-selection-title" className="arcade-title text-4xl leading-none text-secondary uppercase sm:text-6xl">
              {step === "character" ? "Runner select" : step === "outfits" ? "Character outfits" : "Track select"}
            </h2>
          </header>
          <div ref={bodyRef} className="min-h-0 overflow-y-auto">
          <p id="wd-opening-selection-help" className="mx-auto mt-3 max-w-2xl text-center text-sm text-muted-foreground">
            {step === "character"
              ? `Choose ${playerName}'s look. Tap a portrait to preview it, then Done; track selection comes next.`
              : step === "outfits"
              ? `Tap an outfit to try it on ${character.name}. Outfits are looks only and never change the race.`
              : "Character chosen. Now pick a course, then Done to return to the race lobby."}
          </p>

          {step === "character" ? (
            <div className="mt-4 grid items-start gap-4 lg:grid-cols-[minmax(13rem,0.9fr)_minmax(19rem,1.35fr)_minmax(11rem,0.7fr)]">
              <section className="wd-well grid min-w-0 grid-cols-[auto_minmax(0,1fr)] items-center gap-2 rounded-3xl border-4 border-foreground bg-accent/25 p-3 text-center lg:flex lg:flex-col" aria-label="Character preview">
                <div className="bg-gingham flex items-center justify-center rounded-2xl border-2 border-foreground lg:w-full">
                  <CharacterAvatar characterId={previewLook} size={208} className="max-h-32 max-w-32 sm:max-h-40 sm:max-w-40 lg:max-h-52 lg:max-w-52" />
                </div>
                <div className="min-w-0">
                  <p className="font-display text-xs tracking-wide text-muted-foreground uppercase lg:mt-2">{playerName} races as</p>
                  <h3 className="font-display text-xl leading-tight break-words uppercase lg:text-2xl">{character.name}</h3>
                  <p className="mt-1 text-xs text-muted-foreground sm:text-sm">{character.blurb}</p>
                </div>
                {outfits && isPackCharacterId(character.id) && (
                  <ArcadeButton variant="syrup" size="md" className="col-span-2 w-full text-sm" onClick={() => { sfx.click(); setStep("outfits"); }}>
                    Character outfits
                  </ArcadeButton>
                )}
              </section>

              <ul className="grid grid-cols-3 gap-2 p-1 sm:grid-cols-4 lg:grid-cols-3 xl:grid-cols-4" aria-label="Characters">
                {visibleCharacters(racesFinished).map((c) => {
                  const ready = c.status === "ready";
                  const on = c.id === characterChoice;
                  return (
                    <li key={c.id}>
                      <button
                        type="button"
                        disabled={!ready}
                        aria-pressed={ready ? on : undefined}
                        {...(on ? { "data-autofocus": true } : {})}
                        onClick={() => {
                          sfx.voice(c.id);
                          pickCharacter(c.id);
                        }}
                        className={cn(
                          "flex size-full min-h-24 flex-col items-center justify-center gap-0.5 rounded-xl border-[3px] p-1.5 text-center focus-visible:ring-4 focus-visible:ring-ring/60 focus-visible:outline-hidden",
                          ready ? "wd-bevel border-foreground shadow-chunk-sm active:translate-y-0.5" : "border-dashed border-border",
                          on ? "bg-secondary" : ready ? "bg-card" : "bg-muted",
                        )}
                      >
                        {ready ? <CharacterAvatar characterId={c.id} size={52} /> : <span aria-hidden className="font-display text-3xl">?</span>}
                        <span className="font-display text-xs leading-tight uppercase sm:text-sm">{c.name}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>

              <aside className="wd-bevel rounded-3xl border-4 border-foreground bg-primary p-3 text-primary-foreground" aria-label="Race stats">
                <h3 className="text-center font-display text-2xl uppercase">Race stats</h3>
                <div className="mt-2 space-y-3">
                  {["Speed", "Boost", "Handling"].map((label) => (
                    <div key={label}>
                      <div className="flex justify-between gap-2 font-display text-sm uppercase"><span>{label}</span><span>Equal</span></div>
                      <div className="mt-1 grid grid-cols-5 gap-1" aria-hidden>
                        {Array.from({ length: 5 }, (_, i) => <span key={i} className="h-3 rounded-sm border border-foreground bg-secondary" />)}
                      </div>
                    </div>
                  ))}
                </div>
                <p className="mt-4 text-center text-sm">Looks only. Every runner uses exactly the same racing physics.</p>
              </aside>
            </div>
          ) : step === "outfits" && outfits ? (
            <div className="mx-auto mt-4 grid max-w-4xl items-start gap-4 md:grid-cols-[minmax(12rem,0.8fr)_minmax(0,1.6fr)]">
              <section className="wd-well flex flex-col items-center gap-2 rounded-3xl border-4 border-foreground bg-accent/25 p-3 text-center" aria-label="Outfit preview">
                <div className="bg-gingham flex w-full items-center justify-center rounded-2xl border-2 border-foreground">
                  {wearable && outfitChoice && !ownsChoice
                    ? <OutfitPreview characterId={character.id} outfitId={outfitChoice} size={208} className="max-h-40 max-w-40 md:max-h-52 md:max-w-52" />
                    : <CharacterAvatar characterId={previewLook} size={208} className="max-h-40 max-w-40 md:max-h-52 md:max-w-52" />}
                </div>
                <h3 className="font-display text-xl leading-tight break-words uppercase">{character.name}</h3>
                <p className="text-sm text-muted-foreground" role="status">
                  {!wearable
                    ? "These outfits are still being drawn. Coming soon."
                    : ownsChoice
                    ? "You own this pack. Tap an outfit to wear it."
                    : paid
                    ? "Payment received. Unlocking your pack…"
                    : `Five outfits for ${OUTFIT_PACK_PRICE_LABEL}. Try them on before you buy.`}
                </p>
              </section>
              <div className="min-w-0">
                {paying && !ownsChoice ? (
                  <div>
                    {outfits.renderCheckout(character.id, () => { setPaying(false); setPaid(true); outfits.onPaid(); })}
                    <ArcadeButton size="md" className="mt-3 w-full" onClick={() => setPaying(false)}>Cancel payment</ArcadeButton>
                  </div>
                ) : (
                  <>
                    <ul className="grid grid-cols-2 gap-2 p-1 sm:grid-cols-3" aria-label="Outfits">
                      {[{ id: null as string | null, name: "No outfit" }, ...OUTFIT_SLOTS].map((o) => {
                        const on = o.id === outfitChoice;
                        return (
                          <li key={o.id ?? "none"}>
                            <button
                              type="button"
                              disabled={!wearable}
                              aria-pressed={on}
                              onClick={() => { sfx.click(); setOutfitChoice(o.id); }}
                              className={cn(
                                "flex size-full min-h-24 flex-col items-center justify-center gap-0.5 rounded-xl border-[3px] p-1.5 text-center focus-visible:ring-4 focus-visible:ring-ring/60 focus-visible:outline-hidden",
                                wearable ? "wd-bevel border-foreground shadow-chunk-sm active:translate-y-0.5" : "border-dashed border-border",
                                on ? "bg-secondary" : wearable ? "bg-card" : "bg-muted",
                              )}
                            >
                              {wearable ? <CharacterAvatar characterId={lookId(character.id, o.id ?? undefined)} size={56} /> : <span aria-hidden className="font-display text-3xl">?</span>}
                              <span className="font-display text-xs leading-tight uppercase sm:text-sm">{o.name}</span>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                    {!ownsChoice && !paid && (
                      outfits.canBuy && packOnSale(character.id)
                        ? <ArcadeButton variant="primary" size="lg" className="mt-3 w-full" onClick={() => { sfx.click(); setPaying(true); }}>Buy pack · {OUTFIT_PACK_PRICE_LABEL}</ArcadeButton>
                        : <p className="mt-3 text-center font-display text-sm tracking-wide text-muted-foreground uppercase">Coming soon — not on sale yet</p>
                    )}
                  </>
                )}
              </div>
            </div>
          ) : (
            <div className="mx-auto mt-5 grid max-w-4xl gap-4 sm:grid-cols-2" role="group" aria-label="Tracks">
              {TRACKS.map((t) => {
                const on = t.id === trackChoice;
                return (
                  <button
                    key={t.id}
                    type="button"
                    aria-pressed={on}
                    onClick={() => {
                      sfx.unlock();
                      sfx.click();
                      setTrackChoice(t.id);
                    }}
                    className={cn(
                      "wd-bevel flex min-h-56 flex-col items-center justify-center rounded-3xl border-4 border-foreground p-4 text-center shadow-chunk-sm transition-transform active:translate-y-0.5 focus-visible:outline-hidden focus-visible:ring-4 focus-visible:ring-ring/60",
                      on ? "bg-secondary text-secondary-foreground" : "bg-card text-foreground",
                    )}
                  >
                    <span className="flex items-center justify-center gap-2" aria-hidden>
                      <ItemIcon kind="jam" size={52} trackId={t.id} />
                      <ItemIcon kind="bacon" size={52} trackId={t.id} />
                      <ItemIcon kind="butter" size={52} trackId={t.id} />
                    </span>
                    <span className="mt-3 font-display text-3xl uppercase">{t.name}</span>
                    <span className="mt-1 font-display text-sm tracking-wide uppercase">{t.tagline}</span>
                    <span className="mt-2 text-sm">{t.blurb}</span>
                  </button>
                );
              })}
            </div>
          )}
          </div>

          <div className="mt-3 flex shrink-0 flex-col-reverse justify-center gap-2 border-t-2 border-border pt-3 sm:flex-row">
            {step === "track" && <ArcadeButton size="lg" onClick={() => setStep("character")}>Back</ArcadeButton>}
            <ArcadeButton variant="butter" size="xl" className="min-w-48" onClick={step === "character" ? finishCharacter : step === "outfits" ? leaveOutfits : finishTrack}>
              {step === "outfits" ? "Back to runners" : "Done"}
            </ArcadeButton>
          </div>
          {step === "track" && <p className="mt-2 shrink-0 text-center text-xs text-muted-foreground">Next: {track.name}. You can add other players in the lobby before starting.</p>}
        </div>
      </div>
    </div>
  );
}
