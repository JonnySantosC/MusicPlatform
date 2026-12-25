import { describe, expect, it } from "vitest";
import { parsePrompt } from "./prompt";
import { pickGeminiModel, readSuggestions } from "./generate";
import { guessLanguage } from "../translate";
import { djLine } from "./djLine";

describe("prompted playlists", () => {
  it("understands mood, decade, genre and activity", () => {
    const p = parsePrompt("Chill 90s hip hop for studying, no drill");
    expect(p.queries).toContain("chill 1990s hip hop songs");
    expect(p.queries).toContain("hip hop studying music");
    expect(p.exclude).toEqual(["drill"]);
    expect(p.count).toBe(20);
  });

  it("handles artists, counts and your own taste", () => {
    expect(parsePrompt("15 songs like Daft Punk and Justice").queries.slice(0, 2)).toEqual([
      "daft punk songs",
      "justice songs",
    ]);
    expect(parsePrompt("15 songs like Daft Punk").count).toBe(15);
    expect(parsePrompt("something for me", ["Mora"]).queries).toEqual(["Mora songs"]);
    expect(parsePrompt("2000s reggaeton party").queries[0]).toBe("2000s reggaeton songs");
  });

  it("falls back to the words themselves", () => {
    expect(parsePrompt("songs about trains").queries[0]).toBe("about trains songs");
    expect(parsePrompt("   ").queries).toEqual([]);
  });

  it("reads an AI reply that has extra text around the list", () => {
    expect(readSuggestions('Sure!\n```json\n[{"title":"A","artist":"B"},{"nope":1}]\n```')).toEqual([
      { title: "A", artist: "B" },
    ]);
  });

  it("picks the newest free Flash model", () => {
    const gen = ["generateContent"];
    const models = [
      { name: "models/gemini-2.0-flash", supportedGenerationMethods: gen },
      { name: "models/gemini-3.5-flash-lite", supportedGenerationMethods: gen },
      { name: "models/gemini-3.5-flash", supportedGenerationMethods: gen },
      { name: "models/gemini-9-pro", supportedGenerationMethods: gen },
    ];
    expect(pickGeminiModel(models)).toBe("gemini-3.5-flash");
    expect(pickGeminiModel([...models, { name: "models/gemini-flash-latest", supportedGenerationMethods: gen }])).toBe(
      "gemini-flash-latest"
    );
  });
});

describe("translation and DJ helpers", () => {
  it("guesses the language of lyrics", () => {
    expect(guessLanguage("yo no sé por qué te quiero con el alma")).toBe("es");
    expect(guessLanguage("je ne sais pas, tu es mon amour")).toBe("fr");
    expect(guessLanguage("君の名は")).toBe("ja");
    expect(guessLanguage("the night is young and you are my light")).toBe("en");
  });

  it("writes DJ lines from your own listening", () => {
    const track = { id: "a", title: "Song (Official Video)", artist: "Band - Topic", coverUrl: "", audioUrl: "" };
    const now = new Date(2026, 0, 6, 20).getTime();
    expect(djLine(track, { plays: 0, liked: false, first: true, now })).toBe(
      "Hey, it's your Tuesday evening. I'm your Monkey DJ. Starting with Song by Band."
    );
    expect(djLine(track, { plays: 6, liked: true, first: false, now })).toContain("keep coming back");
  });
});

describe("how many songs are asked for", () => {
  it("is kept between 5 and 50, and 20 when not said", () => {
    expect(parsePrompt("1 songs of jazz").count).toBe(5);
    expect(parsePrompt("99 tracks of jazz").count).toBe(50);
    expect(parsePrompt("jazz").count).toBe(20);
  });
});

describe("the DJ's other lines", () => {
  const track = { id: "a", title: "Song (Official Video)", artist: "Band - Topic", coverUrl: "", audioUrl: "/a" };
  const line = (plays: number, liked: boolean) => djLine(track, { plays, liked, first: false, now: 0 });

  it("knows a liked song, a new one and any other", () => {
    expect(line(1, true)).toBe("Here's one of your favourites. Song by Band.");
    expect(line(0, false)).toBe("Something new for you. Song by Band.");
    expect(line(2, false)).toBe("Up next, Song by Band.");
  });
});
