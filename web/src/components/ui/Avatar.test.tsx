// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { Avatar, AvatarCredit, initials, pickAvatar } from "./Avatar";

afterEach(cleanup);

const photo = { avatarPath: "/avatars/officials/a.webp", avatarCredit: "Setneg, Public domain, Wikimedia Commons", avatarSourceUrl: "https://commons.wikimedia.org/wiki/File:A.jpg" };
const logo = { logoPath: "/avatars/institutions/bnpb.webp", logoCredit: "BNPB, CC0, Wikimedia Commons", logoSourceUrl: "https://commons.wikimedia.org/wiki/File:B.svg" };

describe("pickAvatar (photo -> logo -> initials)", () => {
  it("prefers the official photo", () => {
    expect(pickAvatar({ ...photo, ...logo })).toMatchObject({ kind: "photo", src: photo.avatarPath, credit: photo.avatarCredit });
  });
  it("falls back to the institution logo", () => {
    expect(pickAvatar({ avatarPath: null, ...logo })).toMatchObject({ kind: "logo", src: logo.logoPath, sourceUrl: logo.logoSourceUrl });
  });
  it("falls back to initials when there is no image", () => {
    expect(pickAvatar({})).toEqual({ kind: "initials" });
    expect(pickAvatar({ avatarPath: null, logoPath: null })).toEqual({ kind: "initials" });
  });
});

describe("initials", () => {
  it.each([
    ["Brigjen TNI Honi Havana", "HH"],
    ["Irjen Pol. Johnny Eddizon Isir", "JI"],
    ["Kombes Pol Pipit Subiyanto", "PS"],
    ["AKBP Rizka Aprianti", "RA"],
    ["Lukman F. Laisa", "LL"],
    ["Guswanto", "G"],
    ["JPPI", "JP"],
    ["Pemerintah daerah", "PD"],
    ["NEA Singapura (pernyataan lembaga)", "NS"],
    ["Pol", "P"],
    ["", "?"],
  ])("%s -> %s", (name, want) => {
    expect(initials(name)).toBe(want);
  });
});

describe("<Avatar>", () => {
  it("renders the photo round with the name as alt text", () => {
    render(<Avatar name="Pejabat A" images={{ ...photo, ...logo }} size={28} />);
    const img = screen.getByRole("img", { name: "Pejabat A" });
    expect(img.tagName).toBe("IMG");
    expect(img.className).toContain("rounded-full");
    expect(img.getAttribute("width")).toBe("28");
  });

  it("renders a logo fallback on a white square chip, even for a person", () => {
    render(<Avatar name="Pejabat B" images={logo} />);
    const img = screen.getByRole("img", { name: "Pejabat B" });
    expect(img.className).toContain("bg-white");
    expect(img.className).not.toContain("rounded-full");
  });

  it("renders a monogram on a neutral surface; institutions use the abbr and a square", () => {
    render(<Avatar name="Jaringan Pemantau Pendidikan Indonesia" monogram="JPPI" institution size={64} />);
    const m = screen.getByRole("img", { name: "Jaringan Pemantau Pendidikan Indonesia" });
    expect(m.tagName).toBe("SPAN");
    expect(m.textContent).toBe("JP");
    expect(m.className).toContain("bg-sunken");
    expect(m.className).not.toContain("rounded-full");
  });
});

describe("<AvatarCredit>", () => {
  it("credits the image actually shown and links the Commons page", () => {
    render(<AvatarCredit images={{ avatarPath: null, ...logo }} />);
    const a = screen.getByRole("link");
    expect(a.textContent).toBe("Logo: BNPB, CC0, Wikimedia Commons");
    expect(a.getAttribute("href")).toBe(logo.logoSourceUrl);
    expect(a.getAttribute("rel")).toContain("noopener");
  });

  it("prefixes photos with Foto and renders nothing for monograms", () => {
    const { container, rerender } = render(<AvatarCredit images={photo} />);
    expect(container.textContent).toBe("Foto: Setneg, Public domain, Wikimedia Commons");
    rerender(<AvatarCredit images={{}} />);
    expect(container.textContent).toBe("");
  });

  it("does not link non-https sources", () => {
    render(<AvatarCredit images={{ ...photo, avatarSourceUrl: "javascript:alert(1)" }} />);
    expect(screen.queryByRole("link")).toBeNull();
  });
});
