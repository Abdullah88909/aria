import type { OutreachContact } from "./types";

// Personalize only from the selected provider contact; never ask the model to guess a name.
export function personalizeGreeting(body: string, contact: Pick<OutreachContact, "first_name">): string {
  const name = contact.first_name.trim();
  const filled = body.replace(/\{\{\s*first_name\s*\}\}/g, () => name);
  // Stop at the first salutation punctuation so an inline opening sentence is preserved.
  const greeting = /^\s*(?:Hi|Hello|Hey|Dear)\b[^\n,!:]{0,100}[,!:][ \t]*(?:\r?\n\s*)?/i;
  const greetingLine = /^\s*(?:Hi|Hello|Hey|Dear)\b[^\n]{0,100}\r?\n\s*/i;
  const content = filled.replace(greeting.test(filled) ? greeting : greetingLine, "");
  return `Hi ${name},\n\n${content.trimStart()}`;
}

// Keep sender identity and role addressing deterministic, outside model-generated claims.
export function formatOutreachDraft(body: string, role: string, company: string, contact: OutreachContact | null): string {
  const addressed = contact
    ? personalizeGreeting(body, contact)
    : personalizeGreeting(body, { first_name: role.trim() }).replace(/^Hi /, "Dear ");
  // Replace the permitted sender placeholder and any trailing conventional signature block.
  const unsigned = addressed.replace(/\{\{\s*sender_name\s*\}\}/g, "").trimEnd()
    .replace(/\n(?:[ \t]*\n)*[ \t]*(?:best(?: regards)?|kind regards|warm regards|regards|sincerely|cheers|thanks|thank you)[,!]?[ \t]*(?:\n[^\n]*){0,3}$/i, "").trimEnd();
  return `${unsigned}\n\nBest regards,\n${company.trim()}`;
}
