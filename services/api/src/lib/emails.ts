/** Transactional emails (v2 design): 600 px, single column, works with images off. Each has a plain-text twin whose FIRST URL is the action link. */
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const ROLE: Record<string, string> = { CHW: "Health worker", CLINICIAN: "Clinician", ORG_ADMIN: "Admin" };
const ROLE_LINE: Record<string, string> = {
  CHW: "You’ll add patients and run triage; clinicians review the results.",
  CLINICIAN: "You’ll do everything a health worker can, and review AI results.",
  ORG_ADMIN: "You’ll manage the team and see the audit log.",
};
export interface Email { subject: string; text: string; html: string }

function shell(title: string, bodyHtml: string, preheader: string): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(title)}</title></head>
<body style="margin:0;background:#F8F8FB;font-family:'Be Vietnam Pro','Noto Sans',Arial,sans-serif;color:#232136">
<span style="display:none;max-height:0;overflow:hidden">${esc(preheader)}</span>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F8F8FB"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;background:#FFFFFF;border:1px solid #EBEAF2;border-radius:16px">
<tr><td style="padding:24px 28px 8px"><span style="display:inline-block;width:32px;height:32px;line-height:32px;text-align:center;background:#065F46;color:#FFFFFF;font-weight:800;border-radius:6px">A</span> <span style="font-size:20px;font-weight:800;color:#065F46;vertical-align:middle">AidCare</span></td></tr>
<tr><td style="padding:8px 28px 28px;font-size:16px;line-height:1.5">${bodyHtml}</td></tr>
<tr><td style="padding:16px 28px;border-top:1px solid #EBEAF2;font-size:13px;line-height:1.5;color:#5C5B6E">AidCare · decision support for community health workers. Not a diagnosis.</td></tr>
</table></td></tr></table></body></html>`;
}
const button = (href: string, label: string) => `<p style="margin:24px 0"><a href="${esc(href)}" style="display:inline-block;background:#065F46;color:#FFFFFF;text-decoration:none;font-weight:700;font-size:17px;padding:14px 24px;border-radius:10px">${esc(label)}</a></p><p style="margin:0;font-size:13px;color:#5C5B6E;word-break:break-all">${esc(href)}</p>`;

export function verifyEmail(a: { firstName?: string; org?: string; link: string; hours: number }): Email {
  const hello = a.firstName ? `Hello ${a.firstName}` : "Hello";
  const lead = a.org ? `tap the button to confirm this address and finish setting up ${a.org}.` : "tap the button to confirm this address.";
  return {
    subject: "Confirm your email for AidCare",
    text: `Confirm your email: ${a.link}\n\n${hello}, ${lead}\nThe link works for ${a.hours} hours. If you did not sign up, ignore this email.\n\nAidCare · decision support for community health workers. Not a diagnosis.`,
    html: shell("Confirm your email", `<h1 style="margin:16px 0 8px;font-size:24px">Confirm your email</h1><p style="margin:0">${esc(hello)}, ${esc(lead)}</p>${button(a.link, "Confirm email")}<p style="margin:16px 0 0;color:#4B4A5C">The link works for ${a.hours} hours. If you did not sign up, ignore this email.</p>`, "Confirm this address to finish setting up AidCare."),
  };
}

export function inviteEmail(a: { inviter?: string; org?: string; role: string; link: string; days: number }): Email {
  const role = ROLE[a.role] ?? a.role; const org = a.org ?? "your clinic"; const who = a.inviter ?? "A colleague";
  return {
    subject: `${who} invited you to ${org} on AidCare`,
    text: `Accept the invitation: ${a.link}\n\n${who} added you to ${org} as ${role}. ${ROLE_LINE[a.role] ?? ""}\nExpires in ${a.days} days. Works on any phone with a modern browser.\n\nAidCare · decision support for community health workers. Not a diagnosis.`,
    html: shell("You’re invited", `<h1 style="margin:16px 0 8px;font-size:24px">You’re invited to ${esc(org)}</h1><p style="margin:0">${esc(who)} added you as a <b>${esc(role)}</b>. ${esc(ROLE_LINE[a.role] ?? "")}</p>${button(a.link, "Accept invite")}<p style="margin:16px 0 0;color:#4B4A5C">Expires in ${a.days} days. Works on any phone with a modern browser.</p>`, `${who} invited you to ${org} on AidCare.`),
  };
}

export function resetEmail(a: { email?: string; link: string; minutes: number }): Email {
  const when = a.minutes >= 60 ? `${Math.round(a.minutes / 60)} hour${a.minutes >= 120 ? "s" : ""}` : `${a.minutes} minutes`;
  return {
    subject: "Reset your AidCare password",
    text: `Choose a new password: ${a.link}\n\nSomeone asked to reset the password${a.email ? ` for ${a.email}` : ""}.\nThe link works for ${when}. If this wasn’t you, you can ignore it; your password stays the same.\n\nAidCare · decision support for community health workers. Not a diagnosis.`,
    html: shell("Reset your password", `<h1 style="margin:16px 0 8px;font-size:24px">Reset your password</h1><p style="margin:0">Someone asked to reset the password${a.email ? ` for ${esc(a.email)}` : ""}.</p>${button(a.link, "Choose a new password")}<p style="margin:16px 0 0;color:#4B4A5C">The link works for ${when}. If this wasn’t you, you can ignore it; your password stays the same.</p>`, "Choose a new password for AidCare."),
  };
}
