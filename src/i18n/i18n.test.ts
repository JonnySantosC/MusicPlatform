import { describe, expect, it } from "vitest";
import ts from "typescript";
import { detectLanguage } from "./index";
import { es } from "./es";

// The sources of the screens, read as text.
const screens = import.meta.glob("../**/*.tsx", { query: "?raw", import: "default", eager: true }) as Record<string, string>;

/** Names that are the same in every language, and the picker's two-language heading. */
const SAME = /^(\(Ctrl\+B\)|Monkey|Monkey Music|YouTube Music|Internet Archive|exportify\.app|EQ|FX|FX \/ EQ|QR|DJ|AI|Language|Idioma)$/;
const SHOWN = new Set(["title", "aria-label", "placeholder", "alt", "label", "sub", "confirmLabel", "hint"]);

function untranslated(path: string, source: string) {
  const found: string[] = [];
  const file = ts.createSourceFile(path, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const check = (text: string) => {
    const words = text.replace(/&\w+;/g, " ").trim();
    if (/[A-Za-z]{2}/.test(words) && !SAME.test(words)) found.push(`${path}: ${words}`);
  };
  /** The words an expression can put on screen: not those given to a function, or compared. */
  const shown = (node: ts.Expression | undefined) => {
    if (!node) return;
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) check(node.text);
    else if (ts.isTemplateExpression(node)) {
      check(node.head.text);
      node.templateSpans.forEach((span) => {
        shown(span.expression);
        check(span.literal.text);
      });
    } else if (ts.isParenthesizedExpression(node)) shown(node.expression);
    else if (ts.isConditionalExpression(node)) [node.whenTrue, node.whenFalse].forEach(shown);
    else if (ts.isBinaryExpression(node)) {
      const op = node.operatorToken.kind;
      if (op === ts.SyntaxKind.AmpersandAmpersandToken) shown(node.right);
      else if (op === ts.SyntaxKind.BarBarToken || op === ts.SyntaxKind.QuestionQuestionToken || op === ts.SyntaxKind.PlusToken) {
        shown(node.left);
        shown(node.right);
      }
    }
  };
  const visit = (node: ts.Node) => {
    if (ts.isJsxText(node)) check(node.text);
    if (ts.isJsxAttribute(node) && SHOWN.has(node.name.getText()) && node.initializer) {
      if (ts.isStringLiteral(node.initializer)) check(node.initializer.text);
      else if (ts.isJsxExpression(node.initializer)) shown(node.initializer.expression);
    }
    if (ts.isJsxExpression(node) && (ts.isJsxElement(node.parent) || ts.isJsxFragment(node.parent))) shown(node.expression);
    ts.forEachChild(node, visit);
  };
  visit(file);
  return found;
}

describe("English and Spanish", () => {
  it("starts in the device's language, or English", () => {
    expect(detectLanguage(["es-MX", "en-US"])).toBe("es");
    expect(detectLanguage(["en-US", "es-MX"])).toBe("en");
    expect(detectLanguage(["fr-FR", "es"])).toBe("es");
    expect(detectLanguage(["ja-JP"])).toBe("en");
    expect(detectLanguage([])).toBe("en");
    // "est" is Estonian, not Spanish.
    expect(detectLanguage(["est"])).toBe("en");
  });

  it("keeps every number and name in each translation", () => {
    const places = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort().join();
    const wrong = Object.entries(es).filter(([en, spanish]) => places(en) !== places(spanish) && !/\{n\} result\b/.test(en));
    expect(wrong).toEqual([]);
  });

  it("never translates the app's name", () => {
    const lost = Object.entries(es).filter(([english, spanish]) => english.includes("Monkey Music") && !spanish.includes("Monkey Music"));
    expect(lost).toEqual([]);
  });

  it("leaves no screen with words written only in English", () => {
    const left = Object.entries(screens).flatMap(([path, source]) => untranslated(path, source));
    expect(Object.keys(screens).length).toBeGreaterThan(40);
    expect(left).toEqual([]);
  });
});
