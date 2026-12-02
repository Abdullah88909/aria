import type { OutreachContact } from "./types";

// Personalize only from the selected provider contact; never ask the model to guess a name.
export function personalizeGreeting(body: string, contact: OutreachContact): string {
  const name = contact.first_name.trim();
  const filled = body.replace(/\{\{\s*first_name\s*\}\}/g, () => name);
  // Stop at the first salutation punctuation so an inline opening sentence is preserved.
  const greeting = /^\s*(?:Hi|Hello|Hey|Dear)\b[^\n,!:]{0,100}[,!:][ \t]*(?:\r?\n\s*)?/i;
  const greetingLine = /^\s*(?:Hi|Hello|Hey|Dear)\b[^\n]{0,100}\r?\n\s*/i;
  const content = filled.replace(greeting.test(filled) ? greeting : greetingLine, "");
  return `Hi ${name},\n\n${content.trimStart()}`;
}
