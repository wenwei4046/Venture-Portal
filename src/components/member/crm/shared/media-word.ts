import type { CrmChatMessage } from "@/lib/member/crm-data";

/** A message with no words, named in a chat list as the chat names it (it read "Attachment", or nothing). */
export function mediaWord(m: Pick<CrmChatMessage, "media"> & { call?: CrmChatMessage["call"] }): string {
  if (m.call) return "📞 Missed call";
  const k = m.media?.kind;
  return k === "image" ? "📷 Photo" : k === "video" ? "🎥 Video" : k === "audio" ? "🎤 Voice message" : k === "file" ? `📄 ${m.media?.name ?? "Document"}` : "Attachment";
}
