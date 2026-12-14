import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

export default defineConfig({
  plugins: [vue()],
  root: 'src-render',       // vite读取 src-render 里面的 index.html
  base: './',
  build: {
    outDir: './dist-render', // ✅ 输出到根目录 dist-render，和你目录对上！
    emptyOutDir: true,      // 只会清空 dist-render，不会碰 src-render源码！
    copyPublicDir: true
  }
})
