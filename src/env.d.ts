// esbuild подключает CSS как строку (loader text в scripts/build.js).
declare module '*.css' {
  const css: string;
  export default css;
}
