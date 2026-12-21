import assert from "node:assert/strict";
import test from "node:test";

import {
  API_ERROR_TRANSLATIONS,
  DICTIONARIES,
  SUPPORTED_LANGUAGES,
  normalizeLanguage,
  resolveInitialLanguage,
  translate,
  translateAccountType,
  translateApiError,
  translateCategoryName,
  translateInstitutionType,
  translateMatchField,
  translateMatchType,
} from "../src/lib/i18n.ts";
import {
  formatDate,
  formatMoney,
  formatMonth,
  getFormatLanguage,
  setFormatLanguage,
} from "../src/lib/format.ts";

test("normalizeLanguage accepts en, es, ja and locale variants", () => {
  assert.equal(normalizeLanguage("en"), "en");
  assert.equal(normalizeLanguage("en-US"), "en");
  assert.equal(normalizeLanguage("es"), "es");
  assert.equal(normalizeLanguage("es-CO"), "es");
  assert.equal(normalizeLanguage("ja"), "ja");
  assert.equal(normalizeLanguage("ja-JP"), "ja");
  assert.equal(normalizeLanguage("fr"), null);
  assert.equal(normalizeLanguage(""), null);
  assert.equal(normalizeLanguage(null), null);
});

test("resolveInitialLanguage prioritizes stored language, then browser, then en", () => {
  assert.equal(
    resolveInitialLanguage({
      stored: "ja",
      browserLanguages: ["en-US"],
    }),
    "ja",
  );
  assert.equal(
    resolveInitialLanguage({
      stored: "es",
      browserLanguages: ["en-US"],
    }),
    "es",
  );
  assert.equal(
    resolveInitialLanguage({
      stored: null,
      browserLanguages: ["fr-FR", "ja-JP", "en-US"],
    }),
    "ja",
  );
  assert.equal(
    resolveInitialLanguage({
      stored: null,
      browserLanguages: ["de-DE"],
    }),
    "en",
  );
});

test("translate interpolates parameters in en, es, and ja and all dictionaries are complete", () => {
  assert.equal(translate("en", "layout.welcomeBackName", { name: "Kenma" }), "Welcome back, Kenma");
  assert.equal(
    translate("es", "layout.welcomeBackName", { name: "Kenma" }),
    "Hola de nuevo, Kenma",
  );
  assert.equal(
    translate("ja", "layout.welcomeBackName", { name: "Kenma" }),
    "おかえりなさい、Kenmaさん",
  );

  const enKeys = Object.keys(DICTIONARIES.en);
  for (const lang of SUPPORTED_LANGUAGES) {
    assert.deepEqual(Object.keys(DICTIONARIES[lang]).sort(), [...enKeys].sort());
    for (const key of enKeys) {
      assert.ok(
        DICTIONARIES[lang][key].length > 0,
        `Expected non-empty translation for ${lang}:${key}`,
      );
    }
  }
});

test("translateCategoryName localizes system categories by slug or English fallback", () => {
  assert.equal(translateCategoryName("en", "groceries", "Groceries"), "Groceries");
  assert.equal(translateCategoryName("es", "groceries", "Groceries"), "Mercado y supermercado");
  assert.equal(translateCategoryName("ja", "groceries", "Groceries"), "食料品");

  // Fallback when slug is omitted but English name is known
  assert.equal(translateCategoryName("es", undefined, "Food & Drinks"), "Comida y bebidas");
  assert.equal(translateCategoryName("ja", undefined, "Food & Drinks"), "食費・飲食");

  // Custom user category stays untouched
  assert.equal(translateCategoryName("ja", "my-custom-cat", "My Custom Cat"), "My Custom Cat");
});

test("enum translators localize account, institution, match type, and match field", () => {
  assert.equal(translateAccountType("es", "checking"), "Cuenta corriente");
  assert.equal(translateAccountType("ja", "savings"), "貯蓄預金");
  assert.equal(translateInstitutionType("es", "wallet"), "Billetera");
  assert.equal(translateInstitutionType("ja", "bank"), "銀行");
  assert.equal(translateMatchType("es", "contains"), "contiene");
  assert.equal(translateMatchType("ja", "contains"), "を含む");
  assert.equal(translateMatchField("es", "merchant"), "Comercio");
  assert.equal(translateMatchField("ja", "description"), "内容");
});

test("translateApiError localizes known backend error messages", () => {
  assert.equal(
    translateApiError("es", new Error("invalid email or password")),
    "Correo electrónico o contraseña incorrectos",
  );
  assert.equal(
    translateApiError("es", new Error("too many attempts, try again later")),
    "Demasiados intentos. Espera unos minutos e inténtalo de nuevo.",
  );
  assert.equal(
    translateApiError("ja", new Error("email is already registered")),
    "このメールアドレスのアカウントは既に存在します",
  );
  assert.equal(
    translateApiError("es", new Error("Password must be at least 8 characters")),
    "La contraseña debe tener al menos 8 caracteres",
  );
  assert.equal(
    translateApiError("es", new Error("enter a valid email address")),
    "Ingresa un correo electrónico válido",
  );
});

test("translateApiError localizes finance validation messages", () => {
  assert.equal(
    translateApiError("es", new Error("choose an account before confirming")),
    "Elige una cuenta antes de confirmar",
  );
  assert.equal(
    translateApiError("ja", new Error("Amount must be greater than zero")),
    "金額は0より大きくしてください",
  );
  // The lookup is case-insensitive and trims, like the backend's casing varies.
  assert.equal(
    translateApiError("es", new Error("  AI categorization is not configured ")),
    "La categorización con IA no está configurada",
  );
  // Messages whose key contains quotes.
  assert.equal(
    translateApiError("es", new Error('direction must be "in" or "out"')),
    "Elige si el dinero entró o salió",
  );
  // The color hint keeps its example in every language.
  assert.match(
    translateApiError("ja", new Error("primary color must be a hex value like #1A2B3C")),
    /#1A2B3C/,
  );
  assert.equal(translateApiError("en", new Error("something went wrong")), "Something went wrong");
});

test("translateApiError fills the variable part of formatted messages", () => {
  // The captured value keeps its original casing.
  assert.equal(
    translateApiError("es", new Error('invalid account type "CRYPTO"')),
    "Tipo de cuenta no válido: «CRYPTO»",
  );
  assert.equal(
    translateApiError("ja", new Error('invalid institution type "x y"')),
    "金融機関の種類「x y」は無効です",
  );
  // The regexp engine's own explanation is appended untouched.
  const detail = "error parsing regexp: missing closing ): `(abc`";
  assert.equal(
    translateApiError("es", new Error(`pattern is not a valid regular expression: ${detail}`)),
    `El patrón no es una expresión regular válida: ${detail}`,
  );
  // Two variables, and the specific amount-field message wins over the generic one.
  assert.equal(
    translateApiError("es", new Error('match type "regex" is not valid for the merchant field')),
    "El tipo de coincidencia «regex» no es válido para el campo merchant",
  );
  assert.equal(
    translateApiError("es", new Error('match type "regex" is not valid for the amount field')),
    "El tipo de coincidencia «regex» no es válido para el campo de monto",
  );
});

test("translateApiError leaves unknown messages alone", () => {
  assert.equal(translateApiError("es", new Error("something nobody wrote")), "something nobody wrote");
  assert.equal(translateApiError("es", new Error("constructor")), "constructor");
  assert.equal(translateApiError("es", new Error("__proto__")), "__proto__");
  // A near miss of a formatted message must not be rewritten.
  assert.equal(
    translateApiError("es", new Error("invalid account type crypto")),
    "invalid account type crypto",
  );
  assert.equal(translateApiError("es", "not an error"), "Algo salió mal");
});

test("every API error translation is complete and consistent", () => {
  const placeholders = (text) => [...text.matchAll(/\{(\d+)\}/g)].map((m) => m[1]).sort();
  for (const [key, texts] of Object.entries(API_ERROR_TRANSLATIONS)) {
    assert.equal(key, key.toLowerCase(), `key must be lowercase: ${key}`);
    const verbs = (key.match(/%[qsvd]/g) ?? []).length;
    for (const lang of ["en", "es", "ja"]) {
      assert.ok(texts[lang]?.trim(), `${lang} missing for "${key}"`);
      assert.deepEqual(
        placeholders(texts[lang]),
        placeholders(texts.en),
        `${lang} placeholders differ from en for "${key}"`,
      );
    }
    assert.ok(
      placeholders(texts.en).length <= verbs,
      `"${key}" uses more placeholders than it has format verbs`,
    );
  }
});

test("format utilities adapt to active language", () => {
  setFormatLanguage("en");
  assert.equal(getFormatLanguage(), "en");
  const enMonth = formatMonth("2026-05");
  assert.match(enMonth, /May/i);

  setFormatLanguage("es");
  assert.equal(getFormatLanguage(), "es");
  const esMonth = formatMonth("2026-05");
  assert.match(esMonth, /may/i);

  setFormatLanguage("ja");
  assert.equal(getFormatLanguage(), "ja");
  const jaDate = formatDate("2026-05-15T12:00:00Z");
  assert.ok(jaDate.length > 0);
  const jaMoney = formatMoney(125000, "COP");
  assert.match(jaMoney, /125,000/);

  setFormatLanguage("en");
});
