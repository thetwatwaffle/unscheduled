import { describe, expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { LocationDataAgreement } from "@/components/location-data-agreement";

describe("Location Data Agreement", () => {
  it("opens from a non-submitting button and shows the owner's wording with the right mail links", () => {
    let submitted = 0;
    render(<form onSubmit={(e) => { e.preventDefault(); submitted += 1; }}><input aria-label="name" defaultValue="typed" /><LocationDataAgreement /></form>);
    const link = screen.getByRole("button", { name: "Location Data Agreement" });
    expect(link.getAttribute("type")).toBe("button");
    expect(screen.queryByRole("dialog")).toBeNull();
    const before = window.location.href;
    fireEvent.click(link);
    const dialog = screen.getByRole("dialog");
    expect(submitted).toBe(0);
    expect(window.location.href).toBe(before);
    expect((screen.getByLabelText("name") as HTMLInputElement).value).toBe("typed");
    const text = dialog.textContent ?? "";
    expect(text).toContain("By logging in, you are in agreement to allow TRSHub to temporarily obtain your precise GPS location data to be used as a check against a custom database.");
    expect(text).toContain("For more information regarding the contents of that database...");
    expect(text).toContain("Subject line: Location Database Check Info");
    expect(text).toContain("Location data is NEVER STORED except momentarily. Only long enough for the database check to complete which immediately after deletes it from the temporary memory. In general, the only information that is stored is your IP Address which is automatically removed after 6-months.");
    expect(text).toContain("After you are past the login portal, you may turn your location data off and use the website freely. TRSHub staff thank you for your cooperation and allowing us to do this location check to ensure the safety of the community as a whole.");
    expect(text).toContain("\"Trust isn't assumed. It's Verified\"");
    expect(text).toContain("- The Reference Standard Team");
    expect(text).toContain("Questions? Comments? Concerns? Contact: Support@trshub.info");
    expect(screen.getByRole("link", { name: "Admin@trshub.info" }).getAttribute("href")).toBe("mailto:Admin@trshub.info?subject=Location%20Database%20Check%20Info");
    expect(screen.getByRole("link", { name: "Support@trshub.info" }).getAttribute("href")).toBe("mailto:Support@trshub.info");
    fireEvent.click(screen.getByRole("button", { name: /close/i }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect((screen.getByLabelText("name") as HTMLInputElement).value).toBe("typed");
  });
});
