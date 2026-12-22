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

/** Before "i", a final d or t turns soft: 같이 is "gachi". */
const SOFTENED: Record<number, [string, string]> = { 7: ["", "j"], 13: ["l", "ch"], 25: ["", "ch"] };
const VOWEL_I = 20;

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
    if (part.final && typeof next === "object" && next.initial === SILENT_INITIAL) {
      [end, moved] = (next.vowel === VOWEL_I && SOFTENED[part.final]) || CARRIED[part.final];
    }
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

const capital = (char = "") => char !== char.toLowerCase();
const small = (char = "") => char !== char.toUpperCase();

function spell(text: string, sounds: Map<string, string>) {
  const chars = [...text];
  return chars
    .map((char, i) => {
      const lower = char.toLowerCase();
      const sound = sounds.get(lower);
      if (sound === undefined) return char;
      if (char === lower) return sound;
      // In a word written all in capitals, "Ж" is "ZH" rather than "Zh".
      const shouting = capital(chars[i + 1]) || (capital(chars[i - 1]) && !small(chars[i + 1]));
      return shouting ? sound.toUpperCase() : sound.charAt(0).toUpperCase() + sound.slice(1);
    })
    .join("");
}

const KANA = table(
  "あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほまみむめもやゆよらりるれろわをんがぎぐげござじずぜぞだぢづでどばびぶべぼぱぴぷぺぽぁぃぅぇぉゔゃゅょゎゐゑゕゖ",
  "a,i,u,e,o,ka,ki,ku,ke,ko,sa,shi,su,se,so,ta,chi,tsu,te,to,na,ni,nu,ne,no,ha,hi,fu,he,ho,ma,mi,mu,me,mo,ya,yu,yo,ra,ri,ru,re,ro,wa,o,n,ga,gi,gu,ge,go,za,ji,zu,ze,zo,da,ji,zu,de,do,ba,bi,bu,be,bo,pa,pi,pu,pe,po,a,i,u,e,o,vu,ya,yu,yo,wa,i,e,ka,ka"
);
const SMALL_Y = table("ゃゅょ", "a,u,o");
const SMALL_VOWEL = table("ぁぃぅぇぉ", "a,i,u,e,o");
/** Kana themselves, not the dot (・) and dash (ー) that other writing uses too. */
const KANA_LETTER = /[\u3041-\u3096\u30a1-\u30fa]/;

/** A small vowel reshapes the sound before it: fu+a is "fa", te+i is "ti". */
function reshape(char: string, sound: string, vowel: string) {
  // The same vowel again only draws it out: "nee".
  if (sound.endsWith(vowel)) return sound + vowel;
  if (char === "う") return "w" + vowel;
  if (char === "い") return "y" + vowel;
  if (char === "く" || char === "ぐ") return sound.slice(0, -1) + "w" + vowel;
  return sound.slice(0, -1) + vowel;
}

function japanese(text: string) {
  // Katakana reads the same as hiragana, 96 places earlier. The middle dot separates words.
  const chars = [...text].map((c) =>
    c === "・" ? " " : c >= "ァ" && c <= "ヶ" ? String.fromCharCode(c.charCodeAt(0) - 0x60) : c
  );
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
    const y = SMALL_Y.get(chars[i + 1]);
    const vowel = SMALL_VOWEL.get(chars[i + 1]);
    if (y && /[ieu]$/.test(sound)) {
      // き + ゃ is "kya", し + ゃ is "sha", て + ゅ is "tyu".
      const stem = sound.slice(0, -1);
      sound = stem + (/^(sh|ch|j)$/.test(stem) ? "" : "y") + y;
      i++;
    } else if (vowel && /[aiueo]$/.test(sound)) {
      sound = reshape(char, sound, vowel);
      i++;
    }
    if (double) sound = (sound.startsWith("ch") ? "t" : sound.charAt(0)) + sound;
    double = false;
    out += sound;
  }
  return out;
}

const HAN = /[\u3400-\u9fff]/;
const OTHER_SCRIPT = /[\uac00-\ud7a3\u3041-\u3096\u30a1-\u30fa\u0370-\u03ff\u0400-\u04ff\u3400-\u9fff]/;

export const needsPronunciation = (lines: string[]) => lines.some((line) => OTHER_SCRIPT.test(line));

/** One reading per line, "" where there is nothing to add. */
export async function pronounce(lines: string[]): Promise<string[]> {
  // A Japanese song has kana in most of its lines with Asian writing; a Chinese
  // song may borrow a line or two.
  const kana = lines.filter((line) => KANA_LETTER.test(line)).length;
  const asian = lines.filter((line) => KANA_LETTER.test(line) || HAN.test(line)).length;
  const japaneseSong = kana > 0 && kana * 3 >= asian;
  const chinese = !japaneseSong && lines.some((line) => HAN.test(line));
  const pinyin = chinese ? (await import("pinyin-pro")).pinyin : null;
  return lines.map((line) => {
    let said = spell(spell(korean(line), CYRILLIC), GREEK);
    if (KANA_LETTER.test(line)) said = japanese(said);
    else if (pinyin && HAN.test(said)) said = pinyin(said, { nonZh: "consecutive" });
    said = said.trim();
    return said === line.trim() ? "" : said;
  });
}
