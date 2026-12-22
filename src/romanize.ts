// How to say lyrics written in another alphabet, worked out on the device.
// Korean, Russian and other Cyrillic, Greek and Chinese are spelled out in
// full. Japanese kana are too; kanji have many readings and stay as written.

const INITIALS = ["g", "kk", "n", "d", "tt", "r", "m", "b", "pp", "s", "ss", "", "j", "jj", "ch", "k", "t", "p", "h"];
const VOWELS = ["a", "ae", "ya", "yae", "eo", "e", "yeo", "ye", "o", "wa", "wae", "oe", "yo", "u", "wo", "we", "wi", "yu", "eu", "ui", "i"];
/** How each final consonant sounds at the end of a word or before a consonant. */
const FINALS = ["", "k", "k", "k", "n", "n", "n", "t", "l", "k", "m", "l", "l", "l", "p", "l", "m", "p", "p", "t", "t", "ng", "t", "t", "k", "t", "p", "t"];
/** Before a vowel the consonant carries over: what stays, and what moves. */
const CARRIED: [string, string][] = [
  ["", ""], ["", "g"], ["", "kk"], ["k", "s"], ["", "n"], ["n", "j"], ["", "n"], ["", "d"], ["", "r"], ["l", "g"],
  ["l", "m"], ["l", "b"], ["l", "s"], ["l", "t"], ["l", "p"], ["", "r"], ["", "m"], ["", "b"], ["p", "s"], ["", "s"],
  ["", "ss"], ["ng", ""], ["", "j"], ["", "ch"], ["", "k"], ["", "t"], ["", "p"], ["", ""],
];

const HANGUL = /[\uac00-\ud7a3]/;
const SILENT_INITIAL = 11;

function korean(text: string) {
  const parts = [...text].map((char) => {
    if (!HANGUL.test(char)) return char;
    const code = char.charCodeAt(0) - 0xac00;
    return { initial: Math.floor(code / 588), vowel: Math.floor((code % 588) / 28), final: code % 28 };
  });
  let out = "";
  let carried = "";
  parts.forEach((part, i) => {
    if (typeof part === "string") {
      out += part;
      carried = "";
      return;
    }
    const next = parts[i + 1];
    let end = FINALS[part.final];
    let moved = "";
    if (part.final && typeof next === "object" && next.initial === SILENT_INITIAL) [end, moved] = CARRIED[part.final];
    out += (carried || INITIALS[part.initial]) + VOWELS[part.vowel] + end;
    carried = moved;
  });
  return out;
}

const table = (from: string, to: string) => {
  const sounds = to.split(",");
  return new Map([...from].map((char, i) => [char, sounds[i]]));
};

const CYRILLIC = table(
  "абвгдежзийклмнопрстуфхцчшщъыьэюяёєіїґ",
  "a,b,v,g,d,e,zh,z,i,y,k,l,m,n,o,p,r,s,t,u,f,kh,ts,ch,sh,shch,,y,,e,yu,ya,yo,ye,i,yi,g"
);
const GREEK = table(
  "αβγδεζηθικλμνξοπρσςτυφχψωάέήίόύώϊϋΐΰ",
  "a,v,g,d,e,z,i,th,i,k,l,m,n,x,o,p,r,s,s,t,y,f,ch,ps,o,a,e,i,i,o,y,o,i,y,i,y"
);

function spell(text: string, sounds: Map<string, string>) {
  return [...text]
    .map((char) => {
      const lower = char.toLowerCase();
      const sound = sounds.get(lower);
      if (sound === undefined) return char;
      return char === lower ? sound : sound.charAt(0).toUpperCase() + sound.slice(1);
    })
    .join("");
}

const KANA = table(
  "あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほまみむめもやゆよらりるれろわをんがぎぐげござじずぜぞだぢづでどばびぶべぼぱぴぷぺぽぁぃぅぇぉゔ",
  "a,i,u,e,o,ka,ki,ku,ke,ko,sa,shi,su,se,so,ta,chi,tsu,te,to,na,ni,nu,ne,no,ha,hi,fu,he,ho,ma,mi,mu,me,mo,ya,yu,yo,ra,ri,ru,re,ro,wa,o,n,ga,gi,gu,ge,go,za,ji,zu,ze,zo,da,ji,zu,de,do,ba,bi,bu,be,bo,pa,pi,pu,pe,po,a,i,u,e,o,vu"
);
const SMALL = table("ゃゅょ", "a,u,o");
const KANA_LETTER = /[\u3041-\u30ff]/;

function japanese(text: string) {
  // Katakana reads the same as hiragana, 96 places earlier.
  const chars = [...text].map((c) => (c >= "ァ" && c <= "ヶ" ? String.fromCharCode(c.charCodeAt(0) - 0x60) : c));
  let out = "";
  let double = false;
  for (let i = 0; i < chars.length; i++) {
    const char = chars[i];
    if (char === "っ") {
      double = true;
      continue;
    }
    if (char === "ー") {
      out += out.match(/[aiueo]$/)?.[0] ?? "";
      continue;
    }
    let sound = KANA.get(char);
    if (sound === undefined) {
      out += char;
      double = false;
      continue;
    }
    const small = SMALL.get(chars[i + 1]);
    if (small && sound.endsWith("i")) {
      // き + ゃ is "kya", but し + ゃ is "sha".
      const stem = sound.slice(0, -1);
      sound = stem + (/^(sh|ch|j)$/.test(stem) ? "" : "y") + small;
      i++;
    }
    if (double) sound = (sound.startsWith("ch") ? "t" : sound.charAt(0)) + sound;
    double = false;
    out += sound;
  }
  return out;
}

const HAN = /[\u3400-\u9fff]/;
const OTHER_SCRIPT = /[\uac00-\ud7a3\u3041-\u30ff\u0370-\u03ff\u0400-\u04ff\u3400-\u9fff]/;

export const needsPronunciation = (lines: string[]) => lines.some((line) => OTHER_SCRIPT.test(line));

/** One reading per line, "" where there is nothing to add. */
export async function pronounce(lines: string[]): Promise<string[]> {
  // Han characters are Chinese only in a song with no Japanese kana in it.
  const japaneseSong = lines.some((line) => KANA_LETTER.test(line));
  const chinese = !japaneseSong && lines.some((line) => HAN.test(line));
  const pinyin = chinese ? (await import("pinyin-pro")).pinyin : null;
  return lines.map((line) => {
    let said = spell(spell(korean(line), CYRILLIC), GREEK);
    if (japaneseSong) said = japanese(said);
    else if (pinyin && HAN.test(said)) said = pinyin(said, { nonZh: "consecutive" });
    said = said.trim();
    return said === line.trim() ? "" : said;
  });
}
