import tsParser from "@typescript-eslint/parser";

export default [{
  files: ["src/**/*.{ts,tsx}"],
  languageOptions: { parser: tsParser },
  rules: {
    "no-constant-binary-expression": "error",
    "no-duplicate-case": "error",
    "no-empty-pattern": "error",
    "no-fallthrough": "error",
    "no-unreachable": "error",
    "no-unsafe-finally": "error",
    "use-isnan": "error",
  },
}];
