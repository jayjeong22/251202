// vite.config.js
import { resolve } from 'path'
import { defineConfig } from 'vite'

export default defineConfig({
  // Netlify 배포를 위한 설정
  base: '/',
  
  build: {
    outDir: 'dist',
    assetsDir: 'assets',
    sourcemap: false,
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'index.html'),
        student: resolve(__dirname, 'student.html'),
        teacherMonitor: resolve(__dirname, 'teacherMonitor.html'),
      },
    },
  },
  
  // 개발 서버 설정
  server: {
    port: 3000,
    open: true,
  },
  
  // 환경변수 설정
  define: {
    'process.env': {}
  },
})
