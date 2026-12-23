import { MAX_HORIZON_MS, MIN_LEAD_MS } from "../config/settings.ts";

export const FORMAT_EXAMPLE = "25 Dec 6:00pm call the bank";

export const helpText = [
  "Send a task with its date and time, and I'll remind you then.",
  "",
  "Format: DD MMM [YYYY] HH:MM[am|pm] your task",
  "Examples:",
  FORMAT_EXAMPLE,
  "25 Dec 2026 18:00 pay the rent",
  "",
  "Commands:",
  "/start - introduction",
  "/help - this help",
  "/list - your pending defers, soonest first",
  "/changetimezone - change your time zone",
  "/delete <deferID> - delete a defer",
].join("\n");

export const startTextNewUser =
  "I'm Lets Defer. Send me a task with a date and time, and I'll remind you then.\n\nFirst, pick your time zone:";
export const startTextReturningUser = `Welcome back. Send a task like:\n${FORMAT_EXAMPLE}\n\nSend /help for all commands.`;
export const changeTimezoneIntro = "Pick your new time zone:";
export const firstDeferIntro = "Before I can schedule anything, pick your time zone:";
export const listNeedsTimezoneIntro = "Set your time zone first:";
export const zonePickerTitle = (pageNumber: number, pageCount: number) =>
  `Time zones - page ${pageNumber} of ${pageCount}.`;
export const zoneSet = (zone: string) =>
  `Time zone set to ${zone}. New defers use it; existing ones keep their scheduled time.`;
export const zoneSetWelcome = (zone: string) =>
  `Time zone set to ${zone}.\n\nNow send your first defer, for example:\n${FORMAT_EXAMPLE}`;
export const noDateText = `I couldn't read a date and time. Start your message with one, like:\n${FORMAT_EXAMPLE}`;
export const noTaskText = "Add what I should remind you about, after the time.";
export const impossibleDateText = (dateLabel: string) => `${dateLabel} isn't a real date.`;
export const inThePastText = (localLabel: string, suggestYear: boolean) =>
  `${localLabel} has already passed.${suggestYear ? " If you meant next year, include the year." : ""}`;
export const tooSoonText = `That's too close to now. Pick a time at least ${MIN_LEAD_MS / 60_000} minutes ahead.`;
export const tooFarText = `That's too far ahead. Pick a time within ${MAX_HORIZON_MS / 86_400_000} days.`;
export const deferScheduledText = (localTime: string, zone: string, deferID: string) =>
  `Defer scheduled for ${localTime} (${zone})\nDefer ID: ${deferID}`;
export const deleteThisDeferButton = "Delete this defer";
export const scheduleFailedText =
  "I couldn't schedule that defer. Nothing was saved - please try again.";
export const genericFailureText = "Something went wrong. Please try again.";
export const noPendingDefersText = "No pending defers.";
export const listHeaderText = "Pending defers, soonest first:";
export const deferListItemText = (localTime: string, taskExcerpt: string, deferID: string) =>
  `• ${localTime} - ${taskExcerpt}\n/delete ${deferID}`;
export const moreDefersText = (count: number) => `and ${count} more.`;
export const deleteUsageText =
  "Send /delete and the number of the defer, like /delete 12. You'll find the numbers in /list.\nTo remove all of them, send /delete all.";
export const deferDeletedText = (deferID: string) => `Defer ${deferID} deleted.`;
export const deferNotFoundText =
  "I couldn't find that defer. It may have been sent or deleted already. Send /list to see what's left.";
export const allDefersDeletedText = (count: number) =>
  count === 1
    ? "Done. I deleted your 1 pending defer and won't remind you about it anymore."
    : `Done. I deleted ${count} defers and won't remind you about them anymore.`;
export const noDefersToDeleteText = "You have no pending defers, so there's nothing to delete.";
