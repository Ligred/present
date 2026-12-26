import { describe, expect, it, vi } from "vite-plus/test";
import { photoAddress } from "../src/features/profile/photo-field.js";

vi.mock("../src/auth/supabase.js", () => ({ supabase: {} }));

describe("the link to a person's photo", () => {
  it.each([
    ["", null],
    ["  ", null],
    ["https://img.example.test/me.jpg", "https://img.example.test/me.jpg"],
    [" img.example.test/me.jpg ", "https://img.example.test/me.jpg"],
    // a page that is itself https shows no picture from http
    ["http://img.example.test/me.jpg", undefined],
    ["javascript:alert(1)", undefined],
    ["data:image/png;base64,AA==", undefined],
    ["not an address", undefined],
  ])("%j: %j", (text, address) => {
    expect(photoAddress(text)).toBe(address);
  });
});
