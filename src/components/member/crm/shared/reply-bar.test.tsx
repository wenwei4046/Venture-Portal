/** The compact reply bar keeps four columns, so the rows of a table line up (the owner, 2026-11-28: "整齐排列"). */
import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import { ReplyBar } from "./reply-bar";

describe("the compact reply bar", () => {
  it("draws replied · appt · won · no reply in four columns, empty where there is none", () => {
    const { container } = render(<ReplyBar replied={["a", "b"]} noReply={["c"]} compact />);
    const slots = [...container.querySelectorAll("[data-reply-slot]")];
    expect(slots.map(s => s.textContent)).toEqual(["2", "", "", "1"]);
    expect(new Set(slots.map(s => (s as HTMLElement).style.width)).size).toBe(1);
  });
  it("with words keeps its line as before", () => {
    const { container } = render(<ReplyBar replied={["a"]} noReply={["c"]} />);
    expect(container.querySelectorAll("[data-reply-slot]").length).toBe(0);
    expect(container.textContent).toContain("1replied");
  });
});
