import { describe, expect, it } from "vitest"
import { isSameChannel, mergeSameChannelNames, normalizeChannelName } from "./channel-match"
import { parseFileName } from "./html"

describe("parseFileName for saved YouTube pages", () => {
  it.each([
    ["Music , Falz - YouTube.html", "Falz"],
    ["Music , Mr Eazi - YouTube.html", "Mr Eazi"],
    ["Music, Burna Boy (YouTube).html", "Burna Boy"],
  ])("%s -> channel %s", (fileName, channel) => {
    expect(parseFileName(fileName)).toEqual({ category: "Music", channelName: channel })
  })
})

describe("isSameChannel", () => {
  it.each([
    ["Falz", "FalzVEVO"],
    ["Falz", "Falz"],
    ["Falz - YouTube", "FalzVEVO"], // older exports kept the " - YouTube" suffix
    ["Mr Eazi", "MrEaziVEVO"],
    ["Burna Boy", "Burna Boy Official"],
    ["CKay", "CKay TV"],
    ["Asake", "Asake - Topic"],
    ["Tems", "TEMS"],
    ["Rema", "Rema Official Channel"],
  ])("%s matches %s", (expected, actual) => {
    expect(isSameChannel(expected, actual)).toBe(true)
  })

  it.each([
    ["Falz", "Burna Boy"],
    ["Mr Eazi", "Davido"],
    ["CKay", "Wizkid"],
  ])("%s does not match %s", (expected, actual) => {
    expect(isSameChannel(expected, actual)).toBe(false)
  })

  it("matches everything when the page's channel is unknown", () => {
    expect(isSameChannel("Unknown Channel", "Anyone")).toBe(true)
    expect(isSameChannel("", "Anyone")).toBe(true)
  })

  it("never removes the whole name", () => {
    expect(normalizeChannelName("VEVO")).toBe("vevo")
    expect(normalizeChannelName("TV")).toBe("tv")
  })
})

describe("mergeSameChannelNames", () => {
  it("merges an artist's channels into the plainest name", () => {
    const map = mergeSameChannelNames(["FireboyDMLVEVO", "Fireboy DML", "Fireboy DML - YouTube", "FireboyDMLVEVO"])
    expect(map.get("FireboyDMLVEVO")).toBe("Fireboy DML")
    expect(map.get("Fireboy DML - YouTube")).toBe("Fireboy DML")
    expect(map.get("Fireboy DML")).toBe("Fireboy DML")
  })

  it("uses the clean name even when only the VEVO and YouTube-titled names appear", () => {
    const map = mergeSameChannelNames(["FalzVEVO", "Falz - YouTube"])
    expect(map.get("FalzVEVO")).toBe("Falz")
    expect(map.get("Falz - YouTube")).toBe("Falz")
  })

  it("keeps different artists apart", () => {
    const map = mergeSameChannelNames(["Davido", "Burna Boy", "DavidoVEVO"])
    expect(map.get("DavidoVEVO")).toBe("Davido")
    expect(map.get("Burna Boy")).toBe("Burna Boy")
  })
})
