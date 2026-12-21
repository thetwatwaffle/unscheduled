import { describe, expect, it } from "vitest";
import { CHAT_COLORS, parseChatBody, parseChatInline, rainbowLetters, safeChatLink } from "@/lib/chat-format";

describe("group chat formatting", () => {
  it("offers twelve colours and colours !blue!test!!", () => {
    expect(CHAT_COLORS).toHaveLength(12);
    expect(parseChatInline("!blue!test!!")).toEqual([{ t: "color", color: "blue", c: [{ t: "text", v: "test" }] }]);
  });

  it("leaves an unknown colour as typed", () => {
    expect(parseChatInline("!beige!test!!")).toEqual([{ t: "text", v: "!beige!test!!" }]);
  });

  it("underlines __test__", () => {
    expect(parseChatInline("__test__")).toEqual([{ t: "underline", c: [{ t: "text", v: "test" }] }]);
  });

  it("tells italic, bold and bold+italic apart", () => {
    expect(parseChatInline("*a*")[0]!.t).toBe("italic");
    expect(parseChatInline("**a**")[0]!.t).toBe("bold");
    expect(parseChatInline("***a***")[0]!.t).toBe("bolditalic");
    expect(parseChatInline("2 * 3 * 4")).toEqual([{ t: "text", v: "2 * 3 * 4" }]);
  });

  it("makes three header sizes, only at the start of a line", () => {
    expect(parseChatBody("# a\n## b\n### c\n#general").map((block) => block.t)).toEqual(["h1", "h2", "h3", "p"]);
  });

  it("links [text](example.com) to the site and refuses non-web links", () => {
    expect(parseChatInline("[text](example.com)")).toEqual([{ t: "link", href: "https://example.com/", c: [{ t: "text", v: "text" }] }]);
    expect(safeChatLink("javascript:alert(1)")).toBeNull();
    expect(safeChatLink("data:text/html,hi")).toBeNull();
    expect(parseChatInline("[x](javascript:alert(1))")[0]!.t).toBe("text");
  });

  it("marks > and >> lines as the two greentext levels", () => {
    expect(parseChatBody(">one\n>> two\nplain").map((block) => block.t)).toEqual(["quote1", "quote2", "p"]);
  });

  it("gives each rainbow character its own colour", () => {
    expect(parseChatInline("?rainbow?text??")).toEqual([{ t: "rainbow", v: "text" }]);
    const letters = rainbowLetters("ab c");
    expect(letters.map((letter) => letter.ch).join("")).toBe("ab c");
    expect(letters[0]!.color).not.toBe(letters[1]!.color);
    expect(letters[2]!.color).toBeNull();
  });

  it("combines formats and keeps plain messages unchanged", () => {
    expect(parseChatInline("**!red!hi!!**")).toEqual([{ t: "bold", c: [{ t: "color", color: "red", c: [{ t: "text", v: "hi" }] }] }]);
    expect(parseChatBody("hello there")).toEqual([{ t: "p", c: [{ t: "text", v: "hello there" }] }]);
  });
});
