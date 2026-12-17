type ChatMessage = {
  id: string;
  sender_id: string;
  kind: "text" | "call";
  body: string;
  created_at: string;
};

export function appendChatEvent<T extends {status: string; messages: ChatMessage[]}>(
  thread: T | undefined, threadId: string, row: Record<string,unknown>,
): T | undefined {
  if (thread?.status !== "active" || row.thread_id !== threadId) return thread;
  const {id, sender_id, kind, body, created_at} = row;
  if (typeof id !== "string" || typeof sender_id !== "string" ||
      (kind !== "text" && kind !== "call") || typeof body !== "string" ||
      typeof created_at !== "string" || !Number.isFinite(Date.parse(created_at)) ||
      thread.messages.some(message=>message.id === id)) return thread;
  const item: ChatMessage = {id, sender_id, kind, body, created_at};
  const messages = [...thread.messages,item]
    .sort((a,b)=>Date.parse(a.created_at)-Date.parse(b.created_at) || a.id.localeCompare(b.id))
    .slice(-300);
  return {...thread,messages};
}
