import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { CopyTemplate } from "../../../src/app/pi/CopyTemplate.js";
import { stubClipboard } from "./support.js";

const button = () => screen.getByRole("button", { name: "Copy template: X" });
/** Presses, and lets the clipboard answer. */
const press = () => act(async () => { fireEvent.click(button()); });
const wait = (ms: number) => act(() => { vi.advanceTimersByTime(ms); });

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

describe("CopyTemplate", () => {
  it("copies the text, says so for two seconds, and builds it only when pressed", async () => {
    const writeText = stubClipboard();
    const text = vi.fn(() => "{}");
    render(<CopyTemplate label="Copy template: X" text={text} />);
    expect(button()).toHaveTextContent(/^Copy$/);
    expect(text).not.toHaveBeenCalled();
    await press();
    expect(writeText).toHaveBeenCalledExactlyOnceWith("{}");
    expect(button()).toHaveTextContent(/^Copied$/);
    wait(1_999);
    expect(button()).toHaveTextContent(/^Copied$/);
    wait(1);
    expect(button()).toHaveTextContent(/^Copy$/);
  });

  it.each([["Copied", "{}"], ["Copy failed", null]])("announces %s beside the button, and clears it after two seconds", async (words, text) => {
    stubClipboard();
    render(<CopyTemplate label="Copy template: X" text={() => text} />);
    const status = screen.getByRole("status");
    expect(button()).not.toContainElement(status);
    expect(status).toBeEmptyDOMElement();
    await press();
    expect(status).toHaveTextContent(new RegExp(`^${words}$`));
    wait(1_999);
    expect(status).not.toBeEmptyDOMElement();
    wait(1);
    expect(status).toBeEmptyDOMElement();
  });

  it("counts the two seconds from the last press", async () => {
    stubClipboard();
    render(<CopyTemplate label="Copy template: X" text={() => "{}"} />);
    await press();
    wait(1_500);
    await press();
    wait(1_500);
    expect(button()).toHaveTextContent(/^Copied$/);
  });

  it("says when the browser refuses, or has no clipboard to offer", async () => {
    stubClipboard().mockRejectedValue(new Error("denied"));
    render(<CopyTemplate label="Copy template: X" text={() => "{}"} />);
    await press();
    expect(button()).toHaveTextContent(/^Copy failed$/);
    wait(2_000);
    expect(button()).toHaveTextContent(/^Copy$/);
    // As on a page not served over https.
    Object.defineProperty(navigator, "clipboard", { value: undefined, configurable: true });
    await press();
    expect(button()).toHaveTextContent(/^Copy failed$/);
  });

  it("fails without touching the clipboard when there is no template", async () => {
    const writeText = stubClipboard();
    render(<CopyTemplate label="Copy template: X" text={() => null} />);
    await press();
    expect(button()).toHaveTextContent(/^Copy failed$/);
    expect(writeText).not.toHaveBeenCalled();
  });

  it("keeps the press from the row it is in", async () => {
    stubClipboard();
    const onRow = vi.fn();
    render(<div onClick={onRow}><CopyTemplate label="Copy template: X" text={() => "{}"} /></div>);
    await press();
    expect(onRow).not.toHaveBeenCalled();
  });
});
