import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// base 必須和 GitHub repo 名稱完全相同（大小寫也要一致），前後都要有斜線
export default defineConfig({
  base: '/draw-relay/',
  plugins: [react()],
})
