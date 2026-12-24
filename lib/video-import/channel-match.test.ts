import { describe, expect, it } from "vitest"
import { isSameChannel, mergeSameChannelNames, normalizeChannelName } from "./channel-match"
import { parseFileName, parseHtmlImport, youtubeChannelPageName } from "./html"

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

  it("merges a Vevo channel named after the artist's longer name (TeknoMilesVEVO -> Tekno)", () => {
    const map = mergeSameChannelNames(["Tekno", "TeknoMilesVEVO", "TeknoMilesVEVO"])
    expect(map.get("TeknoMilesVEVO")).toBe("Tekno")
    expect(map.get("Tekno")).toBe("Tekno")
  })

  it("merges WizkidAyoVEVO into Wizkid, and keeps Burna Boy apart", () => {
    const map = mergeSameChannelNames(["Wizkid", "WizkidAyoVEVO", "Burna Boy"])
    expect(map.get("WizkidAyoVEVO")).toBe("Wizkid")
    expect(map.get("Burna Boy")).toBe("Burna Boy")
  })

  it("does not let a very short name swallow longer ones", () => {
    const map = mergeSameChannelNames(["Ayo", "Ayo Jay"])
    expect(map.get("Ayo")).toBe("Ayo")
    expect(map.get("Ayo Jay")).toBe("Ayo Jay")
  })
})

describe("youtubeChannelPageName", () => {
  const channelPage = (title: string, url = "https://www.youtube.com/channel/UCvrQdOvBRW-ycBQ32o1BCQw") =>
    `<html><head><title>(4743) ${title} - YouTube</title><link rel="canonical" href="${url}"><meta property="og:title" content="${title}"></head><body>` +
    `<a href="https://www.youtube.com/watch?v=aaaaaaaaaaa">Song</a></body></html>`

  it("reads the saved channel's YouTube name from the page", () => {
    expect(youtubeChannelPageName(channelPage("Fireboy DML"))).toBe("Fireboy DML")
    expect(youtubeChannelPageName(channelPage("Mr Eazi", "https://www.youtube.com/@mreazi"))).toBe("Mr Eazi")
  })

  it("ignores pages that are not a channel page", () => {
    expect(youtubeChannelPageName(channelPage("black dress", "https://www.youtube.com/results?search_query=x"))).toBeNull()
  })

  it("uses the page's channel name over a lowercase file name", () => {
    const result = parseHtmlImport(channelPage("Fireboy DML"), "Music , fireboydml- YouTube.html")
    expect(result.records[0]).toMatchObject({ category: "Music", channelName: "Fireboy DML", actualChannelName: "Fireboy DML" })
  })

  it("falls back to the file name when the page doesn't say", () => {
    const html = `<a href="https://www.youtube.com/watch?v=aaaaaaaaaaa">Song</a>`
    expect(parseHtmlImport(html, "Music , Falz - YouTube.html").records[0].channelName).toBe("Falz")
  })
})
