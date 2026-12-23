import { MAX_HORIZON_MS, MIN_LEAD_MS } from "../config/settings.ts";

export const FORMAT_EXAMPLE = "25 Dec 6:00pm call the bank";

export const helpText = [
  "Send a task with a date and time, and I'll remind you then.",
  "",
  "Write the date first, then the time, then the task:",
  FORMAT_EXAMPLE,
  "25 Dec 2027 9:00am renew my passport",
  "",
  "The year is optional. Without am or pm, the time is read as 24-hour.",
  "",
  "Commands:",
  "/start - say hello and see how it works",
  "/mytime - the current time in your time zone",
  "/list - your upcoming defers",
  "/delete 12 - remove one defer by its number",
  "/delete all - remove all your pending defers",
  "/changetimezone - change your time zone",
  "/help - this message",
].join("\n");

export const startTextNewUser =
  "I'm Lets Defer. Send me a task with a date and time, and I'll remind you then.\n\nFirst, pick your time zone:";
export const startTextReturningUser = `Welcome back. Send a task like:\n${FORMAT_EXAMPLE}\n\nSend /help for all commands.`;
export const changeTimezoneIntro = "Pick your new time zone:";
export const needsTimezoneIntro = "Let's set your time zone first:";
export const zonePickerTitle = (pageNumber: number, pageCount: number) =>
  `Time zones - page ${pageNumber} of ${pageCount}.`;
export const zoneSet = (zone: string) =>
  `Time zone set to ${zone}. New defers use it; the ones you already set keep their time.`;
export const zoneSetWelcome = (zone: string) =>
  `Time zone set to ${zone}.\n\nNow send your first defer, for example:\n${FORMAT_EXAMPLE}`;
export const noDateText = `I couldn't read a date and time in that. Start with the date, then the time, like:\n${FORMAT_EXAMPLE}`;
export const noTaskText = `What should I remind you about? Add it after the time, like:\n${FORMAT_EXAMPLE}`;
export const impossibleDateText = (dateLabel: string) => `${dateLabel} isn't a real date.`;
export const inThePastText = (localLabel: string, suggestYear: boolean) =>
  `${localLabel} has already passed.${suggestYear ? " If you meant next year, include the year." : ""}`;
export const tooSoonText = `That's too close to now. Pick a time at least ${MIN_LEAD_MS / 60_000} minutes ahead.`;
export const tooFarText = `That's too far ahead. Pick a time within ${MAX_HORIZON_MS / 86_400_000} days.`;
export const deferScheduledText = (task: string, when: string, label: string) =>
  `Got it. I'll remind you about "${task}" ${when}.\n\nDefer ${label}`;
export const deleteThisDeferButton = "Delete";
export const scheduleFailedText =
  "That didn't go through, so nothing was saved. Please send it again.";
export const genericFailureText = "Something went wrong. Please try again.";
export const reminderText = (task: string) => `Reminder: ${task}`;
export const noPendingDefersText = `You have no defers yet. Send one like:\n${FORMAT_EXAMPLE}`;
export const listHeaderText = "Your upcoming defers:";
export const deferListItemText = (label: string, task: string, when: string) =>
  `${label}  ${task} - ${when}`;
export const listFooterText = (example?: number) =>
  `To remove one, send /delete and its number${example === undefined ? "" : `, like /delete ${example}`}.`;
export const moreDefersText = (count: number) => `and ${count} more.`;
export const deleteUsageText =
  "Send /delete and the number of the defer, like /delete 12. You'll find the numbers in /list.\nTo remove all of them, send /delete all.";
export const deferDeletedText = (task: string) =>
  `Done. I won't remind you about "${task}" anymore.`;
export const deferNotFoundText =
  "I couldn't find that defer. It may have been sent or deleted already. Send /list to see what's left.";
export const allDefersDeletedText = (count: number) =>
  count === 1
    ? "Done. I deleted your 1 pending defer and won't remind you about it anymore."
    : `Done. I deleted ${count} defers and won't remind you about them anymore.`;
export const noDefersToDeleteText = "You have no pending defers, so there's nothing to delete.";
