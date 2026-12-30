declare module 'next/dist/compiled/acorn' {
  const acorn: { parseExpressionAt(input: string, pos: number, options: { ecmaVersion: number }): unknown };
  export default acorn;
}
