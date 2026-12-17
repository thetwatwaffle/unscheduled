import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createAutosaveQueue, useFieldAutosave } from "@/hooks/use-field-autosave";
import { AutosaveStatus } from "@/components/autosave-status";

afterEach(cleanup);
describe("field autosave", () => {
  it("saves on leaving a text field, not on each keystroke, including reverting to the original value", async () => {
    const save = vi.fn(async () => {});
    function Form() {
      const auto = useFieldAutosave(save);
      return <form onBlur={auto.onBlur} onChange={auto.onChange}><label>Bio<textarea name="bio" defaultValue="Original" /></label><AutosaveStatus status={auto.status} error={auto.error} /></form>;
    }
    render(<Form />);
    const field = screen.getByLabelText("Bio");
    fireEvent.focus(field); fireEvent.blur(field);
    expect(save).not.toHaveBeenCalled();
    fireEvent.change(field, { target: { value: "Updated" } });
    expect(save).not.toHaveBeenCalled();
    fireEvent.blur(field);
    await screen.findByText("Saved automatically.");
    expect(save).toHaveBeenLastCalledWith("bio", "Updated");
    fireEvent.change(field, { target: { value: "Original" } }); fireEvent.blur(field);
    await waitFor(() => expect(save).toHaveBeenLastCalledWith("bio", "Original"));
  });

  it("never autosaves passwords, PINs, passphrases or file inputs", async () => {
    const save = vi.fn(async () => {});
    function Form() {
      const auto = useFieldAutosave(save);
      return <form onBlur={auto.onBlur} onChange={auto.onChange}>{["password", "pin", "passphrase"].map(name => <input key={name} aria-label={name} name={name} />)}<input aria-label="Photo" name="photo" type="file" /></form>;
    }
    render(<Form />);
    for (const name of ["password", "pin", "passphrase"]) { const field = screen.getByLabelText(name); fireEvent.change(field, { target: { value: "private" } }); fireEvent.blur(field); }
    fireEvent.blur(screen.getByLabelText("Photo"));
    await act(async () => {});
    expect(save).not.toHaveBeenCalled();
  });

  it("serializes rapid writes and suppresses duplicate successful writes", async () => {
    let release: () => void = () => {};
    const gate = new Promise<void>(resolve => { release = resolve; });
    const writes: unknown[] = [];
    const queue = createAutosaveQueue(async (_key, value) => { if (value === "first") await gate; writes.push(value); });
    const first = queue.enqueue("bio", "first"), second = queue.enqueue("bio", "second");
    await Promise.resolve(); expect(writes).toEqual([]);
    release(); await Promise.all([first, second]);
    await queue.enqueue("bio", "second");
    expect(writes).toEqual(["first", "second"]);
  });

  it("keeps typing after a failed save and retries the same value", async () => {
    const save = vi.fn().mockRejectedValueOnce(new Error("Connection lost. Retry." )).mockResolvedValue(undefined);
    function Form() { const auto = useFieldAutosave(save); return <form onBlur={auto.onBlur} onChange={auto.onChange}><label>Store bio<textarea name="bio" /></label><AutosaveStatus status={auto.status} error={auto.error} /></form>; }
    render(<Form />);
    const field = screen.getByLabelText("Store bio");
    fireEvent.change(field, { target: { value: "Keep my work" } }); fireEvent.blur(field);
    await screen.findByRole("alert"); expect(field).toHaveValue("Keep my work");
    fireEvent.blur(field); await screen.findByText("Saved automatically.");
    expect(save).toHaveBeenCalledTimes(2); expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});