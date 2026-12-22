export type InlineKeyboardButton = {
  text: string;
  callbackData: string;
};

export type InlineKeyboard = InlineKeyboardButton[][];

export type Chat = {
  id: number;
  type: string;
};

export type Message = {
  messageId: number;
  chat: Chat;
  from: { id: number };
  text?: string;
};

export type CallbackQuery = {
  id: string;
  from: { id: number };
  message?: { messageId: number; chat: Chat };
  data?: string;
};

export type Update = {
  updateId: number;
  message?: Message;
  callbackQuery?: CallbackQuery;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

const parseChat = (value: unknown): Chat | undefined => {
  if (!isRecord(value)) return undefined;
  if (typeof value.id !== "number" || typeof value.type !== "string") return undefined;
  return { id: value.id, type: value.type };
};

const parseFrom = (value: unknown): { id: number } | undefined => {
  if (!isRecord(value) || typeof value.id !== "number") return undefined;
  return { id: value.id };
};

const parseMessage = (value: unknown): Message | undefined => {
  if (!isRecord(value) || typeof value.message_id !== "number") return undefined;
  const chat = parseChat(value.chat);
  const from = parseFrom(value.from);
  if (!chat || !from) return undefined;
  return {
    messageId: value.message_id,
    chat,
    from,
    ...(typeof value.text === "string" ? { text: value.text } : {}),
  };
};

const parseCallbackQuery = (value: unknown): CallbackQuery | undefined => {
  if (!isRecord(value) || typeof value.id !== "string") return undefined;
  const from = parseFrom(value.from);
  if (!from) return undefined;

  let message: CallbackQuery["message"];
  if (isRecord(value.message) && typeof value.message.message_id === "number") {
    const chat = parseChat(value.message.chat);
    if (chat) message = { messageId: value.message.message_id, chat };
  }

  return {
    id: value.id,
    from,
    ...(message ? { message } : {}),
    ...(typeof value.data === "string" ? { data: value.data } : {}),
  };
};

export const parseUpdate = (json: unknown): Update | undefined => {
  if (!isRecord(json) || typeof json.update_id !== "number") return undefined;

  const message = parseMessage(json.message);
  if (message) return { updateId: json.update_id, message };

  const callbackQuery = parseCallbackQuery(json.callback_query);
  if (callbackQuery) return { updateId: json.update_id, callbackQuery };

  return undefined;
};
