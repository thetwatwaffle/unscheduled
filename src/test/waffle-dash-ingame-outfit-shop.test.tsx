import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { OpeningSelectionOverlay, type OutfitShop } from "@/components/games/waffle-dash/OpeningSelectionOverlay";
import { OUTFIT_SLOTS, packOnSale } from "@/games/waffle-dash/outfits";

vi.mock("@/games/waffle-dash/audio", () => ({
  sfx: { enabled: true, unlock: vi.fn(), click: vi.fn(), pause: vi.fn(), best: vi.fn(), podium: vi.fn(), voice: vi.fn() },
}));

const noop = () => undefined;
const firstOutfit = OUTFIT_SLOTS[0]!;

beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function shop(overrides: Partial<OutfitShop> = {}): OutfitShop {
  return {
    owned: new Set<string>(),
    selectedOutfitId: null,
    canBuy: true,
    onWear: vi.fn(),
    onPaid: vi.fn(),
    renderCheckout: (characterId, onPaid) => <button type="button" onClick={onPaid}>Pay for {characterId}</button>,
    ...overrides,
  };
}

function open(outfits: OutfitShop | undefined) {
  render(
    <OpeningSelectionOverlay playerName="Ann" selectedCharacterId="classic-waffle" selectedTrackId="breakfast-table" soundOn onToggleSound={noop} onCharacter={noop} onTrack={noop} onClose={noop} outfits={outfits} />,
  );
}
const dialog = () => screen.getByRole("dialog");
const press = (name: string | RegExp) => fireEvent.click(within(dialog()).getByRole("button", { name }));

describe("in-game outfit shop", () => {
  it("sells only packs whose outfits can be worn", () => {
    expect(packOnSale("classic-waffle")).toBe(true);
    expect(packOnSale("kryptic")).toBe(true);
    expect(packOnSale("santa-waffle")).toBe(false);
    expect(packOnSale("crusader")).toBe(false);
    expect(packOnSale("nobody")).toBe(false);
  });

  it("shows Character outfits under the preview only when the shop is available", () => {
    open(undefined);
    expect(within(dialog()).queryByRole("button", { name: "Character outfits" })).toBeNull();
    cleanup();
    open(shop());
    expect(within(dialog()).getByRole("button", { name: "Character outfits" })).toBeTruthy();
  });

  it("lets an owner switch outfits and wears the choice on Done", () => {
    const onWear = vi.fn();
    open(shop({ owned: new Set(["classic-waffle"]), onWear }));
    press("Character outfits");
    expect(within(dialog()).queryByRole("button", { name: /Buy pack/ })).toBeNull();
    press(firstOutfit.name);
    press("Back to runners");
    press("Done");
    expect(onWear).toHaveBeenCalledExactlyOnceWith("classic-waffle", firstOutfit.id);
  });

  it("lets a member try on an outfit but never wear one they have not paid for", () => {
    const onWear = vi.fn();
    open(shop({ onWear }));
    press("Character outfits");
    press(firstOutfit.name);
    press("Back to runners");
    press("Done");
    expect(onWear).not.toHaveBeenCalled();
  });

  it("opens payment in the game and reports a finished payment", () => {
    const onPaid = vi.fn();
    open(shop({ onPaid }));
    press("Character outfits");
    press(/Buy pack/);
    press("Pay for classic-waffle");
    expect(onPaid).toHaveBeenCalledOnce();
    expect(within(dialog()).queryByRole("button", { name: /Buy pack/ })).toBeNull();
  });

  it("offers no Buy button when sales are closed", () => {
    open(shop({ canBuy: false }));
    press("Character outfits");
    expect(within(dialog()).queryByRole("button", { name: /Buy pack/ })).toBeNull();
  });

  it("sells another character's pack from that character's preview", () => {
    open(shop());
    press(/Kryptic/i);
    press("Character outfits");
    press(/Buy pack/);
    expect(within(dialog()).getByRole("button", { name: "Pay for kryptic" })).toBeTruthy();
  });
});
