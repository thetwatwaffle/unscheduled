import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

const download = vi.fn();
const createSignedUrl = vi.fn();
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { storage: { from: (bucket: string) => ({ download: (path: string) => download(bucket, path), createSignedUrl }) } },
}));

import { PrivateApplicationImage, PrivateEvidenceFile } from "@/components/private-evidence";

describe("private evidence viewing", () => {
  beforeEach(() => {
    download.mockReset(); createSignedUrl.mockReset();
    URL.createObjectURL = vi.fn(() => "blob:evidence");
    URL.revokeObjectURL = vi.fn();
  });
  afterEach(cleanup);

  it("fetches shipping evidence with the reviewer's session only when opened, never as a shareable link", async () => {
    download.mockResolvedValue({ data: new Blob(["x"], { type: "image/png" }), error: null });
    render(<PrivateEvidenceFile path="vendor/order/file.png" />);
    expect(download).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Open private evidence" }));
    expect((await screen.findByAltText("Private shipping evidence")).getAttribute("src")).toBe("blob:evidence");
    expect(download).toHaveBeenCalledWith("order-shipping", "vendor/order/file.png");
    expect(createSignedUrl).not.toHaveBeenCalled();
  });

  it("refuses a file that is not an accepted image or PDF", async () => {
    download.mockResolvedValue({ data: new Blob(["<script>"], { type: "text/html" }), error: null });
    render(<PrivateEvidenceFile path="vendor/order/file.png" />);
    fireEvent.click(screen.getByRole("button", { name: "Open private evidence" }));
    expect((await screen.findByRole("alert")).textContent).toContain("could not be opened");
    expect(URL.createObjectURL).not.toHaveBeenCalled();
  });

  it("shows an error when access has been removed", async () => {
    download.mockResolvedValue({ data: null, error: new Error("denied") });
    render(<PrivateApplicationImage path="a/b.png" alt="Sales evidence" enabled />);
    expect((await screen.findByRole("alert")).textContent).toContain("unavailable");
  });

  it("does not fetch application screenshots until the application is opened", () => {
    render(<PrivateApplicationImage path="a/b.png" alt="Sales evidence" enabled={false} />);
    expect(download).not.toHaveBeenCalled();
  });
});
