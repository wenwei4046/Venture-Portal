import { workSize } from '../photo-edit'

/**
 * A photo made small in the browser before Claude sees it (2027-01-02): large enough to read the words on an advert, small enough to cost about a
 * cent. A JPEG as a data address, or null where this browser cannot open the file, as an iPhone's HEIC in Chrome.
 */
export const LOOK_SIDE = 1568
export async function shrink(file: File): Promise<string | null> {
  try {
    const pic = await createImageBitmap(file), { w, h } = workSize(pic.width, pic.height, LOOK_SIDE), sheet = document.createElement('canvas'), pen = Object.assign(sheet, { width: w, height: h }).getContext('2d')
    if (!pen) return null
    // A picture with see-through parts stands on white, as a chat draws it.
    pen.fillStyle = 'white'
    pen.fillRect(0, 0, w, h)
    pen.drawImage(pic, 0, 0, w, h)
    pic.close()
    return sheet.toDataURL('image/jpeg', 0.85)
  } catch {
    return null
  }
}
