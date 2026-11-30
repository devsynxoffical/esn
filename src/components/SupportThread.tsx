import { Paperclip } from "lucide-react";
import type { Row } from "@/lib/db";
import { dt } from "@/lib/fmt";

/** Conversation of a support ticket. `viewer` decides which side is "you". */
export default function SupportThread({
  messages,
  viewer,
  canOpenFiles,
}: {
  messages: Row[];
  viewer: "member" | "admin";
  canOpenFiles: boolean;
}) {
  if (!messages.length) return <p className="text-[13.5px] text-mute">No messages yet.</p>;
  return (
    <ol className="space-y-3">
      {messages.map((m) => {
        const mine = m.sender === viewer;
        const who = m.sender === "admin" ? (viewer === "admin" ? (m.author ?? "Admin") : "Support team") : viewer === "member" ? "You" : "Member";
        const isImg = /\.(png|jpe?g|webp|gif)$/i.test(String(m.attachment_url ?? ""));
        return (
          <li key={m.id} className={`flex ${mine ? "justify-end" : "justify-start"}`}>
            <div
              className={`max-w-[88%] rounded-2xl border px-4 py-3 text-[13.5px] sm:max-w-[75%] ${
                mine ? "border-acc/30 bg-acc/10" : "border-line bg-panel2"
              }`}
            >
              <div className="mb-1 flex flex-wrap items-center gap-x-2 text-[11.5px] text-mute">
                <span className="font-semibold text-fg">{who}</span>
                <span>{dt(m.created_at)}</span>
              </div>
              {m.body && <p className="whitespace-pre-line break-words">{m.body}</p>}
              {m.attachment_url &&
                (canOpenFiles ? (
                  <a href={m.attachment_url} target="_blank" rel="noreferrer" className="mt-2 block">
                    {isImg ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={m.attachment_url} alt="Attachment" className="max-h-64 rounded-lg border border-line object-contain" />
                    ) : (
                      <span className="inline-flex items-center gap-1.5 font-medium text-acc">
                        <Paperclip size={14} /> Open attachment
                      </span>
                    )}
                  </a>
                ) : (
                  <span className="mt-2 inline-flex items-center gap-1.5 text-[12.5px] text-mute">
                    <Paperclip size={14} /> File attached
                  </span>
                ))}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
