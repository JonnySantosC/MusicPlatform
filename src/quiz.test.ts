import { describe, expect, it } from "vitest";
import { clipStart, quizPool, quizRound } from "./quiz";
import type { Track } from "./store/player";

const song = (id: string, title = `Song ${id}`, source: Track["source"] = "youtube"): Track => ({
  id, title, artist: "A", coverUrl: "", audioUrl: `/api/stream/${id}`, source,
});

describe("guess the song", () => {
  it("leaves out radio, podcasts and repeated titles", () => {
    const pool = quizPool([song("a", "Hello"), song("b", " hello "), song("c", "Radio", "radio"), song("d", "Pod", "podcast"), song("e")]);
    expect(pool.map((s) => s.id)).toEqual(["b", "e"]);
  });

  it("needs four songs, and offers the answer among four names", () => {
    expect(quizRound([song("a"), song("b"), song("c")], new Set())).toBeNull();
    const pool = ["a", "b", "c", "d", "e"].map((id) => song(id));
    const round = quizRound(pool, new Set(["a", "b", "c", "d"]))!;
    expect(round.answer.id).toBe("e");
    expect(new Set(round.choices.map((s) => s.id)).size).toBe(4);
    expect(round.choices).toContain(round.answer);
  });

  it("goes through every song again and again, never the same twice running", () => {
    const pool = ["a", "b", "c", "d", "e"].map((id) => song(id));
    const asked = new Set<string>();
    const answers: string[] = [];
    for (let i = 0; i < 100; i++) {
      const { answer } = quizRound(pool, asked)!;
      asked.add(answer.id);
      answers.push(answer.id);
    }
    for (let pass = 0; pass + 5 <= answers.length; pass += 5) {
      expect(new Set(answers.slice(pass, pass + 5)).size).toBe(5);
    }
    expect(answers.every((id, i) => id !== answers[i - 1])).toBe(true);
  });

  it("starts the clip in the body of the song", () => {
    expect(clipStart(200, 0)).toBe(40);
    expect(clipStart(200, 0.999)).toBe(119);
    expect(clipStart(25)).toBe(0);
    expect(clipStart(Number.POSITIVE_INFINITY)).toBe(0);
  });
});
