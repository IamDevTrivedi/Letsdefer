import { describe, expect, it } from "vitest";
import { parseUpdate } from "./types.ts";

describe("parseUpdate", () => {
  const chat = { id: 9, type: "private" };

  it("reads a message update", () => {
    expect(
      parseUpdate({
        update_id: 1,
        message: { message_id: 5, chat, from: { id: 9 }, text: "/list" },
      }),
    ).toEqual({
      updateId: 1,
      message: { messageId: 5, chat, from: { id: 9 }, text: "/list" },
    });
  });

  it("reads a callback_query update", () => {
    expect(
      parseUpdate({
        update_id: 2,
        callback_query: {
          id: "q1",
          from: { id: 9 },
          message: { message_id: 5, chat },
          data: "del|abc",
        },
      }),
    ).toEqual({
      updateId: 2,
      callbackQuery: {
        id: "q1",
        from: { id: 9 },
        message: { messageId: 5, chat },
        data: "del|abc",
      },
    });
  });

  it("returns undefined for anything that is neither", () => {
    expect(parseUpdate({ update_id: 3, edited_message: { message_id: 5 } })).toBeUndefined();
    expect(parseUpdate({})).toBeUndefined();
    expect(parseUpdate("x")).toBeUndefined();
  });
});
