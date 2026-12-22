import { describe, expect, it } from "vitest";
import { needsPronunciation, pronounce } from "./romanize";

const say = async (line: string) => (await pronounce([line]))[0];

describe("lyric pronunciation", () => {
  it("spells Korean, carrying a final consonant into the next vowel", async () => {
    expect(await say("사랑해")).toBe("saranghae");
    expect(await say("음악")).toBe("eumak");
    expect(await say("한국어")).toBe("hangugeo");
    expect(await say("좋아 I love you")).toBe("joa I love you");
  });

  it("spells Russian and Greek, keeping capitals", async () => {
    expect(await say("Я тебя люблю")).toBe("Ya tebya lyublyu");
    expect(await say("Καλημέρα")).toBe("Kalimera");
  });

  it("spells Japanese kana and leaves kanji as written", async () => {
    expect(await say("ありがとう")).toBe("arigatou");
    expect(await say("しゃしん")).toBe("shashin");
    expect(await say("きょうは ずっと")).toBe("kyouha zutto");
    expect(await say("コーヒー")).toBe("koohii");
    expect(await say("君のなまえ")).toBe("君nonamae");
  });

  it("reads Chinese as pinyin, unless the song is Japanese", async () => {
    expect(await say("我爱你")).toBe("wǒ ài nǐ");
    expect((await pronounce(["君", "きみ"]))[0]).toBe("");
  });

  it("adds nothing to lines already in Latin letters", async () => {
    expect(await say("Never gonna give you up")).toBe("");
    expect(needsPronunciation(["Hello", "¿Qué tal?"])).toBe(false);
    expect(needsPronunciation(["Hello", "안녕"])).toBe(true);
  });
});
