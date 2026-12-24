import { useDrawing } from '../hooks/useDrawing'

/** 顯示一張畫作。hidden 時先下載但不顯示，倒數結束才亮出來。 */
export function Drawing({ path, alt, hidden }: { path: string | null; alt: string; hidden?: boolean }) {
  const { url, failed, reload } = useDrawing(path)
  return (
    <div className="drawing">
      {hidden ? <p className="ready">預備…</p>
        : !path ? <p>這條鏈沒有人畫出圖，憑感覺猜吧！</p>
          : failed ? <p>圖片載入失敗<button className="link" onClick={reload}>再試一次</button></p>
            : url ? <img src={url} alt={alt} />
              : <p>圖片載入中…</p>}
    </div>
  )
}
