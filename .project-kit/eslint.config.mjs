// Страж 2 (eslint): молчаливые ошибки. Меняет только владелец.
export default [
  {
    files: ["**/*.{js,mjs,cjs,jsx}"],
    rules: {
      "no-empty": ["error", { allowEmptyCatch: false }],
      "no-useless-catch": "error",
      "no-unsafe-finally": "error",
      "no-promise-executor-return": "error",
    },
  },
];
