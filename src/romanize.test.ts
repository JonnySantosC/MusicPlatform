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

  it("reads loanword sounds, old kana and counters", async () => {
    expect(await say("ファンタジー")).toBe("fantajii");
    expect(await say("シェイク・ディスコ")).toBe("sheiku disuko");
    expect(await say("トゥ ウィ チェ イェ クォ")).toBe("tu wi che ye kwo");
    expect(await say("テュ フュ ねぇ まぁ")).toBe("tyu fyu nee maa");
    expect(await say("ヶ ゐ ゑ")).toBe("ka i e");
  });

  it("softens Korean d and t before i", async () => {
    expect(await say("같이")).toBe("gachi");
    expect(await say("굳이")).toBe("guji");
    expect(await say("같은")).toBe("gateun");
  });

  it("keeps capitals whole in words written all in capitals", async () => {
    expect(await say("ЖИЗНЬ")).toBe("ZHIZN");
    expect(await say("Жизнь")).toBe("Zhizn");
    expect(await say("МОЙ МИР Я")).toBe("MOY MIR Ya");
  });

  it("is not fooled by the Japanese dot, or a borrowed line, in Chinese", async () => {
    expect(await say("我爱你・你爱我")).toContain("wǒ ài nǐ");
    const song = await pronounce(["我爱你", "バンザイ", "你爱我", "我爱你"]);
    expect(song).toEqual(["wǒ ài nǐ", "banzai", "nǐ ài wǒ", "wǒ ài nǐ"]);
    expect(needsPronunciation(["Hello ・ world ー"])).toBe(false);
  });

  it("adds nothing to lines already in Latin letters", async () => {
    expect(await say("Never gonna give you up")).toBe("");
    expect(needsPronunciation(["Hello", "¿Qué tal?"])).toBe(false);
    expect(needsPronunciation(["Hello", "안녕"])).toBe(true);
  });
});
