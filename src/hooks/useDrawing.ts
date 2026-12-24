import { useEffect, useState } from 'react'
import { api, retry } from '../lib/api'

// 同一張圖在猜題、評分、總覽都會用到，下載一次就好
const cache = new Map<string, Promise<string>>()

function load(path: string): Promise<string> {
  let url = cache.get(path)
  if (!url) {
    url = retry(() => api.downloadDrawing(path)).then((blob) => URL.createObjectURL(blob))
    url.catch(() => cache.delete(path))
    cache.set(path, url)
  }
  return url
}

export function useDrawing(path: string | null) {
  const [state, setState] = useState<{ path: string | null; url: string | null; failed: boolean }>(
    { path: null, url: null, failed: false })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (!path) return
    let stopped = false
    load(path).then(
      (url) => !stopped && setState({ path, url, failed: false }),
      () => !stopped && setState({ path, url: null, failed: true }),
    )
    return () => { stopped = true }
  }, [path, attempt])

  const current = state.path === path
  return {
    url: current ? state.url : null,
    failed: current && state.failed,
    reload: () => {
      setState({ path: null, url: null, failed: false })
      setAttempt((n) => n + 1)
    },
  }
}
