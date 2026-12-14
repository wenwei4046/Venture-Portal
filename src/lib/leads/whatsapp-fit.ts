import { prepareImage, isPrepared } from '@/components/member/crm/shared/image-prep'
import { VIDEO_PICK_MAX, fitVideo, fitVoice } from '@/components/member/crm/shared/video-fit'

/**
 * A file made into what WhatsApp shows in place, in the browser before it is uploaded — the CRM's own steps
 * (components/member/crm/sales/actions.ts › sendMedia): a photo an upright JPEG (a GIF stays), a video an MP4 that fits
 * 16 MB, a recording a voice message. Anything else goes as it is.
 */
export async function fitForWhatsApp(file: File): Promise<{ ok: true; file: File } | { ok: false; error: string }> {
  const type = file.type.split(';')[0]
  if (/^image\/(jpeg|png|webp|heic|heif)$/i.test(type)) return { ok: true, file: isPrepared(file) ? file : await prepareImage(file, false) }
  if (/^video\//i.test(type)) {
    if (file.size > VIDEO_PICK_MAX) return { ok: false, error: 'A video can be up to 400 MB to start with.' }
    return fitVideo(file, 16 * 1024 * 1024, 'WhatsApp')
  }
  if (/^audio\//i.test(type)) return { ok: true, file: await fitVoice(file, 'whatsapp') }
  return { ok: true, file }
}
