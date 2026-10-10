import { describe, expect, it } from "vitest";
import { inviteEmail, resetEmail, verifyEmail } from "../src/lib/emails";

describe("emails", () => {
  const link = "https://aidcare.example/x?token=abc";
  it("text twin puts the action link first (clients and tests read the first URL)", () => {
    for (const e of [verifyEmail({ link, hours: 48, firstName: "Ada", org: "Demo" }), inviteEmail({ link, role: "CHW", days: 7 }), resetEmail({ link, minutes: 60 })]) {
      expect(/https?:\S+/.exec(e.text)![0]).toBe(link); expect(e.html).toContain(`href="${link}"`); expect(e.html).not.toMatch(/<img|<script/i);
    }
  });
  it("escapes names and org so markup cannot be injected", () => {
    const e = inviteEmail({ link, role: "CHW", days: 7, inviter: "<b>Eve</b>", org: "A&B <script>" });
    expect(e.html).not.toContain("<script>"); expect(e.html).not.toContain("<b>Eve</b>"); expect(e.html).toContain("A&amp;B &lt;script&gt;");
  });
  it("states expiries honestly and explains the role in words", () => {
    expect(verifyEmail({ link, hours: 48 }).text).toContain("48 hours"); expect(resetEmail({ link, minutes: 60 }).text).toContain("1 hour"); expect(resetEmail({ link, minutes: 30 }).text).toContain("30 minutes");
    expect(inviteEmail({ link, role: "CLINICIAN", days: 7 }).text).toContain("Clinician"); expect(inviteEmail({ link, role: "ORG_ADMIN", days: 7 }).text).toContain("audit log");
  });
});
