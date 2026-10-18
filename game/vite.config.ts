import { defineConfig } from "vite";

export default defineConfig({
  build: {
    rolldownOptions: {
      output: {
        // 著作権とライセンスのコメント（@license。three.js の「Copyright Three.js Authors / MIT」など）を、
        // ビルドした JS に残す。ファイルを小さくする処理（minify）は、何も指定しないとこれも消してしまう。
        // MIT License は、配るものに著作権の表示とライセンスを含める決まりなので残す
        comments: { legal: true, annotation: false, jsdoc: false },
      },
    },
  },
});
