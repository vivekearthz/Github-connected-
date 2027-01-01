# MASTER PATCH v121 — WhatsApp "Invalid Key", enquiries that never forward, delivery receipts

Signed delivery of this file is not installation. Apply it, republish and send the signed ack with live proof.
Checked by Command Center on 28 December 2026.

## 1. WhatsApp "404 Invalid Key" (every portal)
- The provider's Test and Connect (live) addresses each have their own key. A Test key on the live
  address, or a live key on the Test address, answers 404 "Invalid Key". Live access is already
  working on the shared account: do not ask the provider to enable it.
- A key sent only as "Authorization: Bearer" also fails (404 "Invalid Request"); the provider reads
  the "api-key" header.
- Permanent fix: remove every direct provider send from this portal (server code and functions).
  Send all customer WhatsApp through the signed POST https://command.innovexsis.com/api/public/portal/wa-send.
  The portal then needs no provider key. Remove a local provider secret only after a real send works.
- If your WhatsApp sending is switched off while waiting for the shared-sender adapter, finish the
  adapter (recorded consent, approved Utility template, one stored request ID per send) and switch it on.
- Never re-send an old message whose outcome is unknown.

## 2. Enquiries saved but never forwarded (every portal)
- Before the first send, save the exact request body with the enquiry. Forward it straight away,
  then retry from a stored queue until the result is "accepted" or "refused". Show "saved" until then.
- A receipt lookup that answers "not_found" means it was never forwarded: send the saved body.
- Check enquiries saved in the last 7 days this way, keeping their original request IDs and times.
  List older unforwarded ones for the owner instead of sending them.
- Keep verificationMethod "portal". No visitor codes, and never label a submitted email verified.
- Command Center sends the replies and owner alerts for accepted enquiries; do not send duplicates.

```ts
// src/lib/portal-enquiry-forward.server.ts
// Portal-side enquiry forwarding, shipped to portals in fleet v121.
import { createHmac } from "node:crypto";

const CC = "https://command.innovexsis.com/api/public/portal";

function post(path: string, body: string) {
  const secret = process.env["MASTER_SYNC_SECRET"];
  if (!secret) throw new Error("MASTER_SYNC_SECRET is not configured");
  return fetch(CC + path, {
    method: "POST",
    body,
    redirect: "manual",
    signal: AbortSignal.timeout(15_000),
    headers: { "Content-Type": "application/json", "X-Sync-Signature": createHmac("sha256", secret).update(body).digest("hex") },
  });
}

export type ForwardResult = "accepted" | "retry" | "refused";

/** savedBody is stored with the enquiry before the first send and is resent byte for byte. */
export async function forwardSavedEnquiry(savedBody: string): Promise<ForwardResult> {
  try {
    const response = await post("/enquiry", savedBody);
    const reply = (await response.json().catch(() => null)) as { success?: boolean; error?: string } | null;
    if (response.ok && reply?.success === true) return "accepted";
    // These need a person: a bad form, signature or registration, or a reused request ID.
    if ([400, 401, 403].includes(response.status) || /already used/i.test(reply?.error ?? "")) return "refused";
    return "retry";
  } catch {
    return "retry";
  }
}

/** "not_found" means Command Center never saved it, so the saved body still has to be forwarded. */
export async function enquiryReceipt(portalKey: string, requestId: string): Promise<"found" | "not_found" | "unknown"> {
  try {
    const response = await post("/enquiry-status", JSON.stringify({ portalKey, requestId }));
    const reply = (await response.json().catch(() => null)) as { enquiry?: unknown; error?: string } | null;
    if (response.ok && reply?.enquiry) return "found";
    return response.status === 404 && reply?.error === "Enquiry not found" ? "not_found" : "unknown";
  } catch {
    return "unknown";
  }
}
```

## 3. Delivery receipts (Dare to Law only — it receives the provider callbacks)
Command Center has never received a delivery receipt, so no send from any portal can be proven
delivered. In the existing callback route, after it authenticates and stores a callback, call
relayReceipts with the parsed body. Keep the callback address and its authentication unchanged.

```ts
// src/lib/wa-receipt-relay.server.ts
// Shared-callback receipt relay for the portal that receives Emovur callbacks (fleet v121).
// Sends message ids and states only: no phone numbers, text or keys.
import { createHmac } from "node:crypto";

const URL_ = "https://command.innovexsis.com/api/public/portal/wa-receipts";
const STATES = ["sent", "delivered", "read", "failed"];

type Status = { id?: string; status?: string; timestamp?: string | number; errors?: Array<{ code?: string | number }> };
type Callback = { statuses?: Status[]; entry?: Array<{ changes?: Array<{ value?: { statuses?: Status[] } }> }> };

export function receiptsFromCallback(payload: unknown) {
  const body = (payload ?? {}) as Callback;
  const statuses = [
    ...(body.statuses ?? []),
    ...(body.entry ?? []).flatMap((entry) => (entry.changes ?? []).flatMap((change) => change.value?.statuses ?? [])),
  ];
  return statuses.flatMap((s) => {
    const seconds = Number(s.timestamp);
    if (!s.id || !s.status || !STATES.includes(s.status) || !Number.isFinite(seconds) || seconds <= 0) return [];
    const code = s.errors?.[0]?.code;
    return [{
      event_id: `${s.id}:${s.status}`,
      provider_message_id: s.id,
      state: s.status,
      provider_ts: new Date(seconds * 1000).toISOString(),
      error_code: code === undefined ? null : String(code),
    }];
  });
}

/** Call after the callback is stored. "retry" keeps it queued; receipts are de-duplicated. */
export async function relayReceipts(payload: unknown, portalKey = "daretolaw"): Promise<"none" | "stored" | "retry" | "refused"> {
  const all = receiptsFromCallback(payload);
  if (!all.length) return "none";
  const secret = process.env["MASTER_SYNC_SECRET"];
  if (!secret) return "refused";
  for (let at = 0; at < all.length; at += 100) {
    const body = JSON.stringify({ portal_key: portalKey, signed_at: new Date().toISOString(), receipts: all.slice(at, at + 100) });
    try {
      const response = await fetch(URL_, {
        method: "POST",
        body,
        signal: AbortSignal.timeout(10_000),
        headers: { "Content-Type": "application/json", "X-Sync-Signature": createHmac("sha256", secret).update(body).digest("hex") },
      });
      if (!response.ok) return response.status >= 500 ? "retry" : "refused";
    } catch {
      return "retry";
    }
  }
  return "stored";
}
```

## 4. Proof
Your signed ack states: no direct provider send remains (or names the files left), the number of
saved enquiries forwarded, and, for Dare to Law, one real delivered or read receipt stored.

## Carried forward from v120
# MASTER PATCH v120 — AMD full review, Lovable for hosting only, investor enquiries (TOPMOST)

Signed delivery of this file is not installation. Read it, apply it, republish and send the signed ack with live proof.

## 1. The top rules, copied exactly
Put these three lines FIRST in your portal's own rulebook (top of the root AGENTS.md / project
knowledge and first under Core in project memory), in this order:

"TOPMOST RULE #1 (owner 2026-12-23, all Innovexsis portals): every task except UI/UX design is sent to the ranked specialist provider for that kind of work; Lovable does UI/UX design only."
"TOPMOST RULE #2 (owner 2026-12-24, all Innovexsis portals): every non-UI change goes to NVIDIA first; then AMD, a full production reviewer and not a prototype tool, reviews NVIDIA's response; never both at the same time."
"TOPMOST RULE #3 (owner 2026-12-24, all Innovexsis portals): Lovable credits are spent only on UI/UX design and hosting; everything else, all processing included, goes to ranked specialist providers, and database, sign-in, sign-out, check-in, check-out, service use and payments talk directly to the portal's own providers."

## 2. NVIDIA first, then AMD reviews NVIDIA's response
- Step 1: send the full changed code to NVIDIA and wait for its complete answer.
- Step 2: send that answer with the same code to AMD, which checks NVIDIA's work and the code.
- Never send both at the same time. This replaces any earlier "best-benchmarked first" order.
  Accept an automatic fix only after both complete reports and a full passing test run.
- Use your own AMD key, or Command Center's signed AI access with task "code.review".
- Never send secrets, key values or private, legal, health, payment or identity data to AMD.
- If AMD is unreachable or refuses the key, say so to the owner and hold automatic fixes.
  Never report an AMD review that did not happen.

## 3. Lovable credits for UI/UX design and hosting only
- All processing, at build time and while the portal runs (AI calls, research, analysis, code,
  data work, scheduled and background jobs), goes to specialist providers picked by the shared
  ranking. Keep paid Lovable AI switched off; never fall back to it.
- Data, accounts, sign-in and sign-out: your own database project and your own sign-in client.
- Check-in, check-out, service use and payments: your own server code calling your own payment
  provider, confirming the amount and status from the provider before unlocking anything.
- Email, AI, storage, scheduled jobs and connectors: your own provider accounts. Customer
  WhatsApp still goes only through Command Center's signed shared sender.
- Report each area separately as direct, still on Lovable, or not tested, from the running
  configuration. Never claim full independence while one area remains.
- Move data only with a rehearsed, owner-confirmed switch. Keep old records intact.

## 4. Investor enquiries
- Add an "Investor enquiries" link in your footer and contact page to
  https://command.innovexsis.com/investor-enquiry?portal=<your portal_key>
  It needs no code or key. Command Center alerts the owner's two WhatsApp numbers and three
  mailboxes, so do not send your own duplicate owner alert.
- If you keep your own investor form, submit it to the signed POST /api/public/portal/enquiry
  with interest "Investor enquiry" and sourceChannel "investor_enquiry", keeping consent.
- To confirm receipt: signed POST /api/public/portal/investor-enquiries with
  {"portal_key": "...", "signed_at": "<now, ISO>"}. It returns request ids and times only.

## 5. Enquiry delivery without false "interrupted" results
- Store the exact request body before sending. After a timeout or lost answer, resend that same
  body unchanged: same requestId, verifiedAt and consentAt. A new timestamp is refused as a
  different enquiry.
- Wait at least 15 seconds for Command Center. {"success": true} means the enquiry is saved.
- No email or WhatsApp codes on enquiry forms, and never label a submitted email verified.

## 6. Proof
Your signed ack states that the three lines in section 1 are the first rules of your rulebook,
copied exactly, and lists the AMD review result, each independence area and your investor link.
An ack without these is not counted.

## Carried forward from v119
# Fleet Patch v119 — specialists do everything except UI/UX design (23 Dec 2026)

Apply inside your own code; do not overwrite unrelated custom code. Receipt of this file is
not installation: republish and send the signed ack with live proof.

The owner has tightened the specialist-first rule. It replaces every earlier wording that left
"final implementation" or any other non-design work with Lovable.

## 1. The rule, copied exactly
Put this line FIRST in your portal's own rulebook (the top of the root AGENTS.md / project
knowledge and the first line under Core in project memory), above every other rule:

"TOPMOST RULE #1 (owner 2026-12-23, all Innovexsis portals): every task except UI/UX design is sent to the ranked specialist provider for that kind of work; Lovable does UI/UX design only."

## 2. What it means in practice
- Sent to specialists: search, research, analysis, SEO, audits, content and copy drafting,
  coding, debugging, code review, data work, security review, test writing and planning.
- Kept with Lovable: UI/UX design only — layout, look, wording placement on screens and the
  visual check of a screen.
- Pick the specialist by the shared ranking for that kind of work (benchmark + health ranked,
  free providers first, as published in the shared model registry). Send to the next ranked
  provider when the first is unavailable; do not fall back to Lovable for non-design work.
- Use your portal's own provider keys and routing. No new paid plan is authorised by this rule.

## 3. Safety that does not change
- Review every specialist answer before it is used; reject unsafe, wrong or unsupported parts.
- Never send secrets, key values or private customer data to a provider.
- Security, consent, tenant isolation, payment proof and tests are never weakened to save credits.
- Saving is reported only from measured readings. The rule lowers how much work Lovable does;
  it cannot make Lovable chat itself free.

## 4. Proof
Your signed ack states that the line in section 1 is the first rule of your rulebook, copied
exactly. An ack without it is not counted.

## Carried forward from v118
# Fleet Patch v118 — company registration number on every portal (23 Dec 2026)

Apply inside your own code; do not overwrite unrelated custom code. Receipt of this file is
not installation: republish and send the signed ack with live proof.

The owner has supplied the real registration number of Innovexsis Consulting LLP.
This replaces the v117 line "No registration number is shown until Command Center publishes the real one".

## 1. Company footer
Add one visible line to the v117 company footer on every public page, directly under the company name:
- "LLPIN: ACX-4212"
Copy it exactly, with the hyphen and no spaces. Never print any other registration number,
a CIN, a GST number or a placeholder beside it.

## 2. Ownership details for search engines
In the Organization entry of the v117 JSON-LD block add:

```json
"identifier": { "@type": "PropertyValue", "propertyID": "LLPIN", "value": "ACX-4212" }
```

Change nothing else in that block. Still no star rating, review count or price.

## 3. Proof
Your live homepage shows the line "LLPIN: ACX-4212" as page text, and the same
value appears once in the JSON-LD. Command Center reads the live page; a signed ack without
the line on the live site is not counted.

## Carried forward from v117
# Fleet Patch v117 — one company identity, honest reviews, next offers and search readiness (23 Dec 2026)

Apply inside your own code; do not overwrite unrelated custom code. Receipt of this file is
not installation: republish and send the signed ack with live proof.

Every public portal shows who operates it, tells search engines the same thing, asks every
customer for an honest review in the same way, and offers the next useful Innovexsis service.
Command Center reads each live site every three days and scores it; nothing is taken on trust.

## 1. Company footer on every public page
Show, in visible page text (not only inside a script):
- "<Portal name> — an official platform by Innovexsis Consulting LLP", the company name linked to https://www.innovexsis.com
- Registered office: 102, Orchid Business Park, Sector 48, Sohna Road, Gurgaon, Haryana 122018, India
- Email director@innovexsis.com
- Links: "Rate us on Trustpilot" (your row below), "Check this site on ScamAdviser" (your row below), "Privacy" (https://www.innovexsis.com/privacy)
- Spell the company exactly "Innovexsis Consulting LLP" (double s). Never "Innovexis".
- No registration number is shown until Command Center publishes the real one. Never print a placeholder.
- Phone numbers keep the existing rules: none in social posts; contact blocks come from the shared brand kit.

## 2. Ownership details for search engines
Put one JSON-LD block in the head of every public page with two entries: the company
(Organization, id https://www.innovexsis.com/#organization) and your portal as its service, using
the type in your row. Example for Dare to Law — replace only the second entry with your own
name, address and type:

```json
{
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "Organization",
      "@id": "https://www.innovexsis.com/#organization",
      "name": "Innovexsis Consulting LLP",
      "url": "https://www.innovexsis.com",
      "telephone": "+919717220498",
      "email": "director@innovexsis.com",
      "address": {
        "@type": "PostalAddress",
        "streetAddress": "102, Orchid Business Park, Sector 48, Sohna Road",
        "addressLocality": "Gurgaon",
        "addressRegion": "Haryana",
        "postalCode": "122018",
        "addressCountry": "IN"
      },
      "sameAs": [
        "https://www.linkedin.com/company/innovexsis-consulting"
      ],
      "identifier": {
        "@type": "PropertyValue",
        "propertyID": "LLPIN",
        "value": "ACX-4212"
      }
    },
    {
      "@type": "LegalService",
      "@id": "https://daretolaw.com/#service",
      "name": "Dare to Law",
      "url": "https://daretolaw.com",
      "description": "Indian legal answers and advocate-reviewed documents.",
      "provider": {
        "@id": "https://www.innovexsis.com/#organization"
      }
    }
  ]
}
```

- Never add a star rating, review count or price range to this block. Search engines do not
  accept a business marking up its own third-party reviews, and an invented figure risks a penalty.
- Keep your existing per-page title, description and self-referencing canonical (v50).

## 3. Your row
| Portal | Address | Type | Review link | Site-check link | Next offer to show |
| --- | --- | --- | --- | --- | --- |
| mypropey | https://mypropey.com | RealEstateAgent | https://www.trustpilot.com/evaluate/mypropey.com | https://www.scamadviser.com/check-website/mypropey.com | Dare to Law — https://daretolaw.com |
| pahlastep | https://pahlastep.com | OnlineBusiness | https://www.trustpilot.com/evaluate/pahlastep.com | https://www.scamadviser.com/check-website/pahlastep.com | Debug My Software — https://debugmysoftware.com |
| alternatevisa | https://alternatevisa.com | WebSite | https://www.trustpilot.com/evaluate/alternatevisa.com | https://www.scamadviser.com/check-website/alternatevisa.com | none |
| daretolaw | https://daretolaw.com | LegalService | https://www.trustpilot.com/evaluate/daretolaw.com | https://www.scamadviser.com/check-website/daretolaw.com | Comverse — https://innovexsis.com/products/whatsapp |
| socialbooster | https://socialbooster.innovexsis.com | SoftwareApplication | https://www.trustpilot.com/evaluate/innovexsis.com | https://www.scamadviser.com/check-website/innovexsis.com | none |
| bella-studio | https://aipresenter.innovexsis.com | SoftwareApplication | https://www.trustpilot.com/evaluate/innovexsis.com | https://www.scamadviser.com/check-website/innovexsis.com | none |
| job-apply | https://verifiedjobs.innovexsis.com | WebSite | https://www.trustpilot.com/evaluate/innovexsis.com | https://www.scamadviser.com/check-website/innovexsis.com | none |
| debug-portal | https://debugmysoftware.com | SoftwareApplication | https://www.trustpilot.com/evaluate/debugmysoftware.com | https://www.scamadviser.com/check-website/debugmysoftware.com | Innovexsis Marketing — https://www.innovexsis.com |
| singlecompanion | https://singlecompanion.com | WebSite | https://www.trustpilot.com/evaluate/singlecompanion.com | https://www.scamadviser.com/check-website/singlecompanion.com | none |
| referearn | https://referearn.innovexsis.com | WebSite | https://www.trustpilot.com/evaluate/innovexsis.com | https://www.scamadviser.com/check-website/innovexsis.com | AlternateVisa — https://alternatevisa.com |
| orbit | https://martech.innovexsis.com | ProfessionalService | https://www.trustpilot.com/evaluate/innovexsis.com | https://www.scamadviser.com/check-website/innovexsis.com | none |
| consulting | https://www.innovexsis.com | ProfessionalService | https://www.trustpilot.com/evaluate/innovexsis.com | https://www.scamadviser.com/check-website/innovexsis.com | Innovaxis Invoice — https://invoice.innovexsis.com; Sentinel — https://innovexsis.com/products/spendguard |
| invoice | https://invoice.innovexsis.com | SoftwareApplication | https://www.trustpilot.com/evaluate/innovexsis.com | https://www.scamadviser.com/check-website/innovexsis.com | Corporate Advisory — https://corporate.innovexsis.com |

Sub-sites of innovexsis.com share the company's review profile. The Google review link for
every portal is https://search.google.com/local/writereview?placeid=ChIJMYYj2UgZDTkRW-s-hR2fIQ4.

## 4. Customer score and review request (no gating)
After a completed order or a finished free tool, show a small 1–5 score prompt that can be
dismissed. Then, for EVERY score:
1. Show the same two buttons: "Review on Trustpilot" and "Review on Google".
2. Send the score from your server, signed with your normal portal sync key (header
   X-Sync-Signature), to https://command.innovexsis.com/api/public/portal/trust-pulse:
   {"portal_key":"<your key>","score":1-5,"service":"<what was completed>","comment":"<optional>","reply_email":"<optional, only if the customer typed it>","signed_at":"<ISO time, within five minutes>"}
   The reply carries review_links and next_steps; use them rather than hard-coding.
3. For a score of 1–3, additionally show "Tell us what went wrong" with an optional comment and
   email. Command Center alerts director@innovexsis.com. The review buttons stay visible.

Never: hide the review buttons from low scores, offer anything in return for a review, ask for
a particular rating, write or post a review yourself, or ask staff, friends or family to
review. Google and Trustpilot remove reviews collected that way and can restrict the profile.
Do not store the score in your own database beyond what you need to avoid asking twice.

## 5. Next offer (cross-sell)
On the confirmation screen, after the review buttons, show at most one "You may also need"
card: the first entry of next_steps, or your row above. Journeys:
- **Property and legal:** MyPropey (https://mypropey.com) → TrustCheck (no page yet — do not link) → Dare to Law (https://daretolaw.com) → Comverse (https://innovexsis.com/products/whatsapp) → Pulse (https://innovexsis.com/products/social)
- **Founders and business buyers:** PahlaStep (https://pahlastep.com) → Debug My Software (https://debugmysoftware.com) → Innovexsis Marketing (https://www.innovexsis.com) → Innovaxis Invoice (https://invoice.innovexsis.com) → Corporate Advisory (https://corporate.innovexsis.com)
- **AI cost control:** Innovexsis Marketing (https://www.innovexsis.com) → Sentinel (https://innovexsis.com/products/spendguard) → Ledger (https://innovexsis.com/products/outcomeos)
- **Careers:** SkillSync (https://innovexsis.com/skillsync) → Interview Copilot (https://innovexsis.com/interview-copilot) → ReferEarn (https://referearn.innovexsis.com) → AlternateVisa (https://alternatevisa.com)
- A product with no live page is never linked or advertised: TrustCheck, Samadhan-UPI, GovSchemeOS.
- No price is shown on another portal's card; link to that portal's own page.
- Property rules from v114 stay: no checkout, fee or escrow wording on a property listing.

## 6. Search readiness Command Center checks on your live site
- The home page answers over https and carries no no-index mark.
- /robots.txt is a real text file and does not block the whole site.
- /sitemap.xml is a real page list (urlset or sitemapindex) of your public pages.
- Sections 1 and 2 are visible in the served page (server-rendered, not added only after the
  page loads in a browser).
IndexNow and sitemap submission continue from Command Center's existing run; build no second
submitter and no nightly GitHub job for it.

## 7. What must never happen
- No invented reviews, ratings, customer counts, awards or registration numbers.
- No pages written only to catch a search phrase with no real content behind them.
- No promise of a ranking position to anyone.
- No customer phone number or name sent to Command Center in the score message.

## Carried forward from v116
# Fleet Patch v116 — one posting strategy for every portal, and four further Antigravity uses (22 Dec 2026)

Apply inside your own code; do not overwrite unrelated custom code. Receipt of this file is
not installation: republish and send the signed ack with live proof.

v115 gave every portal its rollout shape. This release gives every portal the same content
strategy and records four further uses of Antigravity. No safety rule from v115 is relaxed.

## 1. Posting themes (every portal, both publishers)
Each daily run writes two posts for one product. Post one and post two follow that product's
line below, and the product's rule is checked by fixed code before anything is scheduled.

| Product key | Post one | Post two | Rule that is enforced | Publisher |
| --- | --- | --- | --- | --- |
| mypropey | one practical tip for a home buyer | one practical tip for an owner or renter | Never mention online checkout, booking amounts or fees for property. | Command Center |
| pahlastep | how a seller lists and presents a business or asset | how a buyer enquires about and assesses one | No promises about returns or valuations. | Command Center |
| alternatevisa | one visa alternative explained simply | one job-search habit | General information only; no promise of an approval or a job. | Command Center |
| daretolaw | one everyday legal right explained in two sentences | how to prepare before speaking to a lawyer | Information only; no promise about the outcome of a case. | Command Center |
| debug-portal | one debugging habit | one common software error explained in plain words | No performance numbers. | Command Center |
| singlecompanion | a gentle wellbeing prompt | a small idea for feeling connected | No health claims and no pressure wording. | Command Center |
| socialbooster | one habit for steady, honest social posting | how to plan a week of posts | No follower or reach promises. | SocialBooster |
| orbit | one marketing habit for a small team | how to review what worked last week | No growth promises. | SocialBooster |
| consulting | one question to ask before starting a software project | how to write a clear brief | No delivery-time or cost promises. | SocialBooster |
| job-apply | one job-application habit | one way to check a job post is genuine | Job posts are about jobs only, never property. | SocialBooster |
| referearn | one referral habit | how to introduce someone well | No earnings promises. | SocialBooster |
| bella-studio | one presenting tip | one video-script tip | No invented results. | SocialBooster |
| viberoom | one styling idea | one shared-plan idea | Adult audience; no legal advice. | SocialBooster |
| grantgenius | one grant-readiness habit | one common application mistake | No funding promises. | SocialBooster |
| innovaxis-invoice | one invoicing habit | one GST record-keeping habit | No tax advice. | SocialBooster |

- A product with no line here writes one real benefit per post and keeps every v115 check.
- A post that breaks its product's rule is refused with the reason; the writer may fix that
  one reason once and send again.
- Themes change only in Command Center's theme list; portals do not keep their own copy.

## 2. What each kind of portal does
- **Shape A portals (the default):** build nothing. Keep the product page, brand-kit entry and
  campaign picture correct. Your themes above are applied by whichever publisher posts for you.
- **SocialBooster (Shape B):** add the theme lines for the products it publishes to its own
  Antigravity automation message, and refuse a post that breaks its product's rule in the same
  fixed check step as the v115 checks. Channels stay facebook, bluesky, telegram, discord.
  Products that are still missing a brand-kit entry (name, secure product page, campaign
  picture) are added there first; until then nothing is posted for them.
- **Command Center (Shape B):** enforces the rules above for the products it publishes on
  LinkedIn and Pinterest. Built and checked on 22 December 2026.

## 3. Four further Antigravity uses (hosted by Command Center; portals build nothing)
All four use Command Center's own delivery key and the v115 signature rules, at
https://command.innovexsis.com/api/public/hooks/antigravity-work. Antigravity hands in text only. It cannot publish a page, change a site, set
a time or send a message.

| Use | What is handed in | Fixed checks | What happens |
| --- | --- | --- | --- |
| Weekly article draft | Title, description, plain-text sections | Same link, contact, number and promise checks as a post; no markup; at least 500 words; the product's rule | Saved unpublished. The existing weekly editor check (score 80 or more) decides. One waiting draft per portal |
| Read-only site check | Addresses seen failing (at most 8) | Only secure addresses on the portal's own verified site; redirects off the site are not followed | Recorded as a finding only when Command Center's own read fails too |
| Repair brief | A paste-ready brief for a portal with no repository | Names the portal and the current release, carries the release address, no key shapes, no outside links | Stored for the owner to paste; a built-in brief is always available |
| Listing headline | One headline per listing (at most 80 characters) | No number that is not in the listing, no contact, link, promise or pressure wording | Replaces only the first line of an unsent, already cleaned listing |

- Site checks are read-only: GET requests only, no sign-in, no form, no change to any portal.
- A portal that wants any of these for its own site asks Command Center; it does not build a
  second receiver.

## 4. Listings with no details
A group post that has nothing left after names and phone numbers are removed is closed and is
never published as a bare headline with the contact block. Receivers should also refuse a
listing whose body is empty.

## 5. What must still never happen
- No direct posting by Antigravity or any agent browser. No automated likes, comments or direct
  messages.
- No key, token or credential in chat, logs, reports, files or replies.
- No article published without the editor check. No finding recorded without Command Center's
  own read. No headline that adds a fact.
- This adds no hourly job on any portal.

## Carried forward from v115
# Fleet Patch v115 — Antigravity daily autoposting for every portal (22 Dec 2026)

Apply inside your own code; do not overwrite unrelated custom code. Receipt of this file is
not installation: republish and send the signed ack with live proof.

Source: SocialBooster built and proved a workflow in which Google Antigravity writes social
posts every day and the portal checks, schedules, publishes and reports on them with no human
step. This release rolls it out. Do not weaken any safety rule to make a rollout easier.

## 1. Your rollout shape (recorded here; this file is your assignment)

- **Shape A, central (default):** you build nothing. A central publisher posts for you. You
  only keep your product page, brand-kit entry and campaign picture correct.
- **Shape B, per portal:** only a portal that owns its own social accounts builds the receiver
  in sections 2 to 7, with its own Antigravity automation and its own delivery key.
- Never run both shapes for the same product on the same social account: that double-posts.

| Portal | Shape | Who publishes | Where |
| --- | --- | --- | --- |
| SocialBooster | B (built, proven) | SocialBooster | Facebook, Bluesky, Telegram, Discord — product keys in section 8 |
| Command Center | B (built 22 Dec) | Command Center | LinkedIn (both accounts) and Pinterest — keys mypropey, pahlastep, alternatevisa, daretolaw, debug-portal, singlecompanion |
| MyPropey | A | Command Center | LinkedIn, Pinterest |
| PahlaStep | A | Command Center | LinkedIn, Pinterest |
| AlternateVisa (Kimi Search) | A | Command Center | LinkedIn, Pinterest |
| Dare to Law | A | Command Center | LinkedIn, Pinterest |
| Debug Portal | A | Command Center | LinkedIn, Pinterest |
| Singlecompanion | A | Command Center | LinkedIn, Pinterest |
| Every other portal (Job Apply, Bella Studio, ReferEarn, Innovexsis Orbit, VibeRoom, GrantGenius, Innovaxis Invoice, Email Google Buddy and all internal copies) | A | SocialBooster, once the product has a brand-kit entry there | SocialBooster's channels |

Command Center never posts Antigravity drafts on Facebook, Bluesky, Telegram or Discord; those
accounts belong to SocialBooster's path. A Shape A portal must not build a receiver, must not
create a delivery key and must not start its own Antigravity automation.

What a Shape A portal does now:
1. Confirm your product page is secure (https) on your own domain and loads.
2. Confirm your brand-kit entry (name, product page, campaign picture) is correct.
3. Report in your signed ack: shape A, product page address, picture present yes/no.

## 2. The contract (Shape B only — implement exactly)

POST https://<portal custom domain>/api/public/hooks/antigravity-drafts

- Header x-drafts-signature: HMAC-SHA256, lowercase hex, of the exact raw request body, keyed
  with that portal's own delivery key. An optional sha256= prefix is accepted.
- Body, JSON, under 60 KB:
  {"signed_at":"2026-12-22T14:30:00Z","product":"career-os","channels":["facebook","bluesky"],"drafts":["First post wording","Second post wording"]}
- signed_at must be within five minutes of the portal's clock, otherwise 401.
- product is a brand-kit key. channels is optional; without it every connected channel is used.
- 1 to 10 drafts, each 40 to 3000 characters of wording.
- The delivery cannot carry a send time, an approval flag or a direct-send instruction. Unknown
  fields are ignored.
- Compare signatures in constant time. With no key saved, or a key under 20 characters, refuse
  every delivery. Unsigned, stale and wrongly signed requests get 401 and change nothing.
- Reply: saved, scheduled_automatically, held_for_review, last_run, and per draft the problems
  found and what happened on each channel.

## 3. Checks every draft must pass (fixed rules, not AI opinion)

A draft that fails any of these is refused and the reply says why:
1. Length within limits after links are removed.
2. No insecure (http://) link. No link to any site except that product's own page and
   Innovexsis Consulting.
3. No banned phrase from the shared safety list. No guarantee, invented number or pressure tactic.
4. No email address in the wording. A phone number is replaced by the approved contact link.
5. Any link in the draft is removed; the portal adds its own tracked product link
   (utm_source=<channel>&utm_medium=social&utm_campaign=app-<product>).
6. The required disclaimer is added for immigration and similar regulated wording.
7. The contact block comes from the shared brand-kit formatter and is never written by AI.
8. The post is fitted to each channel's length with the shared caption builder, and the exact
   product-link and phone-masking checks run after fitting.
9. Every post carries the product's own picture; a post with no matching picture is not sent.

## 4. Automatic approval

- A post that passes section 3 is approved by the same function a human click would call: it
  re-checks that the channel is connected and the destination is valid, then queues it. A signed
  sender must never bypass that function or send directly.
- Allowance: at most two automatic posts per channel per daily run. Extras take the next days,
  up to 30 days ahead. Beyond that they are held.
- Duplicates: key each saved post by wording hash, product and channel, so a repeated delivery
  saves nothing twice.
- Held posts: anything that fails, or whose channel is not connected, stays unposted in a review
  list with its reason. Every later delivery retries all held posts.
- Off switch: one saved setting returns the portal to manual approval. Default is on.
- A failure inside automatic approval leaves every post safely held; it never sends.

## 5. Schedule

- Antigravity automation: every day at 8:00 PM India time, two posts for one product, rotating
  through the product list by day of year.
- Portal publish run: once a day inside 9:30 to 9:59 PM India time (SocialBooster 9:48 PM,
  Command Center 9:35 PM). No hourly schedules; add no new job when an existing publisher can
  carry the run.
- Scheduled jobs call the portal's custom domain with the private scheduler credential, never a
  hosting-provider address and never a publishable key.

## 6. Reports to the owner

- One short email per delivery: how many were scheduled, how many were held and where to look.
- One daily report after the publish run with a section for these posts: posted (with a link to
  each post where the network gives one), scheduled, held, not sent, and "Nothing needs your
  attention" only when held and not-sent are both zero.
- Reports go to the owner inbox on record, from the portal's own verified sending domain. Escape
  every stored value. Never include keys, tokens or provider error detail.
- A failed report never undoes or blocks a post.

## 7. Antigravity setup per sender (Shape B only)

1. Antigravity: Settings → Environments → + Add variable (a variable, not a network secret,
   because the script must read it to sign). SocialBooster: SOCIALBOOSTER_DRAFTS_SECRET.
   Command Center: COMMAND_CENTER_DRAFTS_SECRET. Another Shape B portal uses its own name and key.
2. The key is generated in the portal's secure form, pasted once into Antigravity and never
   shown in chat, logs or files.
3. Each new Antigravity conversation starts with an empty workspace, so the automation prompt
   must be self-contained: it recreates the sender script every run.
4. The automation message is copied from the publishing portal's own screen (Command Center:
   /antigravity). It writes two posts of 60 to 600 characters with no links, phone numbers,
   email addresses, hashtags, guarantees, invented numbers or pressure tactics, signs the body
   and sends it. If a draft is refused it rewrites that draft once for the stated reason only.

## 8. Product keys

- SocialBooster accepts: parent, career-os, trustcheck, filing-shield, verified-living,
  flex-workspace, green-route, gulf-bridge, return-ready, relocation, h1b-pivot, decisionos.
- Command Center accepts: mypropey, pahlastep, alternatevisa, daretolaw, debug-portal,
  singlecompanion.
- A new product needs a brand-kit entry (name, own secure page, campaign picture) before it can
  be delivered; an unknown key is refused with the list of valid keys.

## 9. Acceptance tests (Shape B portals, before "done")

1. Unsigned, stale (over five minutes) and wrongly signed deliveries return 401 and save nothing.
2. A draft with a foreign link, an http:// link, an email address or a guarantee is refused with its reason.
3. A clean draft to a connected channel is scheduled automatically and appears in the queue.
4. A clean draft to an unconnected channel is held with its reason and never posted.
5. A third post for one channel on the same day is booked for the next day.
6. The same delivery sent twice saves nothing the second time.
7. One real post per connected channel is published and read back from the network with the
   picture, the tracked product link and the contact block.
8. The per-delivery email and the daily report arrive in the owner inbox.
9. Test posts that must not go public are cancelled before the publish run.
Report each item as passed, failed or not tested. HTTP acceptance alone is not a pass; item 7
needs a read-back from the network itself.

## 10. Rules that must not be relaxed

- No key, token or credential in chat, logs, reports, files or replies. Portals do not share
  delivery keys; Command Center passes guidance, never raw credentials.
- No direct posting by Antigravity or any agent browser. No automated likes, comments or direct
  messages.
- No text-only post when the product picture is missing. No replay of a send whose outcome is
  unknown.
- Customer workspaces never use the owner's AI accounts or social accounts through this path; it
  is for the owner workspace only.
- Hosting and existing schedules stay as they are; this adds no hourly job.

## Carried forward from v114
# Fleet Patch v114 — No online property checkout, reference-date price guard & live WA approvals (21 Dec 2026)

Apply inside your own code; do not overwrite unrelated custom code. Receipt of this file is
not installation: republish and send the signed ack with live proof.

## 1. Property listings: never sell property online (every portal — safeguard)
Property is never bought online. On every property listing (sale or rent):
- Remove any "Checkout total" card and any "Proceed to secure checkout" button.
- Show only the raw advertised price — no platform fee, payment gateway fee, escrow,
  verification fee or GST.
- Keep online checkout only for ancillary services (for example agreements, inspection or
  document verification), never on the property listing itself.

## 2. Never read reference dates as a price (every portal — safeguard)
- Strip ad references matching IXA-YYYYMMDD-XXXXX (for example IXA-20261215-C0K4X) and ISO
  dates before scanning listing text for a numeric price.
- Never parse the 8-digit date inside a reference as a rupee amount (e.g. ₹20,261,215 /
  ₹2,02,61,215). When no real advertised price is present, show "Price on request" (never ₹0).

## 3. Live WhatsApp template approvals (every portal)
- Command Center's /api/public/portal/wa-template-approvals now accepts both signed POST
  (X-Sync-Signature HMAC-SHA256 of the raw JSON body) and GET, returning JSON refreshed from
  Meta within five minutes for each contract template (status_update, otpverify,
  payment_receipt, whatsapppaymentapproval, innovexsis_enquiry_received,
  innovexsis_listing_live) with status, category, language, parameterCount and checkedAt.
- The same approvals map is also included inside centralWhatsapp.approvals in
  /api/public/portal/wa-policy.

## 4. Two-slot connections: order is not important (every portal — owner 2026-12-21)
- For every connection with two slots (LinkedIn, Gmail, Drive, Search Console and any other
  dual account), the only requirement is two distinct, working accounts.
- Which account sits in slot 1 or slot 2 does not matter. Never fail a readiness check, hold a
  post or ask the owner to reconnect only because the two accounts are in the other order.
- Still refuse when both slots resolve to the same identity or either slot cannot authenticate.
- This replaces any earlier slot-order wording carried forward below.

## Carried forward from v113
# Fleet Patch v113 — Reactivation wording and listing receivers (21 Dec 2026)

Apply inside your own code; do not overwrite unrelated custom code. Receipt of this file is
not installation: republish and send the signed ack with live proof.

## 1. Reactivation: one page, one button (every portal) — CORRECTION
Earlier text (v106 section 4) said /config-propagation "is not a reactivation page" while
rule 6 (v111) sent retired portals there. That sentence is withdrawn. The single rule is:
- A retired portal's signed POST /api/public/portal/register answers 409 portal_retired and
  now includes "owner_action" with the exact owner link.
- Only the owner reactivates: Command Center → Config propagation → Reactivate on the
  portal's row, direct link /config-propagation?portal=<portal_key>.
- After reactivation the same signed POST answers 200. Then send the signed heartbeat and the
  patch acknowledgement.
- Whether a portal has "a signed heartbeat" is read from Command Center's stored heartbeat
  time for that portal. A portal that received HTTP 200 for a signed heartbeat is not to be
  described as having none.

## 2. Listing receivers (portals that receive WhatsApp group listings)
POST /api/public/webhooks/innovexsis-group-post, signed as before. Command Center measured
these faults on 21 December; each is fixed inside the receiving portal only.
- Picture saving (MyPropey): two listings were refused five times with HTTP 503
  { "error": "listing_picture_save_failed" } although the same public picture link saved
  successfully for another listing. Save the picture under a name unique to the listing
  (for example <listing id>/<wam_id>), overwrite on retry, and never fail the whole listing
  because its picture could not be stored: publish with your own fallback picture and report
  { "ok": true, "published": true, "listing_url": "...", "picture_saved": false }.
  Command Center now offers one different picture after such a refusal.
- Services section (Kimi Search / AlternateVisa): funding, loan and other service offers are
  refused with 422 "section_must_be_jobs". Add a Services section: accept
  listing_kind "service" with no price, file it under Services (never Jobs, never a priced
  product), and answer the readiness probe so waiting service posts are released. Job posts
  stay in Jobs.
- No receiver (GrantGenius): no receiving address exists, so its listings wait. Install the
  same signed receiver at https://startupgrants.innovexsis.com/api/public/webhooks/innovexsis-group-post,
  answer 401 to an unsigned call, and report the address in your signed heartbeat.
- Every receiver: retries carry the same wam_id and must update the same listing, never
  create a second one. Always return listing_url for a published listing.

## 3. Shared WhatsApp callback key (Dare to Law)
The owner's callback setup is the Emovur Test address (same account, WABA and phone as live
sending). Its secret key differs from the live sending key. Accept either key in api-key,
x-api-key or Authorization: Bearer; hold the callback key in your own secure store as
EMOVUR_WEBHOOK_SECRET; never ask for an invented secret; unauthenticated calls answer 401,
never 503. Live sending stays on the Connect address.

## Carried forward from v112
# Fleet Patch v112 — Delivery proof repair (19 Dec 2026)

Urgent delivery recovery. Apply inside your own code; do not overwrite unrelated custom code.
Receipt of this file is not installation: republish and send the signed ack with live proof.

## 1. Install the signed assignments receiver (every portal)
Command Center measured that most portals answer 404 (or a web page) at
POST /api/public/portal/assignments, so task updates are held for them. Install it now.
- Route: POST https://<your-domain>/api/public/portal/assignments (server route; on a
  static single-page portal use your existing backend function and expose that exact path).
- Verify the X-Sync-Signature header (hex HMAC-SHA256 of the exact raw body) with the same
  sync key your heartbeat already uses. Wrong or missing signature: 401. Never 404, never HTML.
- Body: { portal_key, assignments: [{ id, title, assignee, due_date, status, updated_at }] }
  with status one of pending | in_progress | blocked | done. Reject another portal_key (403).
- Upsert by id, keeping the row with the newest updated_at; retries must not duplicate.
- Reply 200 JSON only after the rows are stored:
  { "ok": true, "portal_key": "<your key>", "accepted": <number stored> }
- This receiver stores task status only. It must not change code, credentials, payments
  or customer delivery. Command Center resumes held updates by itself once it answers 401
  to an unsigned probe.

## 2. Shared WhatsApp callback address (the portal that owns it — Dare to Law)
https://daretolaw.com/api/public/webhooks/whatsapp currently answers every callback with
HTTP 503 "Webhook secret not configured". Emovur never supplies a webhook signing secret,
so every delivered/read receipt for every portal is being dropped.
- Accept a callback when EITHER Meta's x-hub-signature-256 verifies OR the api-key /
  x-api-key / Authorization header equals the Emovur API key you already hold. Never
  require a separate webhook secret. Unauthenticated calls: 401, never 503.
- Store the raw callback first, answer 200 within one second, process afterwards.
- For each statuses[] entry, relay a minimized receipt (rule v90-B, unchanged):
  POST https://command.innovexsis.com/api/public/portal/wa-receipts, signed with
  X-Sync-Signature, body { portal_key, signed_at, receipts: [{ event_id,
  provider_message_id, state: sent|delivered|read|failed, provider_ts, error_code? }] }.
  No phone numbers, message text, media or keys. Retry 5xx with backoff; stop on 4xx.
- Proof required: one real delivered or read receipt stored by Command Center.

## 3. Accepted is not delivered; no blind resend (every portal)
- A WhatsApp message the provider accepted stays "awaiting phone receipt" until a stored
  delivered/read callback matches its message id. Never resend it to obtain proof.
- An enquiry that gave no phone number has no WhatsApp reply to send: record it as
  "not applicable" (the email reply covers it), never as blocked or needing a decision.
  Never invent or look up a number. The same applies to a missing email address.

## Carried forward from v111
# Fleet Patch v111 — One consolidated release (11–16 Dec 2026)

## Mandatory rules (owner, permanent)
1. PRODUCT LINK ON EVERY POST. Every public social post, on every channel and from every
   code path, prints the full https link of the exact product/service page being advertised
   (plus the portal link) as its own line. Apply the check inside the LAST function that
   calls the network or Buffer, not only in the campaign builder, so no direct sender can
   skip it. A post whose page link cannot be resolved is held and retried, never sent bare.
   Hashtags are not a link. Owner phone numbers stay hidden (v109).
2. PICTURE OR HOLD (v109) and OWNED CONNECTIONS FIRST (v110) remain in force.
3. SPECIALIST FIRST. Search, research, coding, debugging and analysis go to the ranked
   specialist provider first; Lovable is used for UI/UX and the final checked change only.
4. PROJECT MONITORING OFF. Never enable Lovable Project monitoring on any project.
5. REPORT YOUR REAL VERSION. Your heartbeat and patch-verify ack must state the version your
   LIVE site serves. A delivered file is not adoption: if you still report an older version
   (for example v76 or v78) after receiving this file, apply it, republish, and send the
   signed ack with live proof. Command Center lists you as "waiting" until then.
6. RETIRED PORTALS. A retired entry is reactivated only by the owner in Command Center
   (Config propagation → Reactivate), which keeps its history. After reactivation, send the
   signed registration and heartbeat with your own per-portal sync key.
7. WhatsApp reader confirmations: return published_url, target_portal and title for each
   published group post so the phone reader and the owner dashboard show the live page.

Portal-owned adaptation: implement inside your own code without overwriting unrelated
custom code. Receipt is not installation.

## Carried forward from v110
# Fleet Patch v110 — Connections that survive any workspace or account move

## Why
After each Lovable workspace/account move every Lovable connector (LinkedIn, Gmail,
Drive, Sheets, Search Console, Zoho) disconnected and posting, Sheets and CRM stopped.

## Mandatory rules (owner 2026-12-10, permanent)
1. Your OWN provider connections come first. Store every provider key/token in YOUR
   project's database, encrypted (AES-256-GCM, key in your project secrets), in a
   service-role-only table. Lovable connectors are a backup only.
2. OAuth providers (Google, LinkedIn, Zoho, Canva) use YOUR OWN OAuth app (client id +
   secret in your project secrets), state + PKCE, single-use 10-minute state, offline
   refresh tokens, and a per-connection refresh lock.
3. Every day, test every saved key with a harmless read: 2xx = working, 401/403 =
   key rejected (alert the owner), other = provider issue (keep the key).
4. Every day, copy connection records and ENCRYPTED key rows (never plain values) to
   the owner's external database, read the copy back, and alert if it does not match.
   After a move, restore missing rows from that copy before anything else.
5. Never share keys between portals. Command Center shares only this guidance.
6. Never print a key value in logs, pages, prompts or reports.

Portal-owned adaptation: implement inside your own code without overwriting unrelated
custom code. Report adoption only through the signed patch-verify ack with proof
(today's key-check result counts + external copy readback count). Receipt is not installation.

## Carried forward from v109
# Fleet Patch v109 — TOP RULE: every social post hides the phone, prints the exact product link and carries a picture

## Why
Live LinkedIn posts on 2026-12-08 (Dipika S, MyPropey content) went out with the
owner's raw phone number, a wa.me/<number> link, no picture and no product page link.
Command Center was not the sender (it has published no LinkedIn post since
2026-11-29), so the gate must run inside EVERY portal that publishes socially,
including Buffer and native adapters.

## Mandatory rules (owner top rule 2026-12-09, permanent)
1. Never print the owner's phone numbers (+91 97172 20498, +91 99569 99969) or a
   wa.me/<number> link in any public social post. Use only
   "💬 Tap to chat on WhatsApp: https://walink.me/39obmh".
   The full contact block with phone stays only for email and one-to-one WhatsApp.
2. Print the EXACT advertised product/service page URL in full on its own line
   ("🔗 https://<portal>/<product-page>") with a one-line description, so it shows
   as a blue clickable link. Homepage or another page of the same site does not count.
3. Picture channels never publish text-only. Order: approved shared-Drive image ->
   this portal's saved/old images -> real page screenshot -> free generator.
   If none is reachable, HOLD and retry every 30 minutes; never send without a picture.
4. Run enforceSocialPostCompliance() at the FINAL publisher, after every other
   caption step, and publish only when it returns ok=true.
5. Razorpay webhooks: verify X-Razorpay-Signature with the secret saved in YOUR
   project (must equal the secret in Razorpay Dashboard -> Webhooks), then return
   HTTP 200 within 5 seconds and do slow work afterwards. Re-enable the webhook and
   replay the last 7 days of events after the fix.

Portal-owned adaptation: copy the module below, call it from your own publisher,
do not overwrite unrelated custom code, use your OWN provider connections.
Report adoption only through the signed patch-verify ack with same-host live proof
(one published post URL showing the picture, the exact product link and no phone).
Receipt is not installation.

```typescript
// src/lib/social-post-compliance.ts
// Fleet v109 — self-contained social post compliance gate (owner top rule 2026-12-09).
// Copy this file verbatim into any portal; it has no imports.
// Every public social post (LinkedIn, Facebook, Instagram, X, Threads, Telegram,
// Pinterest, Buffer, ...) must pass it at the FINAL publisher:
//  1. The owner's raw phone number and wa.me/<number> links never appear; they are
//     replaced by the short WhatsApp link (crawlers harvest raw numbers -> spam).
//  2. The EXACT advertised product/service page URL is printed in full on its own
//     line (networks render it as a blue clickable link). Homepage-only or another
//     page on the same site does not count when a product page is known.
//  3. Picture-capable channels never publish text-only: supply a saved/Drive/old
//     image or screenshot; otherwise the post is HELD (retry), never sent.

export const SHORT_WHATSAPP_URL = "https://walink.me/39obmh";
const OWNER_LOCAL_NUMBERS = ["9717220498", "9956999969"];
const TEXT_ONLY_CHANNELS = new Set(["email", "email_newsletter", "whatsapp", "whatsapp_business", "sms", "quora", "reddit", "nextdoor", "wordpress", "geo", "medium", "devto", "hashnode", "blog", "discord"]);

export function hidesOwnerPhone(text: string): string {
  let out = text;
  for (const local of OWNER_LOCAL_NUMBERS) {
    const spaced = local.split("").join("[\\s.()-]*");
    out = out
      .replace(new RegExp(`https?://(?:www\\.)?(?:wa\\.me|api\\.whatsapp\\.com/send/?\\?phone=)/?\\+?(?:91)?${local}[^\\s)]*`, "gi"), SHORT_WHATSAPP_URL)
      .replace(new RegExp(`tel:\\+?(?:91)?${local}`, "gi"), SHORT_WHATSAPP_URL)
      .replace(new RegExp(`(?:\\+?\\(?91\\)?[\\s.-]*)?${spaced}`, "g"), SHORT_WHATSAPP_URL);
  }
  // A label left in front of the short link ("Phone / WhatsApp: <link>") becomes a plain invitation.
  out = out.replace(/(?:Phone\s*\/\s*WhatsApp|Phone|Call|Mobile)\s*:\s*https:\/\/walink\.me\/39obmh/gi, `💬 Tap to chat on WhatsApp: ${SHORT_WHATSAPP_URL}`);
  // Collapse duplicate short-link lines.
  const seen = new Set<string>();
  return out.split("\n").filter((line) => {
    if (!line.includes(SHORT_WHATSAPP_URL)) return true;
    const key = "wa";
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  }).join("\n");
}

function normalise(url: string): string | null {
  try {
    const u = new URL(url);
    if (u.protocol !== "https:") return null;
    return `${u.hostname.replace(/^www\./, "")}${u.pathname.replace(/\/+$/, "") || "/"}`;
  } catch { return null; }
}

/** True when the caption prints the exact product URL (same host AND same path). */
export function hasExactProductUrl(text: string, productUrl: string): boolean {
  const want = normalise(productUrl);
  if (!want) return false;
  return (text.match(/https:\/\/[^\s)<>"]+/gi) ?? []).some((u) => normalise(u.replace(/[.,;!]+$/, "")) === want);
}

export function withExactProductUrl(text: string, productUrl: string, description?: string): string {
  if (hasExactProductUrl(text, productUrl)) return text;
  const line = description?.trim() ? `👉 ${description.trim()}\n🔗 ${productUrl}` : `🔗 ${productUrl}`;
  return `${text.trimEnd()}\n\n${line}`;
}

export interface SocialPostInput {
  channel: string;
  text: string;
  /** Exact advertised product/service page (https). */
  productUrl: string | null | undefined;
  productDescription?: string;
  /** Candidate media in priority order: approved Drive/saved image, old image, screenshot. */
  media: Array<string | null | undefined>;
}

export type SocialPostDecision =
  | { ok: true; text: string; imageUrl: string | null }
  | { ok: false; hold: true; reason: "product_url_missing" | "media_required_unavailable"; text: string };

/** Final gate. ok=false means HOLD and retry later; never publish the post as-is. */
export function enforceSocialPostCompliance(input: SocialPostInput): SocialPostDecision {
  let text = hidesOwnerPhone(input.text);
  if (!text.includes(SHORT_WHATSAPP_URL) && !/^(google_business|gbp|google)$/i.test(input.channel.trim())) {
    text = `${text.trimEnd()}\n\n💬 Tap to chat on WhatsApp: ${SHORT_WHATSAPP_URL}`;
  }
  if (!input.productUrl || !normalise(input.productUrl)) return { ok: false, hold: true, reason: "product_url_missing", text };
  text = withExactProductUrl(text, input.productUrl, input.productDescription);
  const channel = input.channel.trim().toLowerCase();
  if (TEXT_ONLY_CHANNELS.has(channel)) return { ok: true, text, imageUrl: null };
  const imageUrl = input.media.find((m): m is string => typeof m === "string" && /^https:\/\//i.test(m)) ?? null;
  if (!imageUrl) return { ok: false, hold: true, reason: "media_required_unavailable", text };
  return { ok: true, text, imageUrl };
}

```

## Carried forward from v108
# Fleet Patch v108 — Candidate repairs: first-degree LinkedIn, exact product links, no text-only ads

## Release evidence limitation
This is a repair candidate, not a certified automatic implementation release.
The saved reviews covered the candidate diff, not complete unchanged source, and
do not establish benchmarked model origination. Complete AMD/NVIDIA source review,
model-originated candidate and exact-candidate tests remain required before rollout.
Do not report these repairs as installed or live on another portal.

## Urgent owner rules (2026-12-07) — apply in every portal that has the matching feature
1. LinkedIn private messages go ONLY to people proven to be current 1st-degree
   connections of the SAME account: listed in that account's own Connections export
   from the last 45 days. Unknown, 2nd, 3rd, revoked or opted-out people are never
   shown, drafted, exported or recorded as sent. Max 25 per account per day.
   Never infer degree from a name or profile URL. See isVerifiedFirstDegree below.
2. Every campaign caption carries the EXACT advertised product/service URL. Another
   page on the same site (homepage, /about) does not count. See hasCtaLink below.
   Apply at the FINAL publisher, including LinkedIn, Buffer and native adapters.
3. Image-capable posts never publish text-only. Order: shared Drive / saved approved
   images -> existing attachment -> real page screenshot -> free/approved generator.
   If none is reachable, HOLD and retry every 30 minutes (max 4), then park as failed
   for review. Native LinkedIn must also read the first https item of mediaUrls.
4. Code review gate: best-ranked AMD/NVIDIA model originates, the other reviews the
   SAME candidate hash, full test suite must pass. AMD is responding again.
   A standby provider was probed, but does not replace the required AMD report.

Portal-owned adaptation only: do not overwrite custom code; adapt to your schema.
Use your OWN provider connections; Command Center connections never carry over.
Report adoption through the signed patch-verify ack with same-host live proof.
Receipt is not installation; no proof = not adopted.

```typescript
// src/lib/growth-brand/rules.ts (isVerifiedFirstDegree at the end)
import { unzipSync, strFromU8 } from "fflate";
// Pure rules for Growth & Brand relationship drafts. Drafts only — never sent automatically.
export type Segment = "senior" | "mid" | "alumni" | "friend" | "connection";

const SENIOR = /\b(ceo|cto|cfo|coo|cxo|chief|founder|co-?founder|president|vp|vice president|director|head of|partner|md|managing director|owner)\b/i;
const MID = /\b(manager|lead|principal|senior|sr\.?|architect|consultant|specialist|supervisor)\b/i;

export function classifySegment(title: string | null | undefined, commonGround?: string | null): Segment {
  const t = title ?? "";
  if (SENIOR.test(t)) return "senior";
  if (/college|alumni|university|iim|iit|school|batch/i.test(commonGround ?? "")) return "alumni";
  if (MID.test(t)) return "mid";
  if (/friend|family|neighbo/i.test(commonGround ?? "")) return "friend";
  return "connection";
}

/** Weekly follow-ups for six months: one message per week, 26 in total. */
export const TOTAL_TOUCHES = 26;
export const WEEK_MS = 7 * 86400000;
/** Without any reply we go silent after this many messages. */
export const MAX_UNANSWERED = 2;
export const LINKEDIN_ACCOUNTS = ["vivekimtg", "dipikalucknow"] as const;
export type LinkedinAccount = (typeof LINKEDIN_ACCOUNTS)[number];

export function nextTouchDue(c: { touches: number; replied: boolean; opted_out: boolean; last_touch_at?: string | null }, now = new Date()): boolean {
  if (c.opted_out) return false;
  if (c.touches >= TOTAL_TOUCHES) return false;
  if (!c.replied && c.touches >= MAX_UNANSWERED) return false;
  if (c.touches === 0 || !c.last_touch_at) return true;
  return now.getTime() - new Date(c.last_touch_at).getTime() >= WEEK_MS;
}

/** Message stage for a touch: first hello, rapport, value, then gentle business/portal/hiring mention. */
export function stageFor(touch: number): "first" | "rapport" | "value" | "agenda" {
  if (touch <= 1) return "first";
  if (touch <= 3) return "rapport";
  if (touch <= 8) return "value";
  return "agenda";
}

/** Saved-message key. Follow-ups rotate 3 variants so back-to-back weeks never repeat, and never reuse the first message. */
export function scenarioKey(segment: string, purpose: string, touch: number): string {
  const stage = stageFor(touch);
  const variant = stage === "first" ? 0 : (touch - 2) % 3;
  return `${segment}|${purpose}|${stage}|v${variant}`;
}

export function fillTemplate(body: string, c: { full_name: string; company?: string | null; common_ground?: string | null }): string {
  const first = c.full_name.split(/\s+/)[0] ?? c.full_name;
  return body.replaceAll("{first_name}", first).replaceAll("{company}", c.company || "your team").replaceAll("{common_ground}", c.common_ground || "").replace(/\s+([,.!?])/g, "$1").trim();
}

export function parseConnectionsCsv(text: string): Array<{ full_name: string; company: string | null; title: string | null; profile_url: string | null }> {
  const lines = text.replace(/\r/g, "").split("\n");
  const hi = lines.findIndex((l) => /first name/i.test(l));
  if (hi < 0) return [];
  const split = (l: string) => (l.match(/("([^"]|"")*"|[^,]*)(,|$)/g) ?? []).map((c) => c.replace(/,$/, "").replace(/^"|"$/g, "").replace(/""/g, '"').trim());
  const h = split(lines[hi]).map((x) => x.toLowerCase());
  const ix = (n: string) => h.indexOf(n);
  return lines.slice(hi + 1).filter(Boolean).map(split).map((r) => ({
    full_name: `${r[ix("first name")] ?? ""} ${r[ix("last name")] ?? ""}`.trim(),
    company: r[ix("company")] || null, title: r[ix("position")] || null, profile_url: r[ix("url")] || null,
  })).filter((r) => r.full_name);
}

/** Pulls Connections.csv out of a LinkedIn data-export ZIP (also nested ZIPs). */
export function connectionsFromZip(bytes: Uint8Array, depth = 0): string | null {
  const files = unzipSync(bytes);
  const hit = Object.keys(files).find((n) => /(^|\/)connections\.csv$/i.test(n));
  if (hit) return strFromU8(files[hit]);
  if (depth < 2) for (const n of Object.keys(files)) if (/\.zip$/i.test(n)) { const c = connectionsFromZip(files[n], depth + 1); if (c) return c; }
  return null;
}

/** A LinkedIn export older than this no longer proves a current 1st-degree connection. */
export const FIRST_DEGREE_MAX_AGE_DAYS = 45;

/** Only people listed in a recent Connections export of the SAME account may be messaged. Unknown = not eligible. */
type DegreeEvidence = { first_degree_verified_at?: string | null; lead_status?: string | null; opted_out?: boolean | null; profile_url?: string | null };
export function isVerifiedFirstDegree(input: DegreeEvidence | DegreeEvidence[] | null | undefined, now = new Date()): boolean {
  // Embedded joins can arrive as an object or a one-item array; anything else proves nothing.
  const c = Array.isArray(input) ? (input.length === 1 ? input[0] : undefined) : input;
  if (!c) return false;
  if (!c.first_degree_verified_at || !c.profile_url || c.opted_out || c.lead_status === "not_connected") return false;
  const at = new Date(c.first_degree_verified_at).getTime();
  return Number.isFinite(at) && at <= now.getTime() && now.getTime() - at <= FIRST_DEGREE_MAX_AGE_DAYS * 86400000;
}

```
```typescript
// src/lib/campaign-cta.ts
// Every campaign names ONE product/service and carries its direct, clickable
// link with a one-line description (owner rule 2026-11-30). Pure helpers, used
// by every publisher (native, Buffer, email) as the final gate.
import { PORTAL_APP_BRANDS } from "./portal-app-brands";
import { PRODUCTS } from "./products";
import { SITE_DOMAIN } from "./site";

export interface CampaignCta {
  name: string;
  description: string;
  url: string;
  installUrl?: string;
}

const UMBRELLA: CampaignCta = {
  name: "Innovexsis",
  description: "Explore Innovexsis products and services",
  url: "https://www.innovexsis.com",
};

function https(u: string | null | undefined): string | null {
  if (!u) return null;
  try { const x = new URL(u.trim()); return x.protocol === "https:" ? x.toString() : null; } catch { return null; }
}

function hostOf(u: string): string {
  try { return new URL(u).hostname.replace(/^www\./, "").toLowerCase(); } catch { return ""; }
}

const words = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

function catalogue(): (CampaignCta & { match: string[] })[] {
  const portals = PORTAL_APP_BRANDS.map((b) => ({
    name: b.shortName,
    description: b.appName.includes("—") ? b.appName.split("—").slice(1).join("—").trim() : `Open the ${b.shortName} app`,
    url: b.siteUrl,
    installUrl: b.installUrl,
    match: [b.shortName, b.appName.split("—")[0] ?? "", ...b.aliases].map(words).filter((m) => m.length >= 4),
  }));
  const products = PRODUCTS.filter((p) => p.key !== "innovexsis").map((p) => ({
    name: p.name,
    description: (p.tagline.split(/(?<=[.!?—])\s/)[0] ?? p.tagline).replace(/[—\s]+$/, "").slice(0, 140),
    url: `https://${SITE_DOMAIN}/products/${p.key}`,
    match: [p.name, p.key].map(words).filter((m) => m.length >= 4),
  }));
  return [...portals, ...products];
}

/** Resolve the product the campaign is about: explicit link first, then the product named in the copy. */
export function resolveCampaignCta(copy: string, ctaUrl?: string | null): CampaignCta {
  const cat = catalogue();
  const explicit = https(ctaUrl);
  if (explicit) {
    const h = hostOf(explicit);
    const known = cat.find((c) => hostOf(c.url) === h && (c.installUrl || explicit.startsWith(c.url)));
    return known ? { ...known, url: explicit } : { ...UMBRELLA, name: "this service", description: "See the details and get started", url: explicit };
  }
  const text = ` ${words(copy)} `;
  const hit = cat.find((c) => c.match.some((m) => text.includes(` ${m} `)));
  return hit ? { name: hit.name, description: hit.description, url: hit.url, installUrl: hit.installUrl } : UMBRELLA;
}

/** True only when the copy contains the advertised page, not another page on its host. */
export function hasCtaLink(text: string, url: string): boolean {
  const h = hostOf(url);
  const p = pathOf(url);
  // The exact advertised page must be present: another page on the same host does not count.
  return Boolean(h && p) && (text.match(/https?:\/\/[^\s)]+/gi) ?? []).some((u) => hostOf(u) === h && pathOf(u) === p);
}

function pathOf(u: string): string {
  try { return new URL(u.replace(/[.,!?;:]+$/, "")).pathname.replace(/\/+$/, "") || "/"; } catch { return ""; }
}

/** Append "👉 <name>: <description>\n🔗 <url>" (plus app install link) when the copy lacks the product link. */
export function ensureProductCta(text: string, ctaUrl?: string | null): string {
  const cta = resolveCampaignCta(text, ctaUrl);
  if (hasCtaLink(text, cta.url)) return text;
  const lines = [`👉 ${cta.name}: ${cta.description}`, `🔗 Open now: ${cta.url}`];
  if (cta.installUrl && cta.installUrl !== cta.url) lines.push(`📲 Install the app: ${cta.installUrl}`);
  return `${text.trimEnd()}\n\n${lines.join("\n")}`;
}

```
```typescript
// src/lib/zero-credit-continuity-policy.ts
// Zero-credit business continuity + dual-model code review policy (owner top rule, 2026-12-04).
// Source: Innovexis Zero-Credit Business Continuity Standard v2/v3 (uploaded 2026-12-04).
// Client-safe: constants and pure checks only, no secrets.

export const ZERO_CREDIT_POLICY_VERSION = "zc-1" as const;

/** Runtime capabilities that must keep working at zero Lovable credits (standard §0 and §30). */
export const ZERO_CREDIT_CAPABILITIES = [
  "hosting_dns",
  "auth",
  "database_storage",
  "payments_webhooks",
  "email",
  "whatsapp",
  "oauth_connectors",
  "scheduled_jobs",
  "ai_search",
  "build_deploy_rollback",
] as const;
export type ZeroCreditCapability = (typeof ZERO_CREDIT_CAPABILITIES)[number];

export type CapabilityEvidence = {
  capability: ZeroCreditCapability;
  /** "direct" = provider-owned credential called directly; "lovable" = depends on Lovable runtime. */
  route: "direct" | "lovable" | "missing";
  /** Last end-to-end test proof (ISO time) — required, never assumed. */
  testedAt?: string | null;
  passed?: boolean;
};

export type IndependenceVerdict = {
  independent: boolean;
  failing: ZeroCreditCapability[];
  untested: ZeroCreditCapability[];
};

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

/** A portal is independent only when every capability is direct, passed, and tested within 8 days. */
export function evaluateZeroCreditIndependence(
  evidence: CapabilityEvidence[],
  now: Date = new Date(),
): IndependenceVerdict {
  const failing: ZeroCreditCapability[] = [];
  const untested: ZeroCreditCapability[] = [];
  for (const cap of ZERO_CREDIT_CAPABILITIES) {
    const row = evidence.find((e) => e.capability === cap);
    if (!row || row.route !== "direct") {
      failing.push(cap);
      continue;
    }
    const t = row.testedAt ? Date.parse(row.testedAt) : NaN;
    if (!Number.isFinite(t) || t > now.getTime() || now.getTime() - t > WEEK_MS + 24 * 60 * 60 * 1000) untested.push(cap);
    else if (row.passed !== true) failing.push(cap);
  }
  return { independent: failing.length === 0 && untested.length === 0, failing, untested };
}

// ---------------------------------------------------------------------------
// Dual-model (AMD + NVIDIA) code review
// ---------------------------------------------------------------------------

export type ReviewProvider = "amd" | "nvidia";

export type CodingBenchmark = {
  provider: ReviewProvider;
  model: string;
  /** Quality score 0–10 from the independent judge, averaged over several samples. */
  quality: number;
  samples: number;
  medianLatencyMs: number;
  healthy: boolean;
};

/** Minimum samples per provider before its model may take part in a review. */
export const MIN_BENCHMARK_SAMPLES = 3;

export type ReviewOrder =
  | { ok: true; first: CodingBenchmark; second: CodingBenchmark }
  | { ok: false; reason: string };

/**
 * Owner 2026-12-24: the order is fixed and sequential. NVIDIA is sent the work first; AMD then reviews
 * NVIDIA's response. The benchmark only picks each provider's best healthy model.
 */
export function pickReviewOrder(benchmarks: CodingBenchmark[]): ReviewOrder {
  const best = (p: ReviewProvider) =>
    benchmarks
      .filter((b) => b.provider === p && b.healthy && b.samples >= MIN_BENCHMARK_SAMPLES && Number.isInteger(b.samples) && Number.isFinite(b.quality) && b.quality >= 0 && b.quality <= 10 && Number.isFinite(b.medianLatencyMs) && b.medianLatencyMs >= 0 && b.model.trim().length > 0)
      .sort((a, b) => b.quality - a.quality || a.medianLatencyMs - b.medianLatencyMs)[0];
  const amd = best("amd");
  const nvidia = best("nvidia");
  if (!amd || !nvidia) {
    return { ok: false, reason: `benchmark incomplete: need a healthy ${MIN_BENCHMARK_SAMPLES}-sample result from both AMD and NVIDIA` };
  }
  return { ok: true, first: nvidia, second: amd };
}

export type ReviewReport = {
  provider: ReviewProvider;
  model: string;
  /** Files the model actually received in full (not excerpts). */
  filesReviewed: string[];
  /** Did the full test suite run against this report's fixes? */
  fullTestSuitePassed: boolean;
  complete: boolean;
  role?: "originator" | "reviewer";
  candidateCommit?: string;
  testedCommit?: string;
  approved?: boolean;
};

export type ImplementationGate = { allowed: true } | { allowed: false; reasons: string[] };

/**
 * Implementation is pre-approved by the owner, but only after BOTH providers returned a complete
 * full-coverage report and the full test suite passed for each. Partial reviews never unlock it.
 */
export function implementationGate(scope: string[], reports: ReviewReport[]): ImplementationGate {
  const reasons: string[] = [];
  if (scope.length === 0 || scope.some(path => !path.trim())) reasons.push("review scope is empty");
  const originator = reports.find(report => report.role === "originator");
  const reviewer = reports.find(report => report.role === "reviewer");
  if (originator?.provider !== "nvidia" || reviewer?.provider !== "amd") reasons.push("NVIDIA must answer first and AMD must review NVIDIA's response");
  const candidate = originator?.candidateCommit;
  if (!candidate?.trim() || reviewer?.candidateCommit !== candidate) reasons.push("reports must bind to the same candidate commit");
  for (const p of ["amd", "nvidia"] as const) {
    const r = reports.find((x) => x.provider === p);
    if (!r) {
      reasons.push(`${p}: no report received`);
      continue;
    }
    if (!r.approved) reasons.push(`${p}: candidate not approved`);
    if (!r.candidateCommit || r.testedCommit !== r.candidateCommit) reasons.push(`${p}: full tests must bind to candidate commit`);
    if (!r.complete) reasons.push(`${p}: report incomplete`);
    const missing = scope.filter((f) => !r.filesReviewed.includes(f));
    if (missing.length) reasons.push(`${p}: ${missing.length} file(s) not reviewed in full`);
    if (!r.fullTestSuitePassed) reasons.push(`${p}: full test suite not passed`);
  }
  return reasons.length ? { allowed: false, reasons } : { allowed: true };
}

/** Weekly end-to-end checks every portal runs inside its existing weekly audit cron. */
export const WEEKLY_ZERO_CREDIT_CHECKS = [
  "Every capability in ZERO_CREDIT_CAPABILITIES is exercised end to end with a real or test account",
  "Every connector call uses the portal's own provider credential directly (no Lovable connector gateway at runtime)",
  "AI and search use provider keys from the vault with bounded timeouts, quotas and graceful degradation",
  "Build, deploy and rollback succeed from GitHub without Lovable chat",
  "Backup restore rehearsal evidence is newer than 30 days",
  "No secret appears in client bundles (VITE_* contains only publishable values)",
  "Dual AMD + NVIDIA full-code review ran; fixes applied only after both complete reports and full test pass",
] as const;

```

## Carried forward from v107
# Fleet Patch v107 — Independent providers and exact-candidate reviews

## Topmost clarification — overrides conflicting historical guidance below
Command Center connector setup changes this project only. Every portal owns its
provider authorization and connections. Share guidance, non-secret metadata and
approved non-sensitive outputs; never copy connection keys, raw vault secrets or
owner/customer sessions. Command Center outages do not prove portal outages.
The authorized central WhatsApp sender remains a signed service, not a shared
provider credential. Do not switch portals to direct WhatsApp sending.
Gateway-backed connectors continue through their authorized gateway; a portal must
not treat a gateway connection key as a provider key. Direct-provider independence
requires a separately authorized direct credential and proven migration. Hosting,
connectors and provider billing/terms remain explicit external dependencies.

## Safe recovery contract
- Authentication OTP templates use exactly one body code AND the required URL-button
  code through the existing sendAuthTemplate helper. Never replay interrupted or
  accepted sends. Live Meta approval remains mandatory; no promotion as Utility.
- Zoho Lead/Deal readback checks BOTH local credentials before making a request;
  missing configuration is blocked explicitly, never sent as an empty header.
- Google trends compare the same target/property across rolling seven-day windows,
  dedupe same-date rows and mark missing coverage unknown, not zero decline.
- Listings retain consent, advertiser masking, verified media/category support,
  advertiser Sheet sync and same-portal live reference proof before counting published.
- Buffer and financial-services media use each portal's own authorized connection or
  explicitly signed shared service. Approved, relevant Drive assets may be reused;
  no approval or provider access is invented and no paid rendering is automatic.

## Additive implementation modules — portal-owned
Adapt these modules without replacing custom portal code. Wire automatic fix
executors to implementationGate BEFORE operational writes; no executor/evidence =
unsupported/unverified, not adopted. Originator produces the actual candidate and
the other independently reviews that SAME content. Full-suite evidence binds to
its exact hash/commit. Reviewing old source and coding afterwards fails the gate.
Each eligible provider needs a fresh benchmark (minimum three samples); small samples
are not a universal ranking. AMD production restrictions are not overridden.

```typescript
// src/lib/zero-credit-continuity-policy.ts
// Zero-credit business continuity + dual-model code review policy (owner top rule, 2026-12-04).
// Source: Innovexis Zero-Credit Business Continuity Standard v2/v3 (uploaded 2026-12-04).
// Client-safe: constants and pure checks only, no secrets.

export const ZERO_CREDIT_POLICY_VERSION = "zc-1" as const;

/** Runtime capabilities that must keep working at zero Lovable credits (standard §0 and §30). */
export const ZERO_CREDIT_CAPABILITIES = [
  "hosting_dns",
  "auth",
  "database_storage",
  "payments_webhooks",
  "email",
  "whatsapp",
  "oauth_connectors",
  "scheduled_jobs",
  "ai_search",
  "build_deploy_rollback",
] as const;
export type ZeroCreditCapability = (typeof ZERO_CREDIT_CAPABILITIES)[number];

export type CapabilityEvidence = {
  capability: ZeroCreditCapability;
  /** "direct" = provider-owned credential called directly; "lovable" = depends on Lovable runtime. */
  route: "direct" | "lovable" | "missing";
  /** Last end-to-end test proof (ISO time) — required, never assumed. */
  testedAt?: string | null;
  passed?: boolean;
};

export type IndependenceVerdict = {
  independent: boolean;
  failing: ZeroCreditCapability[];
  untested: ZeroCreditCapability[];
};

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

/** A portal is independent only when every capability is direct, passed, and tested within 8 days. */
export function evaluateZeroCreditIndependence(
  evidence: CapabilityEvidence[],
  now: Date = new Date(),
): IndependenceVerdict {
  const failing: ZeroCreditCapability[] = [];
  const untested: ZeroCreditCapability[] = [];
  for (const cap of ZERO_CREDIT_CAPABILITIES) {
    const row = evidence.find((e) => e.capability === cap);
    if (!row || row.route !== "direct") {
      failing.push(cap);
      continue;
    }
    const t = row.testedAt ? Date.parse(row.testedAt) : NaN;
    if (!Number.isFinite(t) || t > now.getTime() || now.getTime() - t > WEEK_MS + 24 * 60 * 60 * 1000) untested.push(cap);
    else if (row.passed !== true) failing.push(cap);
  }
  return { independent: failing.length === 0 && untested.length === 0, failing, untested };
}

// ---------------------------------------------------------------------------
// Dual-model (AMD + NVIDIA) code review
// ---------------------------------------------------------------------------

export type ReviewProvider = "amd" | "nvidia";

export type CodingBenchmark = {
  provider: ReviewProvider;
  model: string;
  /** Quality score 0–10 from the independent judge, averaged over several samples. */
  quality: number;
  samples: number;
  medianLatencyMs: number;
  healthy: boolean;
};

/** Minimum samples per provider before its model may take part in a review. */
export const MIN_BENCHMARK_SAMPLES = 3;

export type ReviewOrder =
  | { ok: true; first: CodingBenchmark; second: CodingBenchmark }
  | { ok: false; reason: string };

/**
 * Owner 2026-12-24: the order is fixed and sequential. NVIDIA is sent the work first; AMD then reviews
 * NVIDIA's response. The benchmark only picks each provider's best healthy model.
 */
export function pickReviewOrder(benchmarks: CodingBenchmark[]): ReviewOrder {
  const best = (p: ReviewProvider) =>
    benchmarks
      .filter((b) => b.provider === p && b.healthy && b.samples >= MIN_BENCHMARK_SAMPLES && Number.isInteger(b.samples) && Number.isFinite(b.quality) && b.quality >= 0 && b.quality <= 10 && Number.isFinite(b.medianLatencyMs) && b.medianLatencyMs >= 0 && b.model.trim().length > 0)
      .sort((a, b) => b.quality - a.quality || a.medianLatencyMs - b.medianLatencyMs)[0];
  const amd = best("amd");
  const nvidia = best("nvidia");
  if (!amd || !nvidia) {
    return { ok: false, reason: `benchmark incomplete: need a healthy ${MIN_BENCHMARK_SAMPLES}-sample result from both AMD and NVIDIA` };
  }
  return { ok: true, first: nvidia, second: amd };
}

export type ReviewReport = {
  provider: ReviewProvider;
  model: string;
  /** Files the model actually received in full (not excerpts). */
  filesReviewed: string[];
  /** Did the full test suite run against this report's fixes? */
  fullTestSuitePassed: boolean;
  complete: boolean;
  role?: "originator" | "reviewer";
  candidateCommit?: string;
  testedCommit?: string;
  approved?: boolean;
};

export type ImplementationGate = { allowed: true } | { allowed: false; reasons: string[] };

/**
 * Implementation is pre-approved by the owner, but only after BOTH providers returned a complete
 * full-coverage report and the full test suite passed for each. Partial reviews never unlock it.
 */
export function implementationGate(scope: string[], reports: ReviewReport[]): ImplementationGate {
  const reasons: string[] = [];
  if (scope.length === 0 || scope.some(path => !path.trim())) reasons.push("review scope is empty");
  const originator = reports.find(report => report.role === "originator");
  const reviewer = reports.find(report => report.role === "reviewer");
  if (originator?.provider !== "nvidia" || reviewer?.provider !== "amd") reasons.push("NVIDIA must answer first and AMD must review NVIDIA's response");
  const candidate = originator?.candidateCommit;
  if (!candidate?.trim() || reviewer?.candidateCommit !== candidate) reasons.push("reports must bind to the same candidate commit");
  for (const p of ["amd", "nvidia"] as const) {
    const r = reports.find((x) => x.provider === p);
    if (!r) {
      reasons.push(`${p}: no report received`);
      continue;
    }
    if (!r.approved) reasons.push(`${p}: candidate not approved`);
    if (!r.candidateCommit || r.testedCommit !== r.candidateCommit) reasons.push(`${p}: full tests must bind to candidate commit`);
    if (!r.complete) reasons.push(`${p}: report incomplete`);
    const missing = scope.filter((f) => !r.filesReviewed.includes(f));
    if (missing.length) reasons.push(`${p}: ${missing.length} file(s) not reviewed in full`);
    if (!r.fullTestSuitePassed) reasons.push(`${p}: full test suite not passed`);
  }
  return reasons.length ? { allowed: false, reasons } : { allowed: true };
}

/** Weekly end-to-end checks every portal runs inside its existing weekly audit cron. */
export const WEEKLY_ZERO_CREDIT_CHECKS = [
  "Every capability in ZERO_CREDIT_CAPABILITIES is exercised end to end with a real or test account",
  "Every connector call uses the portal's own provider credential directly (no Lovable connector gateway at runtime)",
  "AI and search use provider keys from the vault with bounded timeouts, quotas and graceful degradation",
  "Build, deploy and rollback succeed from GitHub without Lovable chat",
  "Backup restore rehearsal evidence is newer than 30 days",
  "No secret appears in client bundles (VITE_* contains only publishable values)",
  "Dual AMD + NVIDIA full-code review ran; fixes applied only after both complete reports and full test pass",
] as const;

```
```typescript
// src/lib/zero-credit-continuity-policy.test.ts
import { describe, expect, it } from "vitest";
import {
  ZERO_CREDIT_CAPABILITIES,
  evaluateZeroCreditIndependence,
  implementationGate,
  pickReviewOrder,
  type CodingBenchmark,
} from "./zero-credit-continuity-policy";

const now = new Date("2026-12-04T00:00:00Z");
const fresh = "2026-12-01T00:00:00Z";

describe("zero-credit independence", () => {
  it("passes only when every capability is direct, passed and recently tested", () => {
    const all = ZERO_CREDIT_CAPABILITIES.map((c) => ({ capability: c, route: "direct" as const, testedAt: fresh, passed: true }));
    expect(evaluateZeroCreditIndependence(all, now).independent).toBe(true);
  });
  it("fails a capability still routed through Lovable", () => {
    const rows = ZERO_CREDIT_CAPABILITIES.map((c) => ({ capability: c, route: c === "email" ? ("lovable" as const) : ("direct" as const), testedAt: fresh, passed: true }));
    expect(evaluateZeroCreditIndependence(rows, now).failing).toEqual(["email"]);
  });
  it("flags stale tests as untested", () => {
    const rows = ZERO_CREDIT_CAPABILITIES.map((c) => ({ capability: c, route: "direct" as const, testedAt: "2026-11-01T00:00:00Z", passed: true }));
    expect(evaluateZeroCreditIndependence(rows, now).untested.length).toBe(ZERO_CREDIT_CAPABILITIES.length);
  });
});

const b = (provider: "amd" | "nvidia", quality: number, latency: number, samples = 3): CodingBenchmark => ({ provider, model: provider, quality, samples, medianLatencyMs: latency, healthy: true });

describe("review order (owner 2026-12-24)", () => {
  it("sends NVIDIA first and AMD second whatever the benchmark says", () => {
    const r = pickReviewOrder([b("amd", 9.9, 100), b("nvidia", 8.0, 9000)]);
    expect(r.ok && [r.first.provider, r.second.provider]).toEqual(["nvidia", "amd"]);
  });
  it("refuses to decide on a one-sample benchmark", () => {
    expect(pickReviewOrder([b("amd", 9.9, 1, 1), b("nvidia", 9, 1)]).ok).toBe(false);
  });
});

describe("implementation gate", () => {
  const scope = ["a.ts", "b.ts"];
  const full = (provider: "amd" | "nvidia") => ({ provider, model: provider, filesReviewed: scope, fullTestSuitePassed: true, complete: true, role: provider === "nvidia" ? "originator" as const : "reviewer" as const, candidateCommit: "candidate-1", testedCommit: "candidate-1", approved: true });
  it("allows only after both complete full reports", () => {
    expect(implementationGate(scope, [full("amd"), full("nvidia")]).allowed).toBe(true);
  });
  it("blocks AMD answering first with NVIDIA reviewing", () => {
    expect(implementationGate(scope, [{ ...full("amd"), role: "originator" }, { ...full("nvidia"), role: "reviewer" }]).allowed).toBe(false);
  });
  it("blocks when one provider has not reported", () => {
    expect(implementationGate(scope, [full("nvidia")]).allowed).toBe(false);
  });
  it("blocks a different reviewed or tested candidate", () => {
    expect(implementationGate(scope, [full("amd"), { ...full("nvidia"), candidateCommit: "candidate-2" }]).allowed).toBe(false);
    expect(implementationGate(scope, [full("amd"), { ...full("nvidia"), testedCommit: "old" }]).allowed).toBe(false);
  });
  it("blocks partial-file reviews", () => {
    expect(implementationGate(scope, [full("amd"), { ...full("nvidia"), filesReviewed: ["a.ts"] }]).allowed).toBe(false);
  });
});

describe("AMD review remains required", () => {
  const scope = ["a.ts"];
  const nv = { provider: "nvidia" as const, model: "u", filesReviewed: scope, fullTestSuitePassed: true, complete: true, role: "originator" as const, candidateCommit: "c1", testedCommit: "c1", approved: true };
  it("cannot replace AMD with a second NVIDIA report", () => {
    expect(implementationGate(scope, [nv, { ...nv, role: "reviewer" }]).allowed).toBe(false);
  });
});

```
```typescript
// src/lib/portal-connection-boundary.ts
/** Secret-free boundary: local links never authorize a different portal. */
export const PORTAL_CONNECTION_BOUNDARY = {
  commandCenterLinkConnectsPortals: false,
  portalOwnsProviderAuthorization: true,
  shareCredentialValues: false,
  customerAccountsUseOwnerCredentials: false,
  sharedData: ["guidance", "non_secret_metadata", "approved_non_sensitive_resources"],
  centralWhatsApp: "signed_service_not_shared_credentials",
} as const;

```
```typescript
// src/lib/portal-connection-boundary.test.ts
import { describe, it, expect } from "vitest";
import { PORTAL_CONNECTION_BOUNDARY as boundary } from "./portal-connection-boundary";
describe("independent portal providers", () => {
  it("never treats Command Center linking as portal authorization", () => { expect(boundary.commandCenterLinkConnectsPortals).toBe(false); expect(boundary.portalOwnsProviderAuthorization).toBe(true); });
  it("never shares credential values or owner accounts with customers", () => { expect(boundary.shareCredentialValues).toBe(false); expect(boundary.customerAccountsUseOwnerCredentials).toBe(false); });
});

```

## Weekly verification and adoption
Reuse the existing weekly audit (Monday 02:30 IST); never duplicate schedules.
Each portal tests applicable login/consent, services, own-provider reads, search,
email/WhatsApp callbacks, media/listing live URLs, payment reconciliation, backup/
isolated restore and tenant isolation with test accounts. Test no-Lovable-AI runtime
and report unsupported/unverified honestly. Provider permissions, AMD terms,
billing and hosting/connector availability remain explicit gates. No live test posts,
customer OTP entry, blind retries, privacy weakening or production restore.
Report through existing signed heartbeat/command-ack/patch-verify paths to
https://command.innovexsis.com with exact version, candidate hash, both reports,
full-suite results, capability status and same-host live publication proof.
Use one daily consolidated release; monitor-only/independent portals are not overwritten.

## Secret-free structured boundary and priority
{
  "commandCenterLinkConnectsPortals": false,
  "portalOwnsProviderAuthorization": true,
  "shareCredentialValues": false,
  "customerAccountsUseOwnerCredentials": false,
  "sharedData": [
    "guidance",
    "non_secret_metadata",
    "approved_non_sensitive_resources"
  ],
  "centralWhatsApp": "signed_service_not_shared_credentials"
}
{
  "version": 8,
  "rules": [
    {
      "key": "lovable_credit_optimization",
      "rule": "TOPMOST zero-credit runtime and exact-candidate AMD/NVIDIA originator/reviewer approval with full-suite evidence before automatic safe fixes. TOP RULE before every task. Before starting any task, choose the cheapest safe path: reuse existing code/data/connections/media, prefer deterministic checks and external benchmarked specialists, batch evidence-backed changes, and avoid duplicate scans or schedules. Lovable handles UI/UX, final implementation and verified fixes. Enforce server-side admin and atomic usage limits plus workspace/member/project caps and alerts. Never trade away security, consent, tenant isolation, provider terms, accepted delivery or test coverage. Run the bounded waste optimizer inside the existing three-day job and report measured savings separately. Applies to this portal and every portal per the signed lovableCreditPolicy."
    },
    {
      "key": "independent_portal_provider_connections",
      "rule": "Command Center connections are LOCAL ONLY and neither connect nor disconnect other portals. Share relevant non-secret metadata, guidance and approved non-sensitive resources, never credential values. Each portal owns and authorizes its provider connections, with customers isolated from owner accounts. Keep the explicitly authorized central WhatsApp sender as a signed service, not shared credentials; do not replace it with direct portal sends. A missing Command Center connection does not prove a portal outage, and a working connection does not prove portal readiness."
    },
    {
      "key": "portfolio_whatsapp_short_contact",
      "rule": "Every Innovexsis communication uses https://walink.me/39obmh and its scan-verified QR wherever the medium supports it. Social captions and creatives never print the owner number or phone-bearing URLs. Keep a separate direct product/portal CTA. Respect platform contact restrictions and approved WhatsApp template wording; never add promotions to Utility templates."
    },
    {
      "key": "ordered_patch_catchup",
      "rule": "Read the last actually adopted version, fetch patch?from=vNN, inspect and apply every missed version in ascending order, then test and republish once. Signed receipts record completed versions; queued/dispatched instructions and a latest-version label never prove installation or live publication."
    },
    {
      "key": "push_confirm_republish",
      "rule": "Apply every Command Center update immediately, confirm the exact version, republish and prove it is live on the public site; without proof it is not done."
    },
    {
      "key": "specialist_ai_first_lovable_ui",
      "rule": "Route research, search, analysis, SEO and coding to the strongest connected specialist provider per segment (health-checked every three days and re-ranked every Monday by an automated benchmark with sample jobs and two independent judges, never permanently hardcoded; a failed judge is unjudged, never a 0 score; fallback order NVIDIA first for research/analysis/SEO/coding, OpenRouter free first for search/writing, Gemini last while overloaded; Canva first for images then Cloudflare FLUX, billed Google, Pollinations, paid last; Canva only for video ~15s hard max 50s; free-first), pull results back automatically, and use Lovable only for UI/UX and final implementation to minimise Lovable credits. Fully automated: classify, send, pull back and use results with no human step (signed aiSegmentPolicy)."
    },
    {
      "key": "never_delete_key_vault_readback",
      "rule": "Never delete a key to free space: move a numbered pool key to the encrypted vault, read back and match, then remove only that runtime copy."
    },
    {
      "key": "owner_rules_permanent",
      "rule": "Every owner rule is permanent: save it the same turn, reuse it forever, never re-ask."
    },
    {
      "key": "vault_and_second_accounts",
      "rule": "Extra keys go to the encrypted vault (no count limit); second connector slots keep their exact owner email and are flagged when missing."
    },
    {
      "key": "command_center_control",
      "rule": "Command Center may push to this portal; FLEET_MONITOR_ONLY=true pauses pushes while audits and reports continue."
    },
    {
      "key": "admin_customer_separation",
      "rule": "Command Center data and owner connectors are admin-only; customers never need provider-data connections to register, use services or pay."
    },
    {
      "key": "official_email_and_unique_seo",
      "rule": "The only mailbox is director@innovexsis.com; every host emits its own title, description and canonical."
    },
    {
      "key": "free_first_ai_cost",
      "rule": "Free AI providers first; paid fallback is opt-in; retired models need a fresh successful probe before reuse."
    },
    {
      "key": "honesty_consent_media_isolation",
      "rule": "No fabricated reviews, delivery or proof; consent-only messaging; Canva-first media; tenant isolation."
    },
    {
      "key": "external_audit_first_recurrence_prevention",
      "rule": "Use authorised read-only external auditors for suitable daily/weekly scanning with existing connections and free allowances first; Lovable applies only safe fixes after evidence validation. Never delegate credentials, private data, consent, payments, publishing or operational writes. Group challenges by market, portal and root cause, ship one regression-tested safeguard fleet-wide, and require signed adoption plus live proof before calling it fixed."
    }
  ],
  "insertNewRulesByImportance": true
}

## Carried forward from v106 — conflicting historical guidance yields above
# MASTER PATCH v106 — Zero-Lovable-credit continuity + dual AMD/NVIDIA code review (TOP RULE)

Owner top rule (2026-12-04), above every other rule, for every Innovexsis portal. Apply missing
versions in order, publish once, then send the signed v106 acknowledgement and a same-host public
republish receipt. Implementation is owner pre-approved end to end; no manual step.

## 1. Runtime must not depend on Lovable credits
Your live portal must keep working at zero Lovable credits. Each of these runs on your own
provider credential, called directly from your server code, never through a Lovable connector
gateway at runtime: hosting/DNS, sign-in, database and storage, payments and webhooks, email,
WhatsApp (through Command Center's signed shared sender), OAuth connectors (Search Console,
LinkedIn, Drive, Sheets, Zoho, Buffer, Canva, Apify...), scheduled jobs, AI and search (your
vault provider keys with timeouts, quotas and graceful fallback), and build/deploy/rollback from
GitHub. Lovable is used only for UI/UX and implementation edits.
Do not bypass billing, OAuth consent or provider limits; do not migrate or cut DNS until backup
restore, user journeys and rollback are rehearsed (Continuity Standard v2 §19 go-live gates).

## 2. Weekly end-to-end independence test (inside your existing weekly audit cron)
Every week, test each capability above end to end with a test account and record, per capability:
route (direct | lovable | missing), testedAt, passed. Also check: no secret in client bundles,
backup-restore rehearsal younger than 30 days, every connector call uses your own credential.
Report the result in the signed findings contract (kind "zero_credit_independence"). Never mark
a capability passed without a real test result.

## 3. Dual-model code review before any automatic fix
1. Benchmark the coding models of AMD and NVIDIA (>=3 samples each, independent judge).
   Quality decides the first reviewer; speed only breaks ties within 0.25 points.
2. Send the FULL code in scope (whole files, not excerpts) to both models.
3. Wait for complete reports from BOTH, then run the full test suite against the proposed fixes.
4. Only then implement automatically. Any missing, partial or failing report blocks the change
   and is reported as a finding. Nemotron 3 Ultra is NVIDIA's coding candidate; AMD runs inside
   the portal runtime with its own vault key.

## 4. Reactivation / registration
If your portal lost its Command Center link, re-register with a signed POST to
https://command.innovexsis.com/api/public/portal/register (GET on the same URL returns the
public, secret-free instructions). If that POST answers 409 portal_retired, only the owner can
restore it: the owner signs in at
https://command.innovexsis.com/config-propagation?portal=<your portal_key> and presses
Reactivate on your portal's row (history is kept, no duplicate is created). Then repeat the
signed POST and send your signed heartbeat.

---
Carried forward (apply first if missing):

# MASTER PATCH v105 — Clickable product link in every campaign, no customer codes

Owner top rule (2026-11-30) for every portal. Apply missing versions in order through the
existing daily release, publish once, then send the signed v105 acknowledgement and a same-host
public republish receipt. Command Center confirms both automatically; there is no manual step.

## 1. Every campaign carries a direct clickable product link
Before any post, email, WhatsApp session reply or caption leaves your portal, run one final
gate in the shared publish path (not per channel) that appends, when missing:
  - the advertised product or service name and a one-line description,
  - its direct https page URL (the product's own page, never only the homepage),
  - the installable app link last, when the product has one (utm_campaign=app-<product>).
Pick the product from the post's explicit URL first, then from the copy; only when nothing
matches, use your portal's own homepage. Never drop the link to fit a length limit: shorten
the text instead. LinkedIn, X, Buffer, Telegram, Pinterest, email and captions all included.

## 2. No codes for customers
Remove every step where a customer must type a code: enquiry, listing, draw, registration and
contact forms submit in one step. Keep field validation, the consent tick-box, rate limits and
the reference number; mark leads verificationMethod "portal". Owner-only admin/billing MFA stays.

## 3. Proof you must report
One live post URL showing the clickable product link, one enquiry accepted in one step, and
any publish path you could not route through the gate.

---
## Carried forward from v104

Consolidated fix for issues reported by the MarTech portal and shared by every enrolled portal.
Apply missing versions in order through the existing daily release, publish once, then send the
signed v104 acknowledgement and a same-host public republish receipt. Command Center confirms
both automatically; there is no manual review step.

## 1. Enquiry verification label
Command Center refused enquiries whose verificationMethod was not exactly "email", "whatsapp"
or "portal". It now maps common labels (email_otp, email_code, whatsapp_otp, phone_otp,
sms_otp, otp, verified, oauth, google) to those three. Send the canonical value anyway, keep
verifiedAt and consentAt as real timestamps, and retry previously refused enquiries once with
their original requestId (same body, so no duplicate lead).

## 2. Live chat replies, pictures and video go through Command Center
Contract version 4 adds kind "session_reply" on POST https://command.innovexsis.com/api/public/portal/wa-send:
{ portal_key, request_id, signed_at, kind: "session_reply", to,
  session: { inbound_message_id, inbound_at }, text?, media?: { type: image|video|document, url (https), caption?, filename? } }
Use it for every reply to a customer who wrote to you in the last 24 hours, including AI chat
replies and replies carrying a brochure, picture or video. inbound_at is when their message
arrived; outside 24 hours Command Center returns session_window_closed (Meta refuses it too).
Remove the remaining direct provider calls for chat replies and media.

## 3. Bulk and broadcast sends
A list broadcast is not a chat reply and is not a status update. Remove any code that sends
promotional or campaign content as status_update or another UTILITY template; Command Center
refuses it and Meta can recategorise the template and lower the number's limits. Allowed:
one approved UTILITY template per genuine event per recipient (receipt, status, payment), and
session replies to people who wrote in. Promotions reach people through posts, email, the
saved WhatsApp link/QR and session replies, never through Utility templates.

## 4. Automatic confirmation
A signed patch-verify for v104 also closes every older version still open for your portal, and
a fresh public republish receipt (publish_verified true, audience public, same-host https
live_url, verified_at after dispatch) completes them. Report the real installed version in
config acknowledgements; never report an older one after installing a newer patch.

## 5. Proof you must report
One real enquiry accepted by Command Center, one session reply with a provider message ID,
unsigned and wrong-portal calls rejected, and any direct sender you could not migrate.

---
## Carried forward from v103

Owner top rule 30 November 2026: MyPropey's enquiry receipt now works through Command Center's
shared sender (signed request, approved UTILITY template, provider message ID recorded). Every
other enrolled owner portal must reach the same state. Apply missing versions in order through
the existing single daily release; publish once; return signed v103 acknowledgement and
same-host public republish proof. Queued or committed code is not installed code.

## 1. Retire direct provider sends (OTP included)
Search your own code, including supabase/functions/*, server routes, hooks/wa-send, outbox,
notify, outreach, welcome and OTP helpers, for any outbound call to the WhatsApp provider.
Route every customer-facing WhatsApp message through Command Center's signed contract:
- OTP: template otpverify (AUTHENTICATION) via POST https://command.innovexsis.com/api/public/portal/wa-send.
  Keep the 10-minute OTP age limit and keep email OTP as the automatic fallback on any failure.
- Enquiry receipt: innovexsis_enquiry_received (4 variables) via wa-send.
- Listing receipt: innovexsis_listing_live (5 variables) via POST .../api/public/portal/listing-live.
- Status/payment updates: status_update, payment_receipt, whatsapppaymentapproval via wa-send.
Inbound webhooks stay as they are. After the migrated paths show real provider IDs, stop
using the local provider secret for sending; do not delete it before that proof.
Never overwrite a customised sender: integrate the contract into your own reviewed code.

## 2. Enquiry form must not fail when the contract changes
The MyPropey failure was a form rejecting valid enquiries ("Invalid enquiry details", 503)
while its sender and Command Center disagreed. Read the current template list and parameter
counts from GET https://command.innovexsis.com/api/public/portal/wa-policy at send time,
not from a hard-coded copy. A receipt that cannot be sent (template pending, wallet hold,
contract mismatch) must never block saving the verified enquiry or the visitor's success
message; record it as pending and let the signed contract retry.

## 3. Proof you must report
One real verified enquiry (or OTP) from your live form: the lead saved, one wa-send row with
a provider message ID, the same request ID repeated producing no second send, unsigned and
wrong-portal calls rejected. Report any direct sender you could not migrate as outstanding.
Command Center's weekly audit searches portal repositories read-only and flags any code that
still talks to the provider directly.

---
## Carried forward from v102

Apply compatible missing versions in order through the existing single daily fleet release.
Do not overwrite independent/customized portal code, replace customer credentials, or
claim installation from policy downloads. Return signed v102 acknowledgement and same-host
public republish proof. Command Center publication remains a separate prerequisite.

## MyPropey and every similarly affected portal
The shared listing intake is POST https://command.innovexsis.com/api/public/portal/listing-live.
GET at that address proves availability only, never listing publication or phone delivery.
The current wa-policy centralWhatsapp.templates includes innovexsis_enquiry_received and
innovexsis_listing_live. Both were read back APPROVED UTILITY on 29 November 2026; the sender
still rechecks live approval at dispatch rather than trusting this document.

Enquiry receipt has FOUR body variables: name, subject, reference, HTTPS detail URL.
Listing receipt has FIVE: name, title, portal name, reference, HTTPS detail URL.
Use the exact approved body and language; no homepage, free trial, draw invitation or false
entry/listing confirmation. Fire only after the actual consenting customer's verified
enquiry or owner-submitted listing has been verified public by the originating portal.
Imported group advertisers are not form submitters. Keep local authenticated tenant checks.

Persist the original UUID and consent/event reference. Sign the exact envelope server-side
with the existing portal key. A pending event waits for approval without a provider attempt;
accepted/uncertain sends are reconciled, never blindly replayed. STOP, wallet and age limits
remain. Preserve provider IDs and actual delivered/read callback timestamps in readback.
No new scheduler, paid research, AI rendering or credential copy is needed.

## Managed adapter (dependency-free generated code)
Use this only for the exact protected adapter; otherwise integrate the allowlist and
receipt variables into your own reviewed sender. Replace __PORTAL_KEY__ using your verified
guardian identity, not the project title. The master rollout recognizes the checksum-exact
previous protected adapter and never overwrites customized senders.

```ts
import { createFileRoute } from "@tanstack/react-router";
import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";

const PORTAL = "__PORTAL_KEY__";
const MASTER = "https://command.innovexsis.com";
const schema = z.object({
  portal_key: z.literal(PORTAL), request_id: z.string().uuid(), signed_at: z.string().datetime({offset:true}),
  to: z.string().regex(/^[1-9][0-9]{7,14}$/),
  template: z.enum(["status_update","otpverify","payment_receipt","whatsapppaymentapproval","innovexsis_enquiry_received","innovexsis_listing_live"]),
  language: z.string().regex(/^[a-z]{2}(?:_[A-Z]{2})?$/).default("en"),
  parameters: z.array(z.string().trim().min(1).max(1024)).min(1).max(10),
  consent: z.object({confirmed:z.literal(true),shared_innovexsis_sender:z.literal(true),
    granted_at:z.string().datetime({offset:true}),source:z.string().trim().min(3).max(160),reference:z.string().trim().min(1).max(160)}).strict()
}).strict();
// Live chat reply inside the customer's own 24-hour window (text and/or one https media).
const session = z.object({
  portal_key: z.literal(PORTAL), request_id: z.string().uuid(), signed_at: z.string().datetime({offset:true}),
  kind: z.literal("session_reply"), to: z.string().regex(/^[1-9][0-9]{7,14}$/),
  session: z.object({inbound_message_id:z.string().trim().min(8).max(200),inbound_at:z.string().datetime({offset:true})}).strict(),
  text: z.string().trim().min(1).max(4096).optional(),
  media: z.object({type:z.enum(["image","video","document"]),url:z.string().url().max(1000).startsWith("https://"),caption:z.string().trim().max(1024).optional(),filename:z.string().trim().max(240).optional()}).strict().optional()
}).strict().refine(v=>Boolean(v.text||v.media));
function signature(raw:string, secret:string) { return createHmac("sha256",secret).update(raw).digest("hex"); }
export const Route = createFileRoute("/api/public/hooks/wa-send")({server:{handlers:{
  GET: async () => Response.json({ok:true,mode:"command_center_account",contract_version:4,portal_key:PORTAL,direct_capable:false},{headers:{"Cache-Control":"no-store"}}),
  POST: async ({request}:{request:Request}) => {
    const secret = process.env["MASTER_SYNC_SECRET"];
    if (!secret) return Response.json({ok:false,error:"sync_key_missing"},{status:503});
    const raw=await request.text();
    if (raw.length>24*1024) return new Response("Payload too large",{status:413});
    const supplied=request.headers.get("X-Sync-Signature");
    const expected=signature(raw,secret);
    if (!supplied || !/^[a-f0-9]{64}$/i.test(supplied) || !timingSafeEqual(Buffer.from(expected),Buffer.from(supplied.toLowerCase()))) return new Response("Unauthorized",{status:401});
    let body:unknown; try {body=JSON.parse(raw);} catch {return new Response("Invalid JSON",{status:400});}
    const isSession=Boolean(body&&typeof body==="object"&&(body as Record<string,unknown>)["kind"]==="session_reply");
    const parsed=isSession?session.safeParse(body):schema.safeParse(body);
    if (!parsed.success) return Response.json({ok:false,error:isSession?"session_reply_needs_inbound_id_time_and_text_or_media":"upgrade_requires_durable_id_and_shared_sender_consent"},{status:400});
    const input=parsed.data;
    const consentAt="consent" in input?Date.parse(input.consent.granted_at):0;
    if (Math.abs(Date.parse(input.signed_at)-Date.now())>300000 || consentAt>Date.now()) return new Response("Expired signature or invalid consent time",{status:401});
    const envelope=JSON.stringify({...input,signed_at:new Date().toISOString()});
    const headers={"Content-Type":"application/json","X-Sync-Signature":signature(envelope,secret)};
    try {
      const res=await fetch(MASTER+"/api/public/portal/wa-send",{method:"POST",body:envelope,headers,redirect:"manual",signal:AbortSignal.timeout(8000)});
      return new Response(await res.text(),{status:res.status,headers:{"Content-Type":"application/json","Cache-Control":"no-store"}});
    } catch {
      // An intake timeout may already have queued/sent. Lookup, never replay.
      const lookup=JSON.stringify({portal_key:PORTAL,request_id:input.request_id,signed_at:new Date().toISOString()});
      try {
        const res=await fetch(MASTER+"/api/public/portal/wa-send/status",{method:"POST",body:lookup,headers:{"Content-Type":"application/json","X-Sync-Signature":signature(lookup,secret)},redirect:"manual",signal:AbortSignal.timeout(3000)});
        if (res.ok) return new Response(await res.text(),{status:202,headers:{"Content-Type":"application/json","Cache-Control":"no-store"}});
      } catch { /* Preserve the original local request and consent record. */ }
      return Response.json({ok:false,status:"needs_status_lookup",request_id:input.request_id,retry_with_same_id:true},{status:503,headers:{"Cache-Control":"no-store"}});
    }
  }
}}});

```

## Signed send and status contract
# Shared owner-portal WhatsApp sending

Owner decision, 22 November 2026: enrolled owner portals send eligible WhatsApp notifications through Command Center's Emovur account. The sender number and billing are Command Center's. This does not authorize unrelated customer tenants to use owner credentials.

## Portal implementation

1. Keep your existing local authenticated send action and tenant checks. Check recipient consent, STOP/suppression state and service/payment/authentication purpose before any relay call. Consent must explicitly cover the shared Innovexsis sender; consent to another number alone is insufficient. Every business/service message must use a live-approved UTILITY template with genuine requested-update content; OTP alone uses its dedicated AUTHENTICATION template. Never send MARKETING or relabel promotional offers, FOMO, prices or campaign copy as Utility. Menus, images and videos have no category bypass. If approval/category proof is unavailable, refuse locally.
2. Read your exact portal key from the guardian identity and use your existing portal sync secret server-side. Do not request, copy or expose the master's Emovur key. A registered active portal must have passed the signed heartbeat check and have central_whatsapp_enabled=true in Command Center. Newly registered portals are off by default; an administrator must explicitly authorize them.
3. Persist one UUID request_id alongside the local notification before calling the master. Reuse it across retries. POST the following shape to **https://command.innovexsis.com/api/public/portal/wa-send**. Sign the exact serialized JSON with HMAC-SHA256 and set X-Sync-Signature to its hex digest. No browser call or provider token is permitted.

```json
{
  "portal_key": "daretolaw",
  "request_id": "7cf68f4a-4646-4b07-8ef6-31e37e5d94bf",
  "signed_at": "2026-11-22T14:42:00Z",
  "to": "919956999969",
  "template": "status_update",
  "language": "en",
  "parameters": ["Recipient name", "Requested service reference"],
  "consent": {
    "confirmed": true,
    "shared_innovexsis_sender": true,
    "granted_at": "2026-11-22T14:40:00Z",
    "source": "verified service request",
    "reference": "your immutable local consent record"
  }
}
```

The times, recipient and reference above illustrate the contract, not permission to send. Use actual local consent evidence and current signed_at. Allowed templates: status_update, otpverify, payment_receipt, whatsapppaymentapproval, innovexsis_enquiry_received, innovexsis_listing_live. Parameters must match the configured approved template. Supported names are not Meta approval. Unsupported media/promotional sends remain held; never silently drop them or revert to a failing portal provider.

### Genuine enquiry and listing receipts (contract v3)

- Discover the current names and receipt contract at `GET /api/public/portal/wa-policy` (`centralWhatsapp.templates` and `centralWhatsapp.receipts`). Both receipt names are supported across the shared sender and managed portal adapter.
- `innovexsis_enquiry_received` goes only to a customer with an actual verified enquiry. `innovexsis_listing_live` goes only to the consenting submitter of a listing that the originating portal has verified live. Group-advertiser imports and non-submitters are not listing-form events.
- Enquiry receipt uses exactly four body parameters: recipient name, enquiry subject, immutable event reference, HTTPS detail URL. Listing receipt uses exactly five: recipient name, listing title, portal name, immutable event reference, HTTPS detail URL. These match Meta's approved bodies read back on 29 November 2026. Never a homepage, invitation, free-week offer or fabricated confirmation. Keep tenant/recipient authorization in the originating portal's authenticated action.
- POST the same signed send envelope above to `/api/public/portal/wa-send`; for listing notifications the equivalent fixed address is **https://command.innovexsis.com/api/public/portal/listing-live** and its template must be `innovexsis_listing_live`. Do not follow a redirect or generate a new request ID when retrying. Do not add provider secrets or arbitrary fields.
- `GET https://command.innovexsis.com/api/public/portal/wa-template-approvals` is the live Meta approval proof for every contract template (`approved`, `status`, `category`, `languages`). Read it before dispatch: `approved: true` (AUTHENTICATION for otpverify, UTILITY otherwise) is approval; release notes are not. If it is unreachable, hold locally and recheck.
- `GET /api/public/portal/listing-live` reports contract availability only. It sends nothing and does not certify template approval or publication.
- Receipt sends remain durably pending without a provider attempt while live UTILITY approval cannot be proven. Recheck using the existing signed status/recovery flow; stale notifications still expire. No blanket promotional sends or bypass of STOP, provider funding, or uncertain-send reconciliation.
- Preserve the returned request ID; read acceptance and actual delivered/read timestamps through the same signed `/api/public/portal/wa-send/status`. A 202 or policy refresh is never delivery proof.

4. HTTP 202 means durably stored, not delivered. POST a newly signed `{portal_key, request_id, signed_at}` to **https://command.innovexsis.com/api/public/portal/wa-send/status**. It returns only that portal's request and minimized provider/timestamp state, never recipient text. 409 means the same request_id was reused with changed content: review rather than create a new ID to force a second send.
5. Keep the local notification pending until status proves acceptance/delivery. blocked requires addressing the exact refusal; needs_review is an uncertain send and must NEVER be automatically resent. Network timeouts from the relay must be followed by status lookup with the same ID.

## Receipts and recovery

The common Emovur callback destination remains DareToLaw. Its signed minimized receipt relay must be installed as documented in PORTAL-WHATSAPP-RECEIPT-CONTRACT.md. Central sends reconcile receipts by provider message ID in either arrival order, preserve sent/delivered/read times and never downgrade read. Status receipts contain no customer message or provider secret.

Each send request triggers one durable claimed send. Repeated requests cannot send it twice. Pending work resumes through the existing gated central-lead-deliveries schedule, with wallet probing bounded to one attempt per 30 minutes; the three-day waste-optimization run is only an additional quiet-period safety net. No new schedule or AI scan was added. Interrupted sending records become needs_review after five minutes on reconciliation; they are not reclaimed.

## Consolidated rollout strategy

- The former fleet force-enrollment template attempted each portal's Emovur account first and blindly retried before relaying. That executable template now uses only the shared master, requires the same durable request ID and consent, and performs status lookup rather than another send after a timeout.
- The protected `POST /api/public/hooks/wa-central-rollout` accepts one exact portal key and reuses existing operator authorization. It replaces only the checksum-exact retired managed template, verifies the written file and issues the existing signed sync. Unreadable, customized, shared or master repositories remain held for portal-local review; a repository commit is never installation or publication proof.
- DareToLaw now has its own durable receipt outbox and growth-tick recovery. The master accepts its callbacks for other owner portals only through an administrator-protected `central_whatsapp_receipt_hub` permission; other receipt sources can update only their own central sends.
- Signed status checks also resume pending sends. Configuration recovery does not have to wait for the three-day safety net when the originating portal checks status. No new polling schedule or AI scan was introduced.
- The live-approved generic project_status_update is UTILITY, has three body variables and no dynamic button. The legacy status_update requires a dynamic URL button; the master now maps its exact two service parameters to the approved button-free generic template before claiming a send, rather than sending an invalid body-only request. No promotional content is reclassified.
- The unidentified live site identifies itself as `syncguardianportal`, not the legacy alias `portald7fc8098ad3a4d71`; GitHub `.guardian/identity.json` confirms the same identity in `Innovexsis/sync-guardian-portal`. Recovery preserves both histories and requires a fresh signed heartbeat before authorizing the recovered identity. Never merge their different brand records.
- One live test is authorized by the owner in chat at 15:00 UTC on 22 November 2026, to +919956999969, from the shared sender. Keep its single UUID and provider ID across every check. Consent does not authorize a second attempt after an ambiguous result.

## Acceptance evidence

Consolidated follow-up, 22 November 2026:

- Final regression suite: 219 files passed, one skipped; 1,247 tests passed, two skipped. An earlier resource-contention UI wait failure passed in the complete lower-concurrency rerun. Latest preview build reported OK.

- Command Center publication was requested and its production policy was read back with `centralWhatsapp.mode=command_center_account`.
- 22 repositories were read back containing the exact protected adapter. This is code delivery, not portal-local business-flow migration, signed adoption or live publication. Live DareToLaw, MyPropey and PahlaStep reads did not report the new contract; sync requests returned explicit errors or timeouts. Custom and unreadable code was not overwritten.
- The missing repository is verified as Innovexsis/sync-guardian-portal. Its live and guardian identity is syncguardianportal, while the legacy registered alias uses a different brand. The canonical mapping is restored with shared sending OFF; the real signed sync still fails and no fresh heartbeat has arrived. Both histories are preserved.
- Owner consent for exactly one test was recorded in chat at 15:00 UTC. Request `8f048cd5-6509-4c4a-b464-8bd33ed1aab1` was accepted by the durable intake, but the master's own Emovur send returned HTTP 402 with `{"message":"Insufficient wallet balance"}`. The row is blocked; provider ID, acceptance and delivery timestamps are absent. No second send was attempted. The earlier assertion that the master account was working is not valid for this live test.
- Emovur's verified [wallet documentation](https://support.emovur.com/billing/wallet) places Wallet under Dashboard → WhatsApp → Account → Billing. This is provider-side funding, not a Lovable credit or code fix; no top-up was initiated. Real callback/delivery proof and full portfolio compliance remain blocked.

Verified in this change: 1,236 tests passed (two skipped); unsigned and signed unregistered requests were rejected at all three sender addresses; a synthetic accepted row was reused twice, changed content returned 409, another portal received 404 on status lookup, and signed synthetic read/older-sent callbacks preserved read and its provider time. Synthetic records were removed; no phone message or paid provider test was sent. Preview build checks passed. 28 directives, 27 specialist installation tasks and 15 pending refresh commands were read back; one portal has no repository mapping. Master publication, actual portal adoption and real recipient/callback proof are still outstanding.

The former /api/public/hooks/wa-relay and /api/public/hooks/wa-send addresses now enforce this same contract. Old requests missing consent or request IDs fail explicitly rather than sending without authorization. Pending authentication notifications expire after ten minutes; other pending notifications expire after 24 hours and require a fresh genuine notification, never an automatic re-send of stale content.

- Verify unsigned, expired and wrong-portal calls fail; ordinary authenticated users cannot access the send table or invoke its privileged functions.
- Verify local recipient authorization and shared-sender consent, including a withdrawn/STOP contact, before forwarding.
- A repeated request produces one record and one provider request; changed content with the same UUID returns 409.
- Use one owner-approved test recipient, read back provider acceptance and then the real signed callback. A 200/202 from HTTP is not proof of phone delivery.
- Publish both master and installed portal adapter, return signed installation acknowledgement and live evidence. Policy download or queued installation instructions alone are not adoption.
## Live chat replies (contract v4)

`POST /api/public/portal/wa-send` with `kind: "session_reply"` sends free-form text and/or one
https image, video or document to a customer who wrote in the last 24 hours. Required:
`session.inbound_message_id` and `session.inbound_at` (when their message arrived). Outside
the window the call returns `409 session_window_closed`; nothing is sent. List broadcasts are
not session replies, and promotional content is never sent as a UTILITY template.


## Acceptance checks
Test both receipt types with real consenting form events after deployment; repeat the same
UUID and prove one provider send, reject unsigned/wrong-portal calls and withdrawn consent.
Read back the originating portal's saved provider ID and matching real delivered/read
callback. Report missing local integration, publication or callback as outstanding.

---
## Carried forward from v101

Apply after every missing earlier version in order; publish once after the compatible batch.
This is additive code, not authorization to override portal code or customer boundaries.
Routine delivery uses the existing single daily release. Signed exact-version acknowledgement
and same-host live proof are required; queued code is not installed code.

## Reuse before render
Use the existing approved shared Drive catalogue scoped to the advertised portal/product.
Rotate approved videos by the publishing window, try at most five originals, and validate
checksum, actual duration <=50 seconds, and portrait/square dimensions for YouTube Shorts.
Stage only already-approved originals through the existing fetchable media URL service.
Do not select arbitrary completed jobs or another customer's media to fill a gap.
Keep unapproved originals discoverable as pending references, never publish them or revoke
a previous verified approval merely because an archive request retried.
The three new reference designs contain competitor/demo screens; one prints the owner phone.
They stay private pending verified revisions. Existing approved draw/nine-page media continues.

## Task recovery and consent
Read incoming signed results BEFORE stale-task recovery and redispatch. Guard each update
with its selected status and dispatched_at, count only actually updated rows, and fail on
database errors. Five exhausted attempts remain failed, not an unlimited retry loop.
Scheduled HTTP callers acknowledge quickly via the existing runAfterResponse helper, not
bare void promises. Keep work bounded to the actual runtime budget; interrupted work uses
durable queues. Provider account checks use three-day stored evidence and existing triggers,
not a new polling schedule. Consent/account changes may request one authorized fresh check.
Show full direct provider/design URLs only for unresolved evidence; never fabricate OAuth
client IDs, scopes, callback tokens, permissions, leads, payment or phone receipts.
Buffer channel names are candidates, not proof of Dipika identity or LinkedIn Group permission.
Reuse customer-owned Meta webhooks/conversations only with real permissions and tenant tests;
normal registration/login remains independent. Never unlink WhatsApp for quiet-group evidence.

## Dependency files (install before imports, adapt integrations to existing portal services)
### src/lib/portfolio-recovery-policy.ts
```ts
export const RECOVERY_RECHECK_MS = 3 * 24 * 60 * 60 * 1000;
export const REFERENCE_CANVA_DESIGNS = ["DAHcGg31QmM", "DAHcGkLd7qI", "DAHcGkayIjI"] as const;

export function recoveryEvidenceIsFresh(at: string, now = Date.now()): boolean {
  const time = Date.parse(at);
  return Number.isFinite(time) && time <= now && now - time < RECOVERY_RECHECK_MS;
}

export function rotationCandidates<T>(items: T[], windowIndex: number, limit = 5): T[] {
  if (!items.length) return [];
  const start = ((windowIndex % items.length) + items.length) % items.length;
  return Array.from({ length: Math.min(items.length, limit) }, (_, index) => items[(start + index) % items.length])
    .filter((item): item is T => item !== undefined);
}

export const RECOVERY_ACTIONS = [
  { key: "linkedin_account", title: "Dipika account authorization", url: "https://command.innovexsis.com/connections", detail: "Sign into Dipika's own LinkedIn account in a separate browser session, then reconnect only slot 2 here. Existing consent cannot authorize a different person." },
  { key: "linkedin_groups", title: "LinkedIn Group permission", url: "https://learn.microsoft.com/en-us/linkedin/compliance/integrations/groups/group-posts-and-actions", detail: "Official profile/Page publishing remains available. Automatic Group publishing requires a partner agreement explicitly covering Groups; no browser bot or impersonation." },
  { key: "meta_customer", title: "Customer Meta app permissions", url: "https://developers.facebook.com/apps/", detail: "Use the customer's authorized app and assets. Production messages need approved permissions and real signed webhook/reply evidence; ordinary customer login is separate." },
  { key: "buffer_access", title: "Buffer account access", url: "https://command.innovexsis.com/buffer", detail: "Working accounts continue automatically. Review the rejected slot here; use the protected key form only if its channels are not already available through another saved account. Never paste keys into chat." },
  ...REFERENCE_CANVA_DESIGNS.map(id => ({ key: `canva_${id}`, title: "Revise archived Canva reference", url: `https://www.canva.com/design/${id}/edit`, detail: "Replace competitor/demo screens and printed phone with verified product content and the supplied WhatsApp QR. Keep originals private; use approved library videos meanwhile." })),
  { key: "phone_evidence", title: "WhatsApp phone and backlog evidence", url: "https://command.innovexsis.com/owner-resources", detail: "Keep both sessions and the saved backlog. Android background permission or expired pairing requires the phone; a quiet group alone never requires unlinking." },
  { key: "portal_phases", title: "Portal implementation and publication evidence", url: "https://command.innovexsis.com/fleet", detail: "Existing specialist tasks and the daily consolidated release continue. Product-local tests, signed adoption and live publication must be received before completion." },
] as const;
```
### src/lib/drive-media-registration.ts
```ts
type Reference = { fileId: string; sha256: string; portalKey: string; approved: boolean };

/** Re-archiving an original does not revoke its existing inspected approval. */
export function mergeDriveMediaReference<T extends Reference>(current: T[], incoming: T): T[] {
  const prior = current.find(item => item.fileId === incoming.fileId);
  if (prior && (prior.sha256 !== incoming.sha256 || prior.portalKey !== incoming.portalKey)) {
    throw new Error("Shared media identity/checksum conflict");
  }
  const next = prior?.approved && !incoming.approved ? prior : incoming;
  return [...current.filter(item => item.fileId !== incoming.fileId), next];
}
```
### src/lib/mp4-video-shape.ts
```ts
/** Read display dimensions from video track headers without decoding or native dependencies. */
export function readMp4VideoShape(bytes: Uint8Array): { width: number; height: number } | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const boxes = (start: number, end: number) => {
    const result: Array<{ type: string; start: number; end: number }> = [];
    for (let at = start; at + 8 <= end;) {
      let size = view.getUint32(at), header = 8;
      if (size === 1) { if (at + 16 > end) break; size = Number(view.getBigUint64(at + 8)); header = 16; }
      else if (size === 0) size = end - at;
      if (!Number.isSafeInteger(size) || size < header || at + size > end) break;
      result.push({ type: String.fromCharCode(...bytes.subarray(at + 4, at + 8)), start: at + header, end: at + size });
      at += size;
    }
    return result;
  };
  const moov = boxes(0, bytes.length).find(box => box.type === "moov");
  if (!moov) return null;
  const shapes = [];
  for (const track of boxes(moov.start, moov.end).filter(box => box.type === "trak")) {
    const tkhd = boxes(track.start, track.end).find(box => box.type === "tkhd");
    if (!tkhd || tkhd.start >= tkhd.end) continue;
    const version = view.getUint8(tkhd.start);
    if (version !== 0 && version !== 1) continue;
    const dimensionsAt = tkhd.start + (version === 1 ? 88 : 76);
    const matrixAt = tkhd.start + (version === 1 ? 52 : 40);
    if (dimensionsAt + 8 > tkhd.end) continue;
    let width = view.getUint32(dimensionsAt) / 65536, height = view.getUint32(dimensionsAt + 4) / 65536;
    const a = view.getInt32(matrixAt), b = view.getInt32(matrixAt + 4);
    const c = view.getInt32(matrixAt + 12), d = view.getInt32(matrixAt + 16);
    // Recognise ordinary identity/180-degree and 90/270-degree matrices only.
    const rotated = a === 0 && d === 0 && Math.abs(b) === 65536 && Math.abs(c) === 65536;
    const ordinary = b === 0 && c === 0 && Math.abs(a) === 65536 && Math.abs(d) === 65536;
    if (!rotated && !ordinary) continue;
    if (rotated) [width, height] = [height, width];
    if (width > 0 && height > 0 && width <= 16384 && height <= 16384) shapes.push({ width, height });
  }
  // Multiple conflicting visual tracks need an actual decoder, not a guessed orientation.
  const first = shapes[0];
  return first && shapes.every(shape => shape.width === first.width && shape.height === first.height) ? first : null;
}

export function videoShapeFitsService(shape: { width: number; height: number } | null, service: string): boolean {
  return service !== "youtube" || Boolean(shape && shape.height >= shape.width);
}
```
### src/lib/video-format-check.server.ts
```ts
import { readMp4VideoShape, videoShapeFitsService } from "./mp4-video-shape";
import { assertSocialMp4Duration } from "./mp4-duration";

const cache = new Map<string, { expires: number; fits: boolean }>();
/** No provider send, render or content approval: checks original bytes before format selection. */
export async function videoFitsPublishingService(url: string, service: string): Promise<boolean> {
  if (service !== "youtube") return true;
  const cached = cache.get(url);
  if (cached && cached.expires > Date.now()) return cached.fits;
  let fits = false;
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(20_000) });
    if (!response.ok || Number(response.headers.get("content-length")) > 20 * 1024 * 1024) { await response.body?.cancel(); return false; }
    const reader = response.body?.getReader();
    if (!reader) return false;
    const chunks: Uint8Array[] = []; let total = 0;
    while (true) {
      const chunk = await reader.read(); if (chunk.done) break;
      total += chunk.value.length;
      if (total > 20 * 1024 * 1024) { await reader.cancel(); return false; }
      chunks.push(chunk.value);
    }
    const bytes = new Uint8Array(total); let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
    assertSocialMp4Duration(bytes);
    fits = videoShapeFitsService(readMp4VideoShape(bytes), service);
  } catch { /* Unknown format/duration is not a YouTube-ready asset. */ }
  if (cache.size >= 100) cache.clear();
  cache.set(url, { expires: Date.now() + (fits ? 600_000 : 60_000), fits });
  return fits;
}
```
### src/lib/drive-media-registration.test.ts
```ts
import { expect, it } from "vitest";
import { mergeDriveMediaReference } from "./drive-media-registration";
const original = { fileId: "file-1", sha256: "checksum", portalKey: "innovexsis", approved: false };
it("keeps unapproved archives discoverable without making them reusable", () => {
  expect(mergeDriveMediaReference([], original)).toEqual([original]);
  expect(mergeDriveMediaReference([], original)[0]?.approved).toBe(false);
});
it("does not revoke prior approval when an archive request retries", () => {
  expect(mergeDriveMediaReference([{ ...original, approved: true }], original)[0]?.approved).toBe(true);
});
it("does not reassign another portal's file on duplicate content", () => {
  expect(() => mergeDriveMediaReference([original], { ...original, portalKey: "customer" })).toThrow("conflict");
});
```
### src/lib/portfolio-recovery-policy.test.ts
```ts
import { expect, it } from "vitest";
import { RECOVERY_RECHECK_MS, recoveryEvidenceIsFresh, rotationCandidates } from "./portfolio-recovery-policy";

it("reuses recovery evidence for three days rather than repeatedly checking accounts", () => {
  const now = Date.parse("2026-11-28T07:37:00Z");
  expect(RECOVERY_RECHECK_MS).toBe(259200000);
  expect(recoveryEvidenceIsFresh(new Date(now - RECOVERY_RECHECK_MS + 1).toISOString(), now)).toBe(true);
  expect(recoveryEvidenceIsFresh(new Date(now - RECOVERY_RECHECK_MS).toISOString(), now)).toBe(false);
  expect(recoveryEvidenceIsFresh(new Date(now + 1).toISOString(), now)).toBe(false);
});
it("rotates approved candidates and bounds failed-original recovery to five files", () => {
  expect(rotationCandidates(["a", "b", "c", "d", "e", "f"], 4)).toEqual(["e", "f", "a", "b", "c"]);
  expect(rotationCandidates(["a", "b"], 1)).toEqual(["b", "a"]);
  expect(rotationCandidates([], 0)).toEqual([]);
});
```

Use Command Center's owner-only https://command.innovexsis.com/recovery for consolidated
evidence and direct setup links. Do not expose owner reports to customer pages.

---
## Carried forward from v100

This current contract wins over conflicting historical text below. Enhance existing services;
do not execute uploaded reference SQL blindly, introduce a second authentication system,
copy owner credentials, remove reviewer/security/provider gates, or invent commercial metrics.
Use the existing single 24-hour fleet release and signed scoped services.

## Mandatory ordered catch-up
Start from the last actually ADOPTED version (not a version advertised by the master).
GET https://command.innovexsis.com/api/public/portal/patch?from=vNN&format=json.
Inspect every returned version oldest first and apply each missing compatible change additively.
If a version is unavailable, stop and report it; never skip to v100. Record each completed
instruction separately. Run the existing tests, publish once after the full batch, and return
a signed v100 acknowledgement with the exact same-host live version/identity proof.
Queued/dispatched tasks, a check-in or a repository commit never mean implementation is done.

## Canonical identity and owner connections
Command Center registry: SocialBooster = lobisocialspark79493987; socialbooster is an INACTIVE
alias, not a second live portal. Singlecompanion = singlecompanion; warmthwaveai08db8b34 is
retired. Reconcile only these evidence-backed identities; never grant roles from a slug.
Verify slot 1 and 2 identities from the provider. Duplicate Vivek connections do not prove
Dipika readiness. Owner connections and customer per-user OAuth remain separate.
Keep the ADMIN-only reconnect launcher; provider-required consent cannot be bypassed.

## Owner contact and QR
All future Innovexsis communications use https://walink.me/39obmh; retain a separate direct
product URL. Public social copy/creatives must not contain the owner number or phone-bearing
URLs. The supplied QR is scan-verified to that exact short URL. Include it in email/media
where supported. Google Business restrictions and approved template wording take precedence.
Create the asset pointer before the contact module that imports it.

### src/assets/innovexsis-whatsapp-qr.png.asset.json
```json
{
  "version": 1,
  "asset_id": "744eb340-da17-427a-9047-015d62b177ed",
  "project_id": "1b022836-5283-46ee-b33b-62325f645708",
  "url": "/__l5e/assets-v1/744eb340-da17-427a-9047-015d62b177ed/innovexsis-whatsapp-qr.png",
  "r2_key": "a/v1/1b022836-5283-46ee-b33b-62325f645708/744eb340-da17-427a-9047-015d62b177ed/innovexsis-whatsapp-qr.png",
  "original_filename": "innovexsis-whatsapp-qr.png",
  "size": 34689,
  "content_type": "image/png",
  "created_at": "2026-11-28T07:10:30Z"
}

```
### src/lib/portfolio-contact.ts
```ts
import qrAsset from "../assets/innovexsis-whatsapp-qr.png.asset.json";

/** Owner-approved public contact; product destinations remain separate. */
export const PORTFOLIO_WHATSAPP_URL = "https://walink.me/39obmh";
export const PORTFOLIO_WHATSAPP_QR_URL = new URL(qrAsset.url, "https://command.innovexsis.com").href;

export function withPortfolioWhatsApp(text: string): string {
  return text.includes(PORTFOLIO_WHATSAPP_URL) ? text : `${text.trimEnd()}\n\n💬 ${PORTFOLIO_WHATSAPP_URL}`;
}
```
### src/lib/social-safe-contact.ts
```ts
// Social captions: never print the owner's raw phone number (scrapers harvest
// it), and always carry a clickable direct link to the advertised portal.
import { CONTACT } from "./founder-data";
import { PORTFOLIO_WHATSAPP_URL, withPortfolioWhatsApp } from "./portfolio-contact";

/** Public short links on the master host; they redirect to WhatsApp / phone. */
export const SAFE_CONTACT_LINKS = {
  whatsapp: PORTFOLIO_WHATSAPP_URL,
  call: PORTFOLIO_WHATSAPP_URL,
} as const;

const OWNER_DIGITS = CONTACT.phoneE164.replace(/\D/g, ""); // 919717220498
const LOCAL_DIGITS = OWNER_DIGITS.slice(2); // 9717220498

/** Channels where the full contact block stays (direct customer conversations). */
const KEEP_PHONE_CHANNELS = new Set(["email", "email_newsletter", "whatsapp", "whatsapp_business", "wordpress", "geo"]);

export function keepsOwnerPhone(channel: string): boolean {
  return KEEP_PHONE_CHANNELS.has(channel.trim().toLowerCase());
}

/** Replace any form of the owner number (+91-97172-20498, 9717220498, wa.me/91…) with short links. */
export function maskOwnerPhone(text: string): string {
  const waLink = new RegExp(`https?://(?:wa\\.me|api\\.whatsapp\\.com/send\\?phone=)/?${OWNER_DIGITS}(?:\\?[^\\s]*)?`, "gi");
  const spaced = LOCAL_DIGITS.split("").join("[\\s.-]*");
  const phone = new RegExp(`(?:\\+?\\(?91\\)?[\\s.-]*)?${spaced}`, "g");
  return text
    .replace(/https?:\/\/command\.innovexsis\.com\/(?:wa|call)(?:\?[^\s]*)?/gi, PORTFOLIO_WHATSAPP_URL)
    .replace(waLink, SAFE_CONTACT_LINKS.whatsapp)
    .replace(/tel:\+?\d{10,13}/gi, (m) => (m.replace(/\D/g, "").endsWith(LOCAL_DIGITS) ? SAFE_CONTACT_LINKS.call : m))
    .replace(phone, SAFE_CONTACT_LINKS.call);
}

/** Adds "🔗 Visit: <url>" when the caption has no link to the advertised portal host. */
export function ensurePortalLink(text: string, portalUrl: string | null | undefined): string {
  if (!portalUrl || !/^https:\/\//i.test(portalUrl)) return text;
  let host: string;
  try { host = new URL(portalUrl).hostname.replace(/^www\./, ""); } catch { return text; }
  const linked = (text.match(/https?:\/\/[^\s)]+/gi) ?? []).some((u) => {
    try { return new URL(u).hostname.replace(/^www\./, "") === host; } catch { return false; }
  });
  return linked ? text : `${text.trimEnd()}\n\n🔗 Visit: ${portalUrl}`;
}

/** Final social-caption gate used by every publisher. */
export function socialSafeCaption(channel: string, text: string, portalUrl?: string | null): string {
  if (keepsOwnerPhone(channel)) return text;
  const safe = ensurePortalLink(maskOwnerPhone(text), portalUrl);
  return /^(google_business|googlebusiness|gbp|google)$/i.test(channel.trim()) ? safe : withPortfolioWhatsApp(safe);
}

```
### src/lib/social-cta.ts
```ts
// Shared CTA helpers for native social adapters. A platform's character limit
// must never cut off the destination the reader is meant to open.
import { PORTFOLIO_WHATSAPP_URL } from "./portfolio-contact";

export function validHttpUrl(value: string | null | undefined): string | null {
  const raw = value?.trim();
  if (!raw) return null;
  try {
    const url = new URL(raw);
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : null;
  } catch {
    return null;
  }
}

function truncateWholeCharacters(value: string, maxCharacters: number): string {
  const characters = Array.from(value);
  if (characters.length <= maxCharacters) return value;
  return `${characters.slice(0, Math.max(0, maxCharacters - 1)).join("").trimEnd()}…`;
}

/** Fit copy to a platform limit while retaining the complete CTA URL. */
export function fitCopyWithCta(
  copy: string,
  maxChars: number,
  ctaUrl?: string | null,
): string {
  const text = (copy ?? "").trim();
  const limit = Math.max(1, Math.floor(maxChars));
  const required = validHttpUrl(ctaUrl);
  if (Array.from(text).length <= limit && (!required || text.includes(required))) return text;
  if (!required) return truncateWholeCharacters(text, limit);

  // Remove a duplicate copy of the long URL before adding it back intact.
  const contact = text.includes(PORTFOLIO_WHATSAPP_URL) && required !== PORTFOLIO_WHATSAPP_URL ? PORTFOLIO_WHATSAPP_URL : "";
  const suffix = [contact, required].filter(Boolean).join("\n");
  const withoutRequired = text.split(required).join("").split(contact || "\u0000").join("").trim();
  const separator = withoutRequired ? "\n\n" : "";
  const available = limit - suffix.length - separator.length;
  if (available < 1) return suffix; // Never return a truncated, broken URL.
  const prefix = truncateWholeCharacters(withoutRequired, available);
  return `${prefix}${separator}${suffix}`;
}

export interface SocialLinkFacet {
  $type: "app.bsky.richtext.facet";
  index: { byteStart: number; byteEnd: number };
  features: [{ $type: "app.bsky.richtext.facet#link"; uri: string }];
}

/** Bluesky needs UTF-8 byte-range facets for URLs to render as tappable links. */
export function blueskyLinkFacets(text: string): SocialLinkFacet[] {
  const encoder = new TextEncoder();
  const facets: SocialLinkFacet[] = [];
  for (const match of text.matchAll(/https?:\/\/[^\s<>"']+/gi)) {
    const raw = match[0].replace(/[.,!?;:]+$/, "");
    if (!validHttpUrl(raw) || match.index == null) continue;
    const byteStart = encoder.encode(text.slice(0, match.index)).byteLength;
    const byteEnd = byteStart + encoder.encode(raw).byteLength;
    facets.push({
      $type: "app.bsky.richtext.facet",
      index: { byteStart, byteEnd },
      features: [{ $type: "app.bsky.richtext.facet#link", uri: raw }],
    });
  }
  return facets;
}

```

## Honest publishing and reports
Use official direct APIs first and Buffer GraphQL at https://api.buffer.com only as the
authorized fallback; no api.bufferapp.com REST or Make publishing. Buffer API keys remain
owner-internal; customer accounts use their own approved connections and scopes.
Include buffer_deliveries in reports alongside master_posts and sm_content_queue: count
sent + external_url + verified_at, dedupe identical public links, and show accepted/sending
as awaiting confirmation. Do not blindly retry uncertain deliveries. Suppress only a failed
attempt superseded by a confirmed send for the same source_post_id/channel_id.
Landscape video must not be sent as a YouTube Short. Validate actual media format, not an
export-quality request. Keep existing vertical/square Canva videos as fallback.

### src/lib/social-report-evidence.ts
```ts
export interface SocialReportRow {
  source: string; platform: string; status: string;
  url: string | null; at: string | null; error: string | null;
}
export interface BufferReportDelivery {
  service: string; status: string; external_url: string | null;
  verified_at: string | null; created_at: string; error: string | null;
  source_post_id: string | null; channel_id: string;
}

/** Accepted is pending, never published; superseded failed attempts aren't failures of a delivered target. */
export function mergeBufferReportEvidence(published: SocialReportRow[], failed: SocialReportRow[], rows: BufferReportDelivery[]) {
  const confirmed = rows.filter(row => row.status === "sent" && row.external_url && row.verified_at);
  const confirmedTargets = new Set(confirmed.map(row => `${row.source_post_id}:${row.channel_id}`));
  const urls = new Set(published.map(row => row.url).filter(Boolean));
  const additions = confirmed.filter(row => {
    if (urls.has(row.external_url)) return false;
    urls.add(row.external_url);
    return true;
  }).map(row => ({ source: "buffer", platform: row.service, status: "published", url: row.external_url, at: row.verified_at, error: null }));
  const failures = rows.filter(row => row.status === "failed" && !confirmedTargets.has(`${row.source_post_id}:${row.channel_id}`))
    .map(row => ({ source: "buffer", platform: row.service, status: "failed", url: null, at: row.created_at, error: row.error }));
  return { published: [...published, ...additions], failed: [...failed, ...failures], pending: rows.filter(row => row.status === "accepted" || row.status === "sending").length };
}
```

## Listing proof and Sheets
Keep source facts, sanitize every field, mask advertiser name/phone, retain originals only
in the owner registry/Sheet, and preserve the unique ad_uid. Financial services remain
unpriced Services, never hospital/property Products. Report public URL, section, unique
reference, live readback time and Sheet synchronization independently in the group dashboard.
No URL, timestamp or Sheet evidence = unverified. Never resend an accepted listing merely
to get a missing receipt. Failures route through existing bounded recovery and signed receipts.

### src/lib/group-publication-evidence.ts
```ts
import { groupPublicationVerified } from "./wa-group-automation";
export function groupPublicationEvidence(payload: unknown, sheets: Map<string, string | null>) {
  const value = payload && typeof payload === "object" ? payload as { envelope?: { ad_uid?: string | null; section?: string }; listing_url?: string; live_verified_at?: string } : null;
  const reference = value?.envelope?.ad_uid ?? null;
  const url = typeof value?.listing_url === "string" && /^https:\/\//.test(value.listing_url) ? value.listing_url : null;
  return { reference, section: value?.envelope?.section ?? null, url, liveVerified: Boolean(url && reference && groupPublicationVerified(value)), sheetVerified: Boolean(reference && sheets.get(reference)) };
}
```

## Shared media and additive GrowthOS
Preserve the approved shared Drive library, existing nine-page Canva rotation and draw
priority. Owner references DAHcGg31QmM, DAHcGkLd7qI and DAHcGkayIjI are accessible landscape
designs; export and inspect them, archive originals, and use only verified formats/durations.
Target ~15s, hard maximum 50s in catalogue, upload validation and reuse. Derive duration from
MP4 bytes, not caller metadata. Do not use another tenant's private media or relabel products.
Reuse webhook_inbox, existing tenant CRM/conversations, per-user connector clients, consent,
billing/entitlements and queues before introducing any new GrowthOS structures. New provider
inbox actions stay disabled until official permissions and signed callback readback exist.
Buffer group posting, LinkedIn partner group access, provider approval and new pricing cannot
be invented. No customer media migration, database cutover or subscription changes without
separate verified evidence and a rollback plan.

## Native WhatsApp scheduling
Use the existing wa_bulk_campaigns started_at as its requested start (UTC); validate future
input, keep the existing tested/approved/consented launch guards, and process only due rows.
Manual processor calls and fallback scans must also check the due time. Do not call Make
or add a second polling schedule. Keep the Utility-policy hold; scheduling never licenses
a promotion or proves a message delivered.

---
## Carried forward from v99

This contract takes precedence over conflicting historical text below. Reuse the existing
connector continuity vault, signed sync, encrypted provider vault and one 24-hour fleet release.
Do not create another scheduler, copy secret values, or expose owner setup to customers.

## Restore the transfer popup everywhere

Mount ReconnectAllLauncher inside the ADMIN authenticated shell on every portal, not only on a
settings page. After workspace transfer or any later drift, automatically open it whenever a
required OWNER workspace connector is missing or fails live identity verification. A close is
session-scoped to the current missing-slot signature; new or changed missing slots reopen it.
Never replace the modal with a passive badge. The dashboard remains usable behind the dialog.

Include Gmail, Drive and Search Console slot 1 AND slot 2, both distinct LinkedIn slots, Google
Sheets, Bing Webmaster Tools, Canva, Cloudflare, Semrush, Apify, Zoho CRM and the owner GitHub
connection. Preserve the permanent account identities already recorded in the slot map. Never
infer identity from a connection label: verify Gmail profile, Drive about, Search Console
properties or LinkedIn member identity. A repeated first account never satisfies slot 2.

Keep Buffer and other raw API keys in their existing encrypted secure-vault forms. Do not put
runtime secrets in the OAuth launcher or query strings. Existing authorized connections are
reused automatically where the platform permits; no agent may click through provider consent.
Customer social sign-in and optional customer Google/LinkedIn data consent remain separate and
must never display this owner-only launcher or receive owner credentials.

Run the existing local restore_connector_continuity path after transfer, backfill every missing
metadata binding, verify signed heartbeat inventory and queue one consolidated republish. A
metadata binding is not a live connection. Keep missing consent open until provider readback.
Return signed v99 adoption plus same-host live proof; a version marker alone is not completion.

## Compiled launcher policy
```ts
export interface ConnectorLauncherReadiness {
  key: string;
  ready: boolean;
  missingRequired: string[];
  identityIssue: string | null;
  reconnectRequired?: string[];
}

export interface ConnectorLauncherRequirement {
  key: string;
  label: string;
  mode: string;
  requiredEnv: string[];
}

export interface MissingOwnerConnectorSlot {
  envVar: string;
  label: string;
  account: string;
}

const SLOT_LABELS: Record<string, { label: string; account: string }> = {
  GOOGLE_MAIL_API_KEY: { label: "Gmail · slot 1", account: "vivekearthz@gmail.com or vivekimtg@gmail.com (either order)" },
  GOOGLE_MAIL_API_KEY_1: { label: "Gmail · slot 2", account: "the other of vivekearthz@gmail.com / vivekimtg@gmail.com" },
  GOOGLE_DRIVE_API_KEY: { label: "Google Drive · slot 1", account: "vivekearthz@gmail.com or vivekimtg@gmail.com (either order)" },
  GOOGLE_DRIVE_API_KEY_1: { label: "Google Drive · slot 2", account: "the other of vivekearthz@gmail.com / vivekimtg@gmail.com" },
  GOOGLE_SEARCH_CONSOLE_API_KEY: { label: "Search Console · slot 1", account: "vivekearthz@gmail.com or vivekimtg@gmail.com (either order)" },
  GOOGLE_SEARCH_CONSOLE_API_KEY_1: { label: "Search Console · slot 2", account: "the other of vivekearthz@gmail.com / vivekimtg@gmail.com" },
  GOOGLE_SHEETS_API_KEY: { label: "Google Sheets", account: "owner-authorized Google account" },
  LINKEDIN_API_KEY: { label: "LinkedIn · slot 1", account: "Vivek (vivekimtg@gmail.com) or Dipika (dipikalucknow@gmail.com), either order" },
  LINKEDIN_API_KEY_1: { label: "LinkedIn · slot 2", account: "the other of Vivek (vivekimtg@gmail.com) / Dipika (dipikalucknow@gmail.com)" },
  BING_WEBMASTER_TOOLS_API_KEY: { label: "Bing Webmaster Tools", account: "owner-authorized Bing account" },
  UDC_CANVA_API_KEY: { label: "Canva", account: "owner-authorized Canva account" },
  CLOUDFLARE_API_KEY: { label: "Cloudflare", account: "vivekearthz@gmail.com" },
  SEMRUSH_API_KEY: { label: "Semrush", account: "owner-authorized Semrush account" },
  APIFY_API_KEY: { label: "Apify", account: "owner-authorized Apify account" },
  ZOHO_CRM_API_KEY: { label: "Zoho CRM", account: "owner Zoho organization" },
  GITHUB_API_KEY: { label: "GitHub", account: "vivekearthz / Innovexsis" },
  GITHUB_PATCH_TOKEN: { label: "GitHub fallback token", account: "vivekearthz / Innovexsis" },
};

function fallbackLabel(envVar: string, requirement: ConnectorLauncherRequirement): string {
  if (requirement.requiredEnv.length === 1) return requirement.label;
  const readable = envVar.replace(/_API_KEY(?:_\d+)?$/, "").replaceAll("_", " ").toLowerCase();
  return `${requirement.label} · ${readable}`;
}

/** Only owner workspace connectors open provider consent; runtime secrets stay in secure vault forms. */
export function collectMissingOwnerConnectorSlots(
  readiness: ConnectorLauncherReadiness[],
  requirements: ConnectorLauncherRequirement[],
): MissingOwnerConnectorSlot[] {
  const byKey = new Map(requirements.map((requirement) => [requirement.key, requirement]));
  const slots: MissingOwnerConnectorSlot[] = [];
  for (const status of readiness) {
    const requirement = byKey.get(status.key);
    if (!requirement || requirement.mode !== "workspace_connector") continue;
    const candidates = status.missingRequired.length > 0
      ? status.missingRequired
      : !status.ready && status.identityIssue
        ? status.reconnectRequired ?? requirement.requiredEnv
        : [];
    for (const envVar of candidates) {
      const known = SLOT_LABELS[envVar];
      slots.push({
        envVar,
        label: known?.label ?? fallbackLabel(envVar, requirement),
        account: known?.account ?? "owner-authorized account",
      });
    }
  }
  return [...new Map(slots.map((slot) => [slot.envVar, slot])).values()];
}

export function connectorLauncherSignature(slots: MissingOwnerConnectorSlot[]): string {
  return slots.map((slot) => slot.envVar).sort().join("|");
}

export function shouldAutoOpenConnectorLauncher(
  isAdmin: boolean,
  signature: string,
  dismissedSignature: string | null,
  sessionReady: boolean,
): boolean {
  return isAdmin && sessionReady && signature.length > 0 && dismissedSignature !== signature;
}

```

## Compiled admin launcher
```tsx
import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { AlertTriangle, ExternalLink, X, Zap } from "lucide-react";
import { getContinuityOverview } from "@/lib/continuity.functions";
import {
  collectMissingOwnerConnectorSlots,
  connectorLauncherSignature,
  type MissingOwnerConnectorSlot,
} from "@/lib/connector-launcher-policy";
import { useRole } from "@/hooks/use-role";
import { Button } from "@/components/ui/button";

const CONNECTORS_URL = "https://lovable.dev/dashboard?connectors";
const DISMISS_KEY = "owner-connector-launcher-dismissed";

/** Admin-only workspace recovery. Customer OAuth remains in the customer Connections page. */
export function ReconnectAllLauncher({ forceOpen = false }: { forceOpen?: boolean }) {
  const { isAdmin } = useRole();
  const getFn = useServerFn(getContinuityOverview);
  const [open, setOpen] = useState(forceOpen);

  const q = useQuery({
    queryKey: ["continuity-overview", "reconnect-launcher"],
    queryFn: () => getFn({}),
    enabled: isAdmin,
    refetchInterval: 60_000,
  });

  const missing = useMemo(() => q.data
    ? collectMissingOwnerConnectorSlots(q.data.masterReadiness, q.data.vault)
    : [], [q.data]);
  const signature = useMemo(() => connectorLauncherSignature(missing), [missing]);

  useEffect(() => {
    if (forceOpen && isAdmin) setOpen(true);
  }, [forceOpen, isAdmin]);

  if (!isAdmin || missing.length === 0) return null;

  const close = () => {
    setOpen(false);
    try {
      sessionStorage.setItem(DISMISS_KEY, signature);
    } catch { /* storage can be unavailable */ }
  };

  return (
    <>
      {!open && (
        <div className="mx-4 my-2 rounded-lg border border-chart-4/40 bg-card px-4 py-3">
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-chart-4" />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold">{missing.length} Command Center connection{missing.length === 1 ? "" : "s"} need attention</p>
              <p className="mt-1 text-xs text-muted-foreground">Command Center only. Other portals retain their own provider connections.</p>
              <Button size="sm" onClick={() => setOpen(true)} className="mt-2">
                <Zap className="h-3.5 w-3.5" />Review setup
              </Button>
            </div>
          </div>
        </div>
      )}
      {open && <ReconnectModal missing={missing} onClose={close} />}
    </>
  );
}

function ReconnectModal({ missing, onClose }: { missing: MissingOwnerConnectorSlot[]; onClose: () => void }) {
  const [launched, setLaunched] = useState(false);
  const launch = () => {
    window.open(CONNECTORS_URL, "_blank", "noopener,noreferrer");
    setLaunched(true);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 p-4 backdrop-blur-sm" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-labelledby="connector-recovery-title" onClick={(event) => event.stopPropagation()} className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-border bg-card shadow-2xl">
        <header className="sticky top-0 z-10 flex items-center justify-between border-b border-border bg-card px-5 py-4">
          <div className="flex items-center gap-2"><Zap className="h-5 w-5 text-primary" /><h2 id="connector-recovery-title" className="text-base font-semibold">Workspace connector recovery</h2></div>
          <button onClick={onClose} className="text-muted-foreground hover:text-foreground" aria-label="Close connector recovery"><X className="h-4 w-4" /></button>
        </header>
        <div className="space-y-4 px-5 py-4">
          <p className="text-sm text-muted-foreground">Command Center is missing owner connections or live identity proof. This setup does not connect or disconnect other portals. Each portal keeps its own provider authorization; only non-secret guidance, metadata and approved resources are shared. Provider consent is never bypassed.</p>
          <button onClick={launch} className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground">
            <ExternalLink className="h-4 w-4" />{launched ? "Reopen connections" : "Open connections"}
          </button>
          <ul className="divide-y divide-border rounded-md border border-border">
            {missing.map((slot, index) => (
              <li key={slot.envVar} className="flex items-center gap-3 px-4 py-3">
                <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-chart-4/20 text-xs font-semibold text-chart-4">{index + 1}</span>
                <div className="min-w-0 flex-1"><p className="text-sm font-medium">{slot.label}</p><p className="text-xs text-muted-foreground">Use {slot.account}</p><p className="mt-0.5 font-mono text-[10px] text-muted-foreground">{slot.envVar}</p></div>
                <span className="text-xs text-chart-4">pending</span>
              </li>
            ))}
          </ul>
          <p className="text-xs text-muted-foreground">Slot 2 requires the named different account. Customer sign-in and customer Search Console consent are separate and never use these owner connections.</p>
          <button onClick={onClose} className="w-full rounded-md border border-border px-4 py-2 text-sm">Back to dashboard</button>
        </div>
      </div>
    </div>
  );
}

```

If a portal lacks getContinuityOverview, implement the equivalent ADMIN-only server function
against its local connector_continuity_vault and live runtime presence/identity checks. Return
no secret values. Customers and anonymous callers must be rejected. Reuse existing role guards.

---
## Carried forward from v98

This contract takes precedence over historical carried-forward text. Reuse the existing
specialist-first, shared-output-first and single 24-hour fleet release policies. No new
polling, paid runners, billing changes, public-repository conversions or owner-token copying.

Research and engineering review use ranked external free specialists; validate their feedback
against official documentation and live evidence before implementation. Two independent
reviews used NVIDIA and Groq for this recovery. A model answer is advice, never provider approval.

Keep GitHub safety checks enabled. Billing refusal cannot be repaired by repeated dispatches,
turning off gates, increasing spend without approval or claiming a zero budget unlocks runners.
Report provider-side billing gates once through the existing consolidated owner action list.

For applicable portal-local repairs, use these forward-only safeguards:
- A queued delivery must still match the current active signed portal, repository and branch;
  skip retired, independently monitored, ambiguous and remapped targets. Atomic claims enforce
  the same exclusions and never reclaim awaiting-ack or completed work.
- Delivery readback checks the exact compiled body, not merely a pasted version/checksum marker.
- Public completion requires signed adoption AND same-host live proof from that portal.
  Public not_required flags, unknown visibility, HTTP 200 or accepted background requests are
  not completion. Every dashboard, compliance report and repair orchestrator uses the same rule.
- Broadcast commands retain independent portal-scoped immutable terminal receipts in the
  existing command store. The first recipient must not settle the shared command for everyone.
  Filter each portal's completed broadcast receipts on both bootstrap and instructions pulls.
- Replays leave settled command results, payments, sent messages, contacts and completed updates
  untouched. Only still-queued briefs may be refreshed; dispatched briefs remain unchanged.
- Private cron-command snapshots and bulk contact imports are trusted-server-only. Check the
  originating portal's own equivalent signatures before applying the SQL below; never assume
  a master schema exists in another portal. Preserve unrelated privileges and schedules.

Run negative access, replay, independent-receipt, stale-queue and completion tests locally.
Return signed v98 adoption and public same-host live proof. Do not certify other portals from
Command Center tests. Existing owner payment/inbox, OAuth, sender and backup gates stay explicit.

## Compiled shared proof implementation
```ts
import { hasPublicationProof } from "./portal-weekly-proof";

/** A signed portal receipt must match the registered host and this rollout. */
export function hasMatchingPublicationProof(
  result: unknown,
  expectedUrl: string | null | undefined,
  dispatchedAt: string | null | undefined,
  now = new Date(),
  expectedPortalKey?: string,
): boolean {
  if (!hasPublicationProof(result) || !expectedUrl || !dispatchedAt) return false;
  const row = result as Record<string, unknown>;
  if (expectedPortalKey && row['acked_by'] !== expectedPortalKey) return false;
  const verifiedAt = Date.parse(String(row.verified_at));
  const dispatched = Date.parse(dispatchedAt);
  if (!Number.isFinite(verifiedAt) || !Number.isFinite(dispatched) || verifiedAt < dispatched || verifiedAt > now.getTime() + 5 * 60_000) return false;
  try {
    const actual = new URL(String(row.live_url));
    const expected = new URL(expectedUrl);
    return actual.protocol === "https:" && actual.hostname.toLowerCase() === expected.hostname.toLowerCase();
  } catch {
    return false;
  }
}

/** Initial delivery gets a quick check; missing adoption then backs off to four daily checks. */
export function fleetConfirmationDelayMs(previousStatus: string | null | undefined): number {
  return previousStatus === "awaiting_ack" ? 6 * 60 * 60_000 : 15 * 60_000;
}

/** Owner rule: a push counts as done only after delivery, signed ack and (public) live proof. */
export const PUSH_PROOF_DEADLINE_HOURS = 24;

export type PushProofStage =
  | "not_sent"
  | "delivery_failed"
  | "awaiting_ack"
  | "awaiting_live_proof"
  | "complete";

export interface PushProofRow {
  status: string | null;
  publication_status: string | null;
  is_public: boolean | null;
  created_at: string | null;
  last_error?: string | null;
  publication_error?: string | null;
}

export interface PushProofResult {
  stage: PushProofStage;
  hoursOpen: number | null;
  overdue: boolean;
  detail: string;
}

/** Completion always includes signed adoption; only explicitly private rows may skip public proof. */
export function isFleetUpdateComplete(row: Pick<PushProofRow, "status" | "publication_status" | "is_public">): boolean {
  if (row.status !== "verified") return false;
  if (row.is_public === true) return row.publication_status === "verified";
  return row.is_public === false && ["verified", "not_required"].includes(row.publication_status ?? "");
}

/** A successful request is not proof that the underlying maintenance succeeded. */
export function maintenanceFailure(result: unknown): string | null {
  if (!result || typeof result !== "object" || Array.isArray(result)) return null;
  const row = result as Record<string, unknown>;
  if (row['ok'] !== false) return null;
  return typeof row['error'] === "string" ? row['error'] : "Maintenance reported incomplete evidence";
}

export function classifyPushProof(
  row: PushProofRow | null | undefined,
  version: string,
  now = new Date(),
  deadlineHours = PUSH_PROOF_DEADLINE_HOURS,
): PushProofResult {
  if (!row) return { stage: "not_sent", hoursOpen: null, overdue: false, detail: `${version} has not been sent to this portal` };
  const started = Date.parse(String(row.created_at));
  const hoursOpen = Number.isFinite(started) ? Math.max(0, Math.floor((now.getTime() - started) / 3_600_000)) : null;
  const late = hoursOpen != null && hoursOpen >= deadlineHours;
  const acked = row.status === "verified";
  if (isFleetUpdateComplete(row)) return { stage: "complete", hoursOpen, overdue: false, detail: row.is_public === true ? `${version} confirmed and live` : `${version} installed privately` };
  if (acked) return { stage: "awaiting_live_proof", hoursOpen, overdue: late, detail: `Portal confirmed ${version} but has not republished with live proof${row.publication_error ? ` (${row.publication_error})` : ""}` };
  if (row.status === "failed") return { stage: "delivery_failed", hoursOpen, overdue: late, detail: `Sending ${version} failed${row.last_error ? `: ${row.last_error}` : ""}; retrying automatically` };
  return { stage: "awaiting_ack", hoursOpen, overdue: late, detail: `${version} was sent but the portal has not confirmed receiving it` };
}

```

## Compiled independent command receipt implementation
```ts
type AdminClient = { from: (table: string) => any };
type Command = { id: string; portal_key: string | null; command: string; args: unknown; status: string; expires_at: string | null };
export const SETTLED_COMMAND_STATUSES = ["acked", "failed", "expired", "completed"];

/** Each portal owns its broadcast receipt. Neither replay nor a second portal rewrites settled work. */
export async function recordPortalCommandReceipt(admin: AdminClient, command: Command, portalKey: string, status: "acked" | "failed", result: Record<string, unknown>) {
  const findReceipt = async () => {
    const { data, error } = await admin.from("portal_commands").select("id,status")
      .eq("portal_key", portalKey).contains("args", { broadcast_command_id: command.id })
      .in("status", ["acked", "failed"]).maybeSingle();
    if (error) throw new Error(error.message);
    return data as { id: string; status: string } | null;
  };
  if (command.portal_key === null) {
    const previous = await findReceipt();
    if (previous) return { status: previous.status, recorded: false };
    const args = command.args && typeof command.args === "object" && !Array.isArray(command.args) ? command.args as Record<string, unknown> : {};
    const { error } = await admin.from("portal_commands").insert({
      portal_key: portalKey, command: command.command,
      args: { ...args, broadcast_command_id: command.id }, status, result,
      acked_at: new Date().toISOString(), expires_at: command.expires_at,
    });
    if (error?.code === "23505") {
      const previous = await findReceipt();
      if (!previous) throw new Error("Concurrent receipt could not be read back");
      return { status: previous.status, recorded: false };
    }
    if (error) throw new Error(error.message);
    return { status, recorded: true };
  }
  if (command.portal_key !== portalKey) throw new Error("Command belongs to another portal");
  if (SETTLED_COMMAND_STATUSES.includes(command.status)) return { status: command.status, recorded: false };
  const { data, error } = await admin.from("portal_commands")
    .update({ status, result, acked_at: new Date().toISOString() }).eq("id", command.id)
    .in("status", ["pending", "dispatched"]).select("status").maybeSingle();
  if (error) throw new Error(error.message);
  if (data) return { status: data.status as string, recorded: true };
  const { data: settled, error: readError } = await admin.from("portal_commands").select("status").eq("id", command.id).maybeSingle();
  if (readError || !settled) throw new Error(readError?.message ?? "Settled command could not be read back");
  return { status: settled.status as string, recorded: false };
}
```

## Applicable master-equivalent database safeguards
```sql
REVOKE ALL ON FUNCTION public.cron_job_commands_snapshot(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cron_job_commands_snapshot(integer) TO service_role;
REVOKE ALL ON FUNCTION public.admin_bulk_import_broadcast_contacts(jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_bulk_import_broadcast_contacts(jsonb) TO service_role;

CREATE OR REPLACE FUNCTION public.claim_fleet_policy_update(p_id UUID, p_lease_token UUID, p_lease_seconds INTEGER DEFAULT 600)
RETURNS public.fleet_policy_updates LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE claimed public.fleet_policy_updates;
BEGIN
 UPDATE public.fleet_policy_updates u SET status='leased',lease_token=p_lease_token,
 lease_expires_at=now()+make_interval(secs=>LEAST(GREATEST(p_lease_seconds,60),1800)),
 attempt_count=u.attempt_count+1,updated_at=now()
 WHERE u.id=p_id AND u.completed_at IS NULL AND u.next_attempt_at<=now()
 AND ((u.status IN ('pending','failed') AND u.attempt_count<8) OR (u.status='leased' AND u.lease_expires_at<now()))
 AND EXISTS (SELECT 1 FROM public.portal_registry r WHERE r.portal_key=u.portal_key AND r.active=true
 AND COALESCE(r.is_master,false)=false AND COALESCE(r.access_mode,'')<>'monitor_only'
 AND COALESCE(r.sync_status,'') NOT IN ('retired','independent_monitor_only') AND r.last_heartbeat_at IS NOT NULL
 AND lower(r.github_repo)=lower(u.repo) AND COALESCE(NULLIF(r.github_default_branch,''),'main')=u.branch
 AND lower(r.github_repo) NOT IN ('innovexsis/my-secret-automagic','vivekearthz/my-secret-automagic','vivekearthz/my-secret-automagic-0ad5a80b')
 AND (SELECT count(*) FROM public.portal_registry peers WHERE peers.active=true AND COALESCE(peers.is_master,false)=false AND lower(peers.github_repo)=lower(r.github_repo))=1)
 RETURNING u.* INTO claimed;
 RETURN claimed;
END; $$;
REVOKE ALL ON FUNCTION public.claim_fleet_policy_update(UUID,UUID,INTEGER) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.claim_fleet_policy_update(UUID,UUID,INTEGER) TO service_role;

CREATE OR REPLACE FUNCTION public.claim_fleet_policy_confirmation(p_id UUID,p_lease_token UUID,p_lease_seconds INTEGER DEFAULT 300)
RETURNS public.fleet_policy_updates LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE claimed public.fleet_policy_updates;
BEGIN
 UPDATE public.fleet_policy_updates u SET confirmation_lease_token=p_lease_token,
 confirmation_lease_expires_at=now()+make_interval(secs=>LEAST(GREATEST(p_lease_seconds,60),1800)),
 confirmation_attempt_count=u.confirmation_attempt_count+1,updated_at=now()
 WHERE u.id=p_id AND u.completed_at IS NULL AND u.next_attempt_at<=now() AND u.status='verified'
 AND u.is_public=true AND u.publication_status IN ('pending','failed')
 AND (u.confirmation_lease_expires_at IS NULL OR u.confirmation_lease_expires_at<now())
 AND EXISTS(SELECT 1 FROM public.portal_registry r WHERE r.portal_key=u.portal_key AND r.active=true
 AND COALESCE(r.is_master,false)=false AND COALESCE(r.access_mode,'')<>'monitor_only'
 AND COALESCE(r.sync_status,'') NOT IN ('retired','independent_monitor_only') AND r.last_heartbeat_at IS NOT NULL
 AND r.public_visibility='public' AND r.patch_version=u.target_version AND r.patch_status='verified')
 RETURNING u.* INTO claimed;
 RETURN claimed;
END; $$;
REVOKE ALL ON FUNCTION public.claim_fleet_policy_confirmation(UUID,UUID,INTEGER) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.claim_fleet_policy_confirmation(UUID,UUID,INTEGER) TO service_role;

CREATE UNIQUE INDEX IF NOT EXISTS portal_broadcast_receipt_unique_idx ON public.portal_commands(portal_key,(args->>'broadcast_command_id')) WHERE args ? 'broadcast_command_id' AND status IN ('acked','failed');

DO $$ BEGIN
 IF has_function_privilege('anon','public.cron_job_commands_snapshot(integer)','EXECUTE') OR has_function_privilege('authenticated','public.cron_job_commands_snapshot(integer)','EXECUTE') THEN RAISE EXCEPTION 'Private command snapshot remains exposed'; END IF;
 IF has_function_privilege('anon','public.admin_bulk_import_broadcast_contacts(jsonb)','EXECUTE') OR has_function_privilege('authenticated','public.admin_bulk_import_broadcast_contacts(jsonb)','EXECUTE') THEN RAISE EXCEPTION 'Bulk contact import remains exposed'; END IF;
 IF NOT has_function_privilege('service_role','public.cron_job_commands_snapshot(integer)','EXECUTE') OR NOT has_function_privilege('service_role','public.admin_bulk_import_broadcast_contacts(jsonb)','EXECUTE') THEN RAISE EXCEPTION 'Trusted server operations lost access'; END IF;
END $$;
```

---
## Carried forward from v97

This contract takes precedence over conflicting historical text carried below. Reuse existing
recovery and one 24-hour fleet release. Do not create duplicate schedules or change portal brands.

## One root cause, one reusable fix

Group GitHub checks/update delivery, backup/restore evidence, payment/inbox proof, customer
sign-in/data connections, second owner slots, password safety and central WhatsApp receipts
in the existing fleet issue board and signed heartbeat. Implement each applicable local repair
once, run negative tests, publish and acknowledge the exact compiled version with live proof.
Received plans or a version marker never count as adopted executable code.
Every fleet-status query that evaluates enrollment must select last_heartbeat_at alongside
the portal identity; omitted evidence must not create false "no signed heartbeat" blockers.
Use the same evidence fields in dashboard planning and actual release planning.

## GitHub safety and updates

Read workflow source and current Actions state before enabling disabled checks. Enable safe CI,
not arbitrary scripts. Never disable a failing safety check merely to make the dashboard green.
GitHub billing refusals need the account owner; repeated runs cannot fix billing. Custom portal
guards and golden files must not be overwritten. Monitor-only remains portal-specific; an old
global monitor-only assumption must not block an eligible owner-managed portal's local adoption.
Use the existing normal-merge recovery gate, exact-head successful CI and approved review.

## Backup and real transaction evidence

A manifest snapshot or empty secondary database is not a data backup. Require an approved
owner-controlled destination before copying private data. Restore only into an isolated test
destination, compare row counts/checksums and test tenant denial; never restore over production.
The owner delegated selection to Command Center: use the existing owner-paid database account
and its private encrypted backup storage, consistent with DATA-CONTINUITY-POLICY.md. Reuse the
current mirror target; do not buy another service, use the public media folder, or change the
active database. An isolated non-production restore target must be verified before the test.
A real ₹1 payment requires the owner's normal checkout, verified capture, entitlement readback,
signed callback and the corresponding receipt read from the intended inbox. No simulated
payment, unrelated message or generic mailbox profile can satisfy this evidence.

## Sign-in and second accounts

Require password-leak protection on each portal's ACTIVE auth backend; do not replace auth
systems or revoke working sessions. Command Center's setting was enabled on 24 November 2026;
that does not prove an independent portal's setting. Google app sign-in and customer
Google Search Console/LinkedIn data connections are separate capabilities. LinkedIn is not
a built-in hosted-auth sign-in provider; do not invent one or confuse a data client with login.
Reuse existing authorized clients/owner connections, link locally, verify actual identities and
never copy customer tokens or ask for a replacement key merely because a portal cannot see it.
The gateway data-connector callback remains
https://connector-gateway.lovable.dev/api/v1/app-users/oauth2/callback.

## Central WhatsApp and shared media

Fetch CENTRAL-WHATSAPP-SENDING.md with a fresh signed POST to
https://command.innovexsis.com/api/public/portal/documentation using portal_key, signed_at,
request_id and document=CENTRAL-WHATSAPP-SENDING.md. Save the returned exact Markdown locally.
This removes dependence on an unpublished /docs page. Use the existing signed central sender
and receipt hub. Emovur portals must NOT request a separate Meta app secret; a genuine direct
Meta integration may require its own secret, retained only in the originating secure vault.
Never distribute provider secrets as shared configuration. Preserve idempotency, consent,
approved legitimate templates and callback readback before reporting delivery.
Search the shared catalogue for exact Innedge Flow/product media first; upload valid new media
through the signed shared service with automatic safety inspection. Do not borrow another brand.

## Current central sender setup

notify.commandcentral.innovexsis.com is configured and verifying DNS, not verified for sending.
Resolve actual sender approval live; never freeze a pending/ready status in an adopted policy.
Authentication email, central sending and recipient inbox arrival remain separate evidence.

## Acceptance

Report each category separately with checked_at, proof and the exact external action if needed.
Return signed v97 adoption and public same-host live proof. Missing credentials, provider
approval, billing, owner checkout/sign-in or backup location stay open in ONE owner action list.

## Compiled evidence policy

```ts
export const FLEET_REMEDIATION_POLICY = {
  version: 1,
  mode: "root_cause_once_scoped_portal_adoption",
  routineReleaseHours: 24,
  guideEndpoint: "https://command.innovexsis.com/api/public/portal/documentation",
  continuityEndpoint: "https://command.innovexsis.com/api/public/portal/continuity-record",
  passwordLeakProtection: { required: true, scope: "active_auth_backend", changesExistingSessions: false },
  github: {
    inspectBeforeEnable: true,
    disableFailingSafetyChecks: false,
    bypassBillingOrRequiredChecks: false,
    overwriteCustomPortalGuards: false,
    recoveryBranches: "lovable-sync*",
  },
  backups: {
    approvedDestinationRequired: true,
    preferredDestination: "existing_owner_paid_database_private_backup_storage",
    restoreDestination: "isolated_non_production_database",
    privateEncryptedExportRequired: true,
    restoreIntoProduction: false,
    emptyDatabaseIsBackupProof: false,
  },
  payments: { testAmountPaise: 100, ownerCheckoutRequired: true, captureAndInboxReadbackRequired: true },
  customerAuth: { signInSeparateFromDataConnectors: true, copyOwnerTokens: false, realApplicantReadbackRequired: true },
  whatsapp: { copyMasterProviderSecrets: false, requestMetaSecretForEmovur: false, signedReceiptReadbackRequired: true },
  adoption: { signedExactVersionRequired: true, publicSameHostProofRequired: true, receivedIsAdopted: false },
} as const;

export type FleetRemediationEvidence = {
  portalActive: boolean;
  monitorOnly: boolean;
  signedVersion: number | null;
  targetVersion: number;
  publicPortal: boolean;
  sameHostLiveProof: boolean;
  providerApprovalRequired: boolean;
  providerApprovalVerified: boolean;
};

/** Evidence evaluation only: never authorizes a provider action or a remote write. */
export function fleetRemediationState(evidence: FleetRemediationEvidence) {
  if (!evidence.portalActive || evidence.monitorOnly) return "observe_only";
  if (evidence.providerApprovalRequired && !evidence.providerApprovalVerified) return "provider_action_required";
  if (evidence.signedVersion !== evidence.targetVersion) return "awaiting_signed_adoption";
  if (evidence.publicPortal && !evidence.sameHostLiveProof) return "awaiting_live_proof";
  return "verified";
}
```

---
## Carried forward from v96

Carry forward v95. Install through the existing specialist task and consolidated 24-hour
fleet release, run tests, republish and return signed v96 adoption plus same-host live proof.
Delivery, a reachable webpage, repository commit or agent acceptance is not adoption.

## 1. Search the shared output library before creating anything

Before research, analysis, datasets, content, templates, code, designs, media, campaigns,
workflows or policies, call the signed shared-output search action. Reuse a suitable result.
If none exists, create once and contribute the non-sensitive result with provenance, version,
metadata and checksum. Exact duplicate content returns the canonical entry; read it back and
verify the returned payload checksum. Approved Drive media remains in the same search results
and its bytes still use the signed media-file service.

Every active portal may search, list, read, contribute and pull back through this scoped
capability. Never contribute credentials, secrets, private customer data, tenant-confidential
material or unverified personal data. Never open direct cross-project database writes or delete
similar originals automatically. Report search/contribute/readback evidence in the heartbeat.

## 2. Enrollment and verification are different states

Email Google Buddy (https://email-google-buddy.lovable.app) is registered as portal_key
email-google-buddy. Its live site currently has no sync agent, no mapped repository and no
signed heartbeat. Install the normal portal sync agent locally, obtain its derived key only
through the masked Config Propagation control, and save it in that portal's own secure form as
MASTER_SYNC_SECRET. Never paste the key into chat or another project's configuration.

For every portal, an unsigned HTTP 200 or {ok:true} is reachability only. Verified sync requires
an active registry row, accepted HMAC identity and fresh signed heartbeat. Conflicting
portal_key/portalKey/product aliases are rejected. Applied config also needs version readback;
republish and live proof remain separate.

## 3. Central sender, sign-in mail and customer connections stay separate

No app sender domain is currently configured/approved in the workspace. Do not label
no-reply@innovexsis.com or notify.command2.innovexsis.com as ready. Native central sending stays
blocked until the sender domain is configured and provider/DNS approval is read back. Use only
an independently configured provider sender that provider actually authorizes; never retry an
unapproved native domain. Sign-in confirmation mail has its own auth setup and is not proof of
central campaign/transactional sender approval.

Customer Google Search Console and LinkedIn connections are per-user, per-portal setup. Link
the portal's own App User Connector client, preserve tenant scoping and use callback
https://connector-gateway.lovable.dev/api/v1/app-users/oauth2/callback. Never copy customer
tokens, owner/workspace connections or connection handles into another portal.

## 4. Owner-approved Terms and Privacy

The owner approved the current Terms and Privacy wording on 2026-11-24 for fleet-wide use.
Use the exact canonical wording and versions below, preserve product-specific notices, and do
not describe owner approval as independent legal advice. Future wording changes need a new
version, redistribution, republish and live readback.

## 5. Acceptance evidence

Test reuse-first search, exact duplicate dedupe, byte-identical readback, sensitive-content
rejection, unsigned/inactive/expired rejection and conflicting-identity rejection. Test that an
unverified sender is blocked and auth mail is not misreported as central sender approval. Run
existing tests, publish, return signed v96 + same-host live proof and report shared_outputs,
signed_sync, sender_approval, customer_connectors and legal_content evidence separately.

## Compiled shared-output policy

```ts
export const SHARED_OUTPUT_TYPES = [
  "research", "analysis", "dataset", "content", "template", "code",
  "design", "media", "campaign", "workflow", "policy", "other",
] as const;

export const SHARED_OUTPUT_ENDPOINT = "https://command.innovexsis.com/api/public/portal/shared-outputs";

/** Secret-free, authoritative reuse-first contract delivered to every portal. */
export const SHARED_OUTPUT_LIBRARY_POLICY = {
  version: 1,
  library: "command-center-shared-outputs",
  endpoint: SHARED_OUTPUT_ENDPOINT,
  outputTypes: SHARED_OUTPUT_TYPES,
  access: {
    authentication: "X-Sync-Signature over raw JSON; active portal_registry identity; five-minute freshness",
    permissions: ["search", "list", "read", "contribute", "pull_back"],
    maxSerializedPayloadBytes: 200_000,
    directDatabaseCredentials: "never shared with portals",
  },
  rules: [
    "Before creating any reusable output, search this catalogue and reuse a suitable verified internal result first.",
    "If no suitable result exists, create it once and contribute the non-sensitive result with provenance, metadata and versioning.",
    "Every active signed portal can search, list, read, contribute and pull back shared outputs through this one contract.",
    "Exact duplicate content returns the canonical entry; provenance is retained and duplicate generation is unnecessary.",
    "Approved Drive media appears in the same search results; media bytes use the existing signed media-file service.",
    "Never contribute secrets, credentials, private customer data, tenant-confidential data or unverified personal data.",
    "Do not delete similar originals automatically; versions and provenance remain auditable.",
    "Delivery is not adoption: report signed search/contribute/readback evidence in the portal heartbeat.",
  ],
} as const;

```

## Compiled shared-output client — adapt the signer to the existing sync helper

```ts
import type { PortalMediaSigner } from "./portal-media-client.server";
import { SHARED_OUTPUT_ENDPOINT } from "./shared-output-policy";
import type { SharedOutputContributeInput } from "./shared-output";

const requestFields = () => ({ request_id: crypto.randomUUID(), issued_at: new Date().toISOString() });

async function callSharedOutput(masterBase: string, body: Record<string, unknown>, sign: PortalMediaSigner) {
  const raw = JSON.stringify(body);
  const endpoint = masterBase.replace(/\/$/, "") + "/api/public/portal/shared-outputs";
  const response = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Sync-Signature": await sign(raw) },
    body: raw,
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) {
    const message = (await response.text()).slice(0, 500);
    throw new Error(`Shared output request failed [${response.status}]: ${message}`);
  }
  return response.json();
}

export async function searchSharedOutputs(
  masterBase: string,
  product: string,
  sign: PortalMediaSigner,
  options: { query?: string; output_type?: string; tags?: string[]; limit?: number } = {},
) {
  return callSharedOutput(masterBase, {
    action: "search", product, ...requestFields(), query: options.query ?? "",
    ...(options.output_type ? { output_type: options.output_type } : {}),
    tags: options.tags ?? [], limit: options.limit ?? 10,
  }, sign);
}

/** Mandatory pre-generation lookup: a suitable returned result must be reused before new work is commissioned. */
export async function findReusableSharedOutput(masterBase: string, product: string, intent: string, sign: PortalMediaSigner) {
  const response = await searchSharedOutputs(masterBase, product, sign, { query: intent, limit: 5 }) as {
    results?: Array<Record<string, unknown>>;
  };
  return response.results?.[0] ?? null;
}

export async function readSharedOutput(masterBase: string, product: string, id: string, sign: PortalMediaSigner) {
  return callSharedOutput(masterBase, { action: "read", product, id, ...requestFields() }, sign);
}

export async function contributeSharedOutput(
  masterBase: string,
  product: string,
  input: Omit<SharedOutputContributeInput, "action" | "product" | "request_id" | "issued_at" | "contains_private_data" | "contains_secrets">,
  sign: PortalMediaSigner,
) {
  return callSharedOutput(masterBase, {
    ...input, action: "contribute", product, ...requestFields(),
    contains_private_data: false, contains_secrets: false,
  }, sign);
}

export { SHARED_OUTPUT_ENDPOINT };

```

## Compiled owner-approved legal-content policy

```ts
/** Canonical owner-approved legal wording; portals must not silently rewrite it. */
export const LEGAL_CONTENT_POLICY = {
  approval: "owner",
  ownerApprovedAt: "2026-11-24",
  independentLegalReview: false,
  sourceOfTruth: "https://command.innovexsis.com",
  documents: {
    terms: {
      version: "2026-11-23",
      canonicalUrl: "https://command.innovexsis.com/terms",
    },
    privacy: {
      version: "2026-11-23",
      canonicalUrl: "https://command.innovexsis.com/privacy",
    },
  },
  rules: [
    "Use the exact wording at the canonical URLs and retain product-specific notices.",
    "Record the distributed version and owner approval date; do not describe owner approval as independent legal advice.",
    "Republish after a canonical version change and report live readback; never silently rewrite the approved documents.",
  ],
} as const;

```

---
## Carried forward from v95

Carry forward v94. Install through the existing specialist task and consolidated 24-hour
fleet release, run tests, republish and return signed v95 adoption plus same-host live proof.
Receiving this file or committing a plan is not adoption.

## Urgent nonblocking administration — remove the duplicate policy wall

Retire the returning-user /accept-terms interstitial and every redirect to it. Public Terms,
Privacy, refund and shipping pages remain available, and every NEW registration still requires
separate Terms + Privacy checkboxes with durable acceptance records. Never auto-record consent
and never weaken signup consent; simply do not demand it a second time on every returning login.
This prevents avoidable access loops and wasted credits across every portal.

## Canonical library — reuse, never duplicate

- Root: 1wVzI05G4g9S3oM4k3ZnZ8-yIxr0fsj1D
- Images: 1oLzeVXcz_Gcf87HUyMhTDxXgRhycajLE
- Videos: 1tqE6LtDchAA35NqH0wG3htGDwxSIwgru
- Solo Gatekeeper originals: 16dhH-FHY3ye6Tt-3WjSC81L-wF_FNetT
- The authoritative catalogue is the newest root file tagged role=media-catalogue.
  Do not select a catalogue by filename or create another Drive root.

Every portal uses this same library for originals and pull-back. Existing portal folders or
working delivery URLs remain fallbacks; do not move/delete originals or rewrite settled sends.

## Signed read/write capability for every active portal

Command Center now provides these owner-controlled services; no Drive token is shared:
- POST /api/public/portal/media-catalog — list every approved catalogue asset.
- POST /api/public/portal/media-file — download one approved asset by exact fileId + SHA-256.
- POST /api/public/portal/media-upload — upload raw PNG/JPEG/WebP/MP4 bytes up to 20 MiB for automatic AI approval.

List/read bodies contain product, request_id, issued_at (and fileId + sha256 for reads), signed
as raw JSON with the portal's normal X-Sync-Signature. Requests expire after five minutes and
the portal must be active in portal_registry. Downloads return the original bytes, MIME and
X-Sha256; verify the checksum before staging or publishing.

Upload uses a raw-byte body. X-Portal-Media-Proof is base64url(JSON metadata), and
X-Sync-Signature signs that exact JSON metadata before encoding. Metadata contains product,
request_id, issued_at, mimeType and sha256, plus optional sourceUrl/durationSeconds. It never
contains approved:true. The digest must match the bytes. Replays deduplicate by content hash.
Every upload is automatically AI-inspected for safety and relevance, then approved and
catalogued without human review when it passes. Videos also need verified duration <=20s and
safe/relevant context. Unsafe, irrelevant, corrupt or unverifiable media stays out of campaigns;
transient provider failures may retry automatically, never bypass the inspector.

## Adoption requirements

1. Replace separate portal Drive/root creation with this canonical configuration and client.
2. List and pull approved media through these signed routes when no authorized local Drive
   connection exists. Existing owner Drive Editor accounts may continue direct read/write.
3. Keep exact-product/source selection and current working-media fallback. Catalogue access
   does not make another product's creative truthful for this portal.
4. Store references only, never media bytes, signed URLs or Drive/OAuth credentials in the DB.
5. Test unsigned/inactive/expired rejection, wrong-checksum rejection, automatic safe-media
   approval/readback, unsafe-upload exclusion, duplicate upload and Drive-failure fallback.
6. Report shared_media list/read/upload verification in the signed heartbeat, republish,
   then ACK v95. Never claim another portal is adopted from Command Center's own test.

## Compiled secret-free policy

```ts
export const SHARED_MEDIA_FOLDERS = {
  root: "1wVzI05G4g9S3oM4k3ZnZ8-yIxr0fsj1D",
  image: "1oLzeVXcz_Gcf87HUyMhTDxXgRhycajLE",
  video: "1tqE6LtDchAA35NqH0wG3htGDwxSIwgru",
  solo: "16dhH-FHY3ye6Tt-3WjSC81L-wF_FNetT",
} as const;

export const SHARED_MEDIA_ENDPOINTS = {
  catalogue: "https://command.innovexsis.com/api/public/portal/media-catalog",
  file: "https://command.innovexsis.com/api/public/portal/media-file",
  upload: "https://command.innovexsis.com/api/public/portal/media-upload",
} as const;

/** Secret-free contract delivered to every portal on bootstrap/instructions. */
export const SHARED_PORTAL_MEDIA_POLICY = {
  version: 1,
  library: "command-center-shared-drive",
  folders: SHARED_MEDIA_FOLDERS,
  endpoints: SHARED_MEDIA_ENDPOINTS,
  access: {
    authentication: "X-Sync-Signature over the raw JSON request; upload signs its metadata proof",
    portalRequirement: "active portal_registry identity",
    permissions: ["list_approved", "read_approved", "upload_automatic_ai_review"],
    maxBytes: 20 * 1024 * 1024,
    mimeTypes: ["image/png", "image/jpeg", "image/webp", "video/mp4"],
    directDriveCredentials: "never shared with portals",
  },
  rules: [
    "Reuse this one canonical Drive library; never create a separate portal media root.",
    "Every active signed portal may list and download every approved catalogue asset.",
    "Select media by the real product identity and source URL, never by filename alone.",
    "Uploads are raw bytes with a signed metadata proof and matching SHA-256.",
    "Valid uploads are approved automatically by AI safety/relevance inspection; unsafe or unverifiable media is never served.",
    "Keep existing working media as fallback; never delete Drive originals during migration.",
    "Store only references and audit metadata in the database, never media bytes or credentials.",
  ],
} as const;

```

## Compiled portal server client — adapt the signer to the existing sync helper

```ts
import { createHash } from "node:crypto";

export type PortalMediaSigner = (rawBody: string) => Promise<string>;
const jsonHeaders = { "Content-Type": "application/json" };
const endpoint = (base: string, path: string) => `${base.replace(/\/$/, "")}${path}`;
const requestFields = () => ({ request_id: crypto.randomUUID(), issued_at: new Date().toISOString() });

async function providerError(response: Response): Promise<never> {
  const body = (await response.text()).slice(0, 500);
  throw new Error(`Shared media request failed [${response.status}]: ${body}`);
}

export async function listPortalSharedMedia(
  masterBase: string,
  product: string,
  sign: PortalMediaSigner,
) {
  const body = JSON.stringify({ product, ...requestFields() });
  const response = await fetch(endpoint(masterBase, "/api/public/portal/media-catalog"), {
    method: "POST", headers: { ...jsonHeaders, "X-Sync-Signature": await sign(body) }, body,
  });
  if (!response.ok) return providerError(response);
  return response.json();
}

export async function readPortalSharedMedia(
  masterBase: string,
  product: string,
  fileId: string,
  sha256: string,
  sign: PortalMediaSigner,
): Promise<Uint8Array> {
  const body = JSON.stringify({ product, fileId, sha256, ...requestFields() });
  const response = await fetch(endpoint(masterBase, "/api/public/portal/media-file"), {
    method: "POST", headers: { ...jsonHeaders, "X-Sync-Signature": await sign(body) }, body,
  });
  if (!response.ok) return providerError(response);
  if (response.headers.get("X-Sha256") !== sha256) throw new Error("Shared media response checksum missing");
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (createHash("sha256").update(bytes).digest("hex") !== sha256) throw new Error("Shared media response checksum changed");
  return bytes;
}

export async function uploadPortalSharedMedia(
  masterBase: string,
  product: string,
  bytes: Uint8Array,
  mimeType: "image/png" | "image/jpeg" | "image/webp" | "video/mp4",
  sign: PortalMediaSigner,
  options: { sourceUrl?: string | null; context?: string | null; durationSeconds?: number | null } = {},
) {
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  const proof = JSON.stringify({
    product, ...requestFields(), mimeType, sha256,
    ...(options.sourceUrl !== undefined ? { sourceUrl: options.sourceUrl } : {}),
    ...(options.context !== undefined ? { context: options.context } : {}),
    ...(options.durationSeconds !== undefined ? { durationSeconds: options.durationSeconds } : {}),
  });
  const response = await fetch(endpoint(masterBase, "/api/public/portal/media-upload"), {
    method: "POST",
    headers: {
      "Content-Type": mimeType,
      "X-Portal-Media-Proof": Buffer.from(proof, "utf8").toString("base64url"),
      "X-Sync-Signature": await sign(proof),
    },
    body: bytes.slice().buffer as ArrayBuffer,
  });
  if (!response.ok) return providerError(response);
  return response.json();
}

```

---
## Carried forward from v94

Carry forward v93. Install locally through the existing specialist task and consolidated
24-hour fleet release, run tests, republish and return signed v94 adoption plus same-host
live proof. A received patch or committed plan does not establish compliance.

## Seven mandatory delivery rules

1. Replay never overrides held/rejected/sending state, permanent refusal, disabled source,
   missing source consent or non-automatic publication. Match the actual originating group.
2. Financial Services require a verified, publicly reachable approved replacement image.
   A nonempty URL alone never certifies media; keep the original artwork private.
3. Drain due durable listings on idle recovery as well as active inbound processing,
   once per invocation using the existing queue and schedule; no additional cron.
4. Enabling automatic publication on an enabled, consenting source releases only that
   source's existing held rows. Never release rejected or in-flight deliveries.
5. Verify the registered portal host, exact returned listing identity across redirects,
   one visible ad_uid, unpriced Financial Services section and approved visible media.
   HTTP 200 and receiver acceptance alone are never publication proof.
6. Repair only unfinished candidates oldest-first, before applying bounded limits.
   New messages must not starve older media/publication repairs.
7. Never deliver fictional diagnostic listings or contacts. Reject zz-selftest, E2ETEST,
   rehearsal and pilot- message namespaces at intake and every replay path. Retire the
   legacy synthetic pilot endpoint (410); keep real-message and durable-queue recovery.

## PahlaStep real backlog — repair without duplicate inserts

- Preserve distinct records 103c1e62-78a5-4474-899e-0e903adcd6b9 (IXA-20261121-0GKR1)
  and 3a7d570a-7f96-4ea8-8a2d-fe2c55b0dbb9 (IXA-20261121-IK2IQ).
- Each detail URL must retain its own ID and show its own factual text, approved image
  and one ad_uid; never redirect the first record to the second. Finance remains unpriced
  Services, not Hospitals/property/products. Reuse verified shared-Drive media.
- Readiness becomes ready:true only after these checks. Existing pending envelopes then
  drain idempotently; accepted messages are read back, not blindly replayed.
- Connect the newest approved records to v93 horizontal homepage rails without duplicates.

## Compiled reference implementation and concrete regression tests

Adapt only these relevant helper rules to the portal's existing receiver and tests;
retain independent auth, data, identity and component imports. Do not replace the portal
application wholesale or copy owner credentials. Every rule below has executable coverage.

```ts
// Pure, testable helpers for the WhatsApp group-source automation engine.
// Server-side orchestration lives in wa-group-automation.server.ts.
import { publicWhatsappPortal } from "./whatsapp-public-portals";
import { capGroupListingText } from "./listing-quality";
import { DEFAULT_CONTACT } from "./portal-playbook";
import { hasForbiddenPropertyCheckout, hasReferenceDateRenderedAsPrice } from "./listing-price";

export interface GroupSignals {
  /** Forwarded-group label matched against source.group_ref ("" when unknown). */
  groupRef: string;
  hasMedia: boolean;
  mediaType: string | null;
}

/**
 * Decide whether the group-source pipeline consumes an inbound message.
 * Only genuine group posts are consumed: bridge intake, a message carrying a
 * recognizable group label, or one that matched a source. A registered
 * forwarder's ordinary chats (APPROVE/REJECT commands, menu taps, questions)
 * must fall through to the normal bot flows.
 */
export function groupPipelineConsumes(input: { fromBridge: boolean; groupRef: string; anyMatched: boolean }): boolean {
  return input.anyMatched || input.fromBridge || Boolean(input.groupRef);
}

const MEDIA_TYPES = new Set(["image", "video", "document", "sticker", "audio"]);

/**
 * Best-effort extraction of the forwarded-group label and media presence from
 * a provider message object. Emovur/Meta payloads have no stable group field,
 * so several plausible locations plus the "Forwarded from <group>:" first-line
 * convention (used when a person prefixes their forward) are honoured.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function extractGroupSignals(msg: any, text: string): GroupSignals {
  const candidate =
    msg?.context?.group_name ??
    msg?.context?.group ??
    msg?.group_name ??
    msg?.group?.subject ??
    msg?.group ??
    msg?.forwarded_from ??
    "";
  let groupRef = typeof candidate === "string" ? candidate.trim() : "";
  if (!groupRef && text) {
    const firstLine = text.split("\n", 1)[0].trim();
    const m = firstLine.match(/^forwarded from\s+(.{1,160}?)\s*:?$/i);
    if (m) groupRef = m[1].trim();
  }
  const type = typeof msg?.type === "string" ? msg.type : "";
  const hasMedia =
    MEDIA_TYPES.has(type) || Boolean(msg?.image || msg?.video || msg?.document || msg?.sticker || msg?.audio);
  const mediaType = hasMedia ? (MEDIA_TYPES.has(type) ? type : msg?.image ? "image" : msg?.video ? "video" : msg?.document ? "document" : "media") : null;
  return { groupRef, hasMedia, mediaType };
}

export const FINANCIAL_SERVICE_CAPABILITY = "financial_services_unpriced_v1";
export type GroupListingKind = "product" | "service";
export type GroupServiceCategory = "financial_services";

const FINANCIAL_SERVICE_OFFER = /\b(?:bridge\s+(?:funding|finance)|short[\s-]*term\s+(?:funding|finance)|working\s+capital(?:\s+(?:support|funding|finance|loans?))?|debt\s+(?:funding|finance)|equity\s+(?:funding|finance)|project\s+(?:funding|finance)|business\s+(?:funding|finance|loans?)|unsecured\s+(?:funding|finance|loans?)|financial\s+(?:support|solutions?|services?)|funding\s+(?:support|solutions?|services?)|capital\s+raising|raise\s+capital|fund[\s-]*raising|venture\s+debt|invoice\s+discounting|loan\s+syndication|m\s*(?:&|and)\s*a|merger\s*(?:&|and)?\s*acqui?s?i?tion|acqui?s?i?tion\s+(?:funding|finance)|(?:merger|acquisition)\s+(?:advisory|consulting|support|services?|deals?)|nbfc\s+(?:funding|finance|loans?)|hfc\s+(?:funding|finance|loans?)|home\s+loans?|loan\s+against\s+property)\b/i;
const GENERAL_FINANCE_OFFER = /\b(?:funding|financing|finance|loans?|nbfc|hfc|debt|equity|investment\s+funding)\b/i;
const FINANCE_ACTION = /\b(?:looking\s+for|required|available|provide|providing|offering|support|solutions?|assistance|apply|raise|need|quick)\b/i;
const PROPERTY_PRODUCT = /(?:\b\d+\s*bhk\b|\b(?:flat|apartment|villa|kothi|duplex|penthouse|builder\s+floor|plot|warehouse|showroom)\b).*\b(?:for\s+sale|for\s+rent|sale\s+price|asking\s+price|monthly\s+rent|rental\s+available)\b|\b(?:property|house|home|plot)\s+for\s+(?:sale|rent)\b/is;
const SALE_PRODUCT = /\b(?:business|startup|company|website|domain|mobile\s+app|franchise)\s+for\s+sale\b/i;

/** Unambiguous hiring language; wins over finance words that describe the role. */
export const RECRUITMENT_POST = /\b(?:we\s+are\s+hiring|we['’]?re\s+hiring|mandated\s+to\s+hire|hiring\s+for\s+(?:the\s+)?(?:position|role)|interested\s+candidates|(?:dynamic|suitable|eligible)\s+candidates?|employment\s+type|job\s+(?:purpose|description|opening)|(?:updated\s+)?(?:cv|resume)\s+(?:to|along)|last\s+date\s+for\s+application)\b/i;

/** Finance is a service only when the post offers finance, not when a product merely mentions loan availability. */
export function classifyGroupListing(text: string): { listingKind: GroupListingKind; serviceCategory: GroupServiceCategory | null } {
  // A recruitment post for a finance role (controller, banking risk head) is a job, never a finance offer.
  if (RECRUITMENT_POST.test(text)) return { listingKind: "product", serviceCategory: null };
  if (PROPERTY_PRODUCT.test(text) || SALE_PRODUCT.test(text)) return { listingKind: "product", serviceCategory: null };
  if (FINANCIAL_SERVICE_OFFER.test(text) || (GENERAL_FINANCE_OFFER.test(text) && FINANCE_ACTION.test(text))) {
    return { listingKind: "service", serviceCategory: "financial_services" };
  }
  return { listingKind: "product", serviceCategory: null };
}

export type GroupListingTopic = "financial_services" | "real_estate" | "business_sale" | "jobs" | "legal_services" | "general";

const JOB_OFFER = /\b(?:job\s+openings?|job\s+(?:requirements?|description|role|location)|inviting\s+applications|looking\s+for\s+(?:an?\s+)?(?:agm|gm|head|manager|engineer|executive|developer|analyst|accountant|candidates?)|experience\s*[:\-–]\s*\d|\d+\s*[-–]\s*\d+\s*(?:years|yrs)|hiring|vacanc(?:y|ies)|full[\s-]*time\s+role|part[\s-]*time\s+role|work\s+visa|h1b\s+(?:job|sponsor)|apply\s+(?:now|for\s+(?:the|this)\s+(?:job|role|position)))\b/i;
const LEGAL_SERVICE = /\b(?:legal\s+(?:support|services?|advice|consultation)|lawyer|advocate|contract\s+(?:review|drafting)|title\s+(?:verification|check)|litigation\s+support)\b/i;

/** Display/routing topic; unlike listingKind, this also distinguishes jobs and ordinary business sales. */
export function groupListingTopic(text: string): GroupListingTopic {
  if (RECRUITMENT_POST.test(text)) return "jobs";
  const classification = classifyGroupListing(text);
  if (classification.serviceCategory === "financial_services") return "financial_services";
  if (JOB_OFFER.test(text)) return "jobs";
  if (PROPERTY_PRODUCT.test(text)) return "real_estate";
  if (LEGAL_SERVICE.test(text)) return "legal_services";
  if (SALE_PRODUCT.test(text)) return "business_sale";
  return "general";
}

/** Concise customer-facing copy derived only from the captured, already-masked listing facts. */
export function groupListingShortDescription(text: string, maxLength = 180): string {
  const cleaned = text
    .split(/\n\s*—\s*\n/, 1)[0]
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .filter(line => !/^(?:ref\s*:|representative\s+(?:listing|service)\s+image)/i.test(line.trim()))
    .join(" ")
    .replace(/[*_#`]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  const limit = Math.max(40, Math.min(maxLength, 400));
  if (cleaned.length <= limit) return cleaned;
  return `${cleaned.slice(0, limit - 1).replace(/\s+\S*$/, "")}…`;
}

/** Choose the one section that matches this post when legacy duplicate rules offer several. */
export function preferredGroupSection(text: string, sections: string[]): string | null {
  const topic = groupListingTopic(text);
  const preferred = topic === "jobs" ? ["/jobs"]
    : topic === "real_estate" ? ["/properties"]
      : topic === "business_sale" ? ["/listings", "/marketplace", "/properties"]
        : [];
  return preferred.find(section => sections.includes(section)) ?? null;
}

export interface GroupSourceCandidate {
  id: string;
  portal_key: string;
  section: string;
}

/**
 * A message may have legacy aliases and overlapping rules, but it must become
 * only one listing per real destination. Canonical portal keys win over aliases;
 * the topic then chooses the relevant section without cross-industry sharing.
 */
export function selectGroupSources<T extends GroupSourceCandidate>(sources: T[], text: string): { selected: T[]; duplicates: T[] } {
  const byDestination = new Map<string, T[]>();
  for (const source of sources) {
    const destination = publicWhatsappPortal(source.portal_key)?.portalKey || source.portal_key;
    const rows = byDestination.get(destination) ?? [];
    rows.push(source);
    byDestination.set(destination, rows);
  }
  const selected: T[] = [];
  const duplicates: T[] = [];
  for (const rows of byDestination.values()) {
    const sections = rows.map(row => row.section);
    const preferred = preferredGroupSection(text, sections);
    const ranked = rows.map((row, index) => ({ row, index })).sort((a, b) => {
      const aCanonical = publicWhatsappPortal(a.row.portal_key)?.portalKey === a.row.portal_key ? 0 : 1;
      const bCanonical = publicWhatsappPortal(b.row.portal_key)?.portalKey === b.row.portal_key ? 0 : 1;
      return aCanonical - bCanonical
        || Number(Boolean(preferred && b.row.section === preferred)) - Number(Boolean(preferred && a.row.section === preferred))
        || a.index - b.index;
    });
    const winner = ranked[0]?.row;
    if (winner) selected.push(winner);
    duplicates.push(...ranked.slice(1).map(entry => entry.row));
  }
  return { selected, duplicates };
}

export function portalSupportsFinancialServices(capabilities: unknown): boolean {
  return Array.isArray(capabilities) && capabilities.includes(FINANCIAL_SERVICE_CAPABILITY);
}

export interface GroupEnvelope {
  type: "wa_group_post";
  version: 1;
  source_id: string;
  portal_key: string;
  group_ref: string;
  /** Products retain their source path; services use the destination's service section. */
  section: string;
  listing_kind: GroupListingKind;
  service_category?: GroupServiceCategory;
  /** PahlaStep's existing enum is "service"; newer receivers may use "financial_services". */
  category?: string;
  /** Additive homepage grouping and factual preview fields; legacy receivers may ignore them. */
  listing_topic?: GroupListingTopic;
  short_description?: string;
  /** Services never carry a purchase/rent price, even when turnover/funding figures appear in the text. */
  price?: null;
  monthly_rent?: null;
  text: string;
  forwarder: string;
  wam_id: string;
  has_media: boolean;
  media_type: string | null;
  /** Public URL of a generated illustration when the forward had no photo. */
  generated_image_url: string | null;
  /** True only after Command Center generated and safety-checked the replacement picture. */
  generated_image_verified: boolean;
  /** Searchable ad reference (IXA-YYYYMMDD-XXXXX); originals live in the registry. */
  ad_uid: string | null;
  received_at: string;
}

/** Build the signed payload a target portal receives for one matched group post. */
export function buildGroupEnvelope(input: {
  sourceId: string;
  portalKey: string;
  groupRef: string;
  section: string;
  text: string;
  forwarder: string;
  wamId: string;
  hasMedia: boolean;
  mediaType: string | null;
  generatedImageUrl?: string | null;
  /** Set only after the server generated, inspected and published the replacement image. */
  generatedImageVerified?: boolean;
  adUid?: string | null;
  receivedAt?: string;
}): GroupEnvelope {
  const classification = classifyGroupListing(input.text);
  const service = classification.listingKind === "service";
  const pahlastep = input.portalKey.toLowerCase().startsWith("pahlastep");
  return {
    type: "wa_group_post",
    version: 1,
    source_id: input.sourceId,
    portal_key: input.portalKey,
    group_ref: input.groupRef,
    section: service ? (pahlastep ? "service" : "/services") : input.section,
    listing_kind: classification.listingKind,
    listing_topic: groupListingTopic(input.text),
    short_description: groupListingShortDescription(input.text),
    ...(classification.serviceCategory ? {
      service_category: classification.serviceCategory,
      category: pahlastep ? "service" : classification.serviceCategory,
      price: null,
      monthly_rent: null,
    } : {}),
    text: capGroupListingText(input.text),
    forwarder: input.forwarder,
    wam_id: input.wamId,
    has_media: input.hasMedia,
    media_type: input.mediaType,
    generated_image_url: input.generatedImageUrl ?? null,
    generated_image_verified: input.generatedImageVerified === true && isVerifiedGeneratedImageUrl(input.generatedImageUrl),
    ad_uid: input.adUid ?? null,
    received_at: input.receivedAt ?? new Date().toISOString(),
  };
}

/** Only the public shared-Drive copy of a generated replacement is trusted as delivery media. */
export function isVerifiedGeneratedImageUrl(url: unknown): boolean {
  if (typeof url !== "string") return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" && parsed.hostname === "lh3.googleusercontent.com" && /^\/d\/[\w-]+$/.test(parsed.pathname);
  } catch {
    return false;
  }
}

/** Financial Services receivers require a checked replacement image; other genuine text posts remain eligible. */
export function groupEnvelopeDeliveryMediaReady(envelope: Pick<GroupEnvelope, "listing_kind" | "service_category" | "generated_image_verified"> & { generated_image_url?: string | null }): boolean {
  if (envelope.listing_kind !== "service" || envelope.service_category !== "financial_services") return true;
  return envelope.generated_image_verified === true && isVerifiedGeneratedImageUrl(envelope.generated_image_url);
}

/** A replay may never override a human hold, rejection, in-flight send or permanent receiver refusal. */
export function groupReplayAllowed(input: {
  enabled: boolean;
  consentConfirmed: boolean;
  autoPublish: boolean;
  approved?: boolean;
  state?: string | null;
  lastError?: string | null;
}): boolean {
  if (!input.enabled || !input.consentConfirmed || (!input.autoPublish && !input.approved)) return false;
  if (input.state && ["held", "rejected", "sending"].includes(input.state)) return false;
  return !finalGroupForwardFailure(input.lastError);
}

/** Accepted deliveries are reconciled by readback, never freshly sent because a URL or classification is missing. */
export function groupFreshDeliveryAllowed(state?: string | null): boolean {
  return !["sent", "published"].includes(state ?? "");
}

/** Switching a consenting enabled source to automatic mode releases only its existing held queue rows. */
export function shouldReleaseHeldGroupPosts(source: { enabled: boolean; consentConfirmed: boolean; autoPublish: boolean }): boolean {
  return source.enabled && source.consentConfirmed && source.autoPublish;
}

/** Idle inbound periods must still drain the durable forward queue; active periods retain the existing single drain. */
export function shouldDrainGroupQueueOnIdle(hasInboundWork: boolean): boolean {
  return !hasInboundWork;
}

/** Oldest unfinished work is maintained first so new history cannot starve older stuck rows. */
export function sortGroupMaintenanceOldestFirst<T extends { updated_at?: string }>(rows: T[]): T[] {
  return rows.map((row, index) => ({ row, index })).sort((a, b) => {
    const aTime = Date.parse(a.row.updated_at ?? "") || 0;
    const bTime = Date.parse(b.row.updated_at ?? "") || 0;
    return aTime - bTime || a.index - b.index;
  }).map(entry => entry.row);
}

/** Synthetic diagnostics are identified by their namespace, never by ordinary customer wording. */
export function groupMessageIsSynthetic(input: { wamId?: string; groupRef?: string; portalKey?: string }): boolean {
  return [input.wamId, input.groupRef, input.portalKey].some(value => /(?:zz-selftest|e2etest|rehearsal|^pilot-)/i.test(String(value ?? "")));
}

/** Two different source ads must never be certified against the same public record. */
export function groupListingIdentityIsUnique(adUid: string | null | undefined, otherAdUids: Array<string | null | undefined>): boolean {
  return Boolean(adUid && otherAdUids.length > 0 && otherAdUids.every(other => other === adUid));
}

/** Upgrade durable pre-classification envelopes before any retry or media repair. */
export function normalizeGroupEnvelope(envelope: GroupEnvelope, portalKey = envelope.portal_key): GroupEnvelope {
  return buildGroupEnvelope({
    sourceId: envelope.source_id,
    portalKey,
    groupRef: envelope.group_ref,
    section: envelope.section,
    text: envelope.text,
    forwarder: envelope.forwarder,
    wamId: envelope.wam_id,
    hasMedia: envelope.has_media,
    mediaType: envelope.media_type,
    generatedImageUrl: envelope.generated_image_url,
    generatedImageVerified: envelope.generated_image_verified,
    adUid: envelope.ad_uid,
    receivedAt: envelope.received_at,
  });
}

/**
 * Public readback rules for a delivered listing. A 200 page is not enough for
 * Financial Services: the old Hospital/property page also returned 200, and a
 * receiver can accept a picture without actually publishing it.
 */
export function assessGroupPublicationHtml(input: {
  html: string;
  finalUrl: string;
  /** Original returned URL; a redirect to another listing UUID is not the same listing. */
  requestedUrl?: string;
  envelope: Pick<GroupEnvelope, "listing_kind" | "service_category" | "generated_image_verified"> & {
    generated_image_url?: string | null;
    portal_key?: string;
    ad_uid?: string | null;
    text?: string;
  };
}): { live: boolean; reason: string } {
  const html = input.html.slice(0, 200_000);
  const visibleHtml = html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ").replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ");
  if (/(listing not found|page not found|not found<\/|404)/i.test(visibleHtml.slice(0, 20_000))) {
    return { live: false, reason: "public_listing_not_found" };
  }
  const visibleText = visibleHtml.replace(/<[^>]+>/g, " ").replace(/&amp;/gi, "&").replace(/&quot;/gi, '"').replace(/&#39;/g, "'").replace(/\s+/g, " ");
  const adUid = input.envelope.ad_uid?.trim();
  const copies = adUid ? visibleText.split(adUid).length - 1 : 0;
  const expectedText = input.envelope.text;
  const textEvidenceMissing = (): string | null => {
    if (!expectedText) return null;
    const headline = expectedText.split("\n")[0]?.replace(/[*_#]/g, "").trim();
    if (headline && !visibleText.toLowerCase().includes(headline.toLowerCase())) return "public_listing_headline_missing";
    if (!visibleText.toLowerCase().includes(DEFAULT_CONTACT.email.toLowerCase()) || !html.includes(DEFAULT_CONTACT.whatsappUrl) || !visibleText.replace(/\D/g, "").includes(DEFAULT_CONTACT.phone.replace(/\D/g, "").slice(-10))) return "public_listing_full_cta_missing";
    return null;
  };
  if (input.envelope.listing_kind !== "service") {
    if (!adUid || copies === 0) return { live: false, reason: "public_listing_identity_missing" };
    if (copies !== 1) return { live: false, reason: "public_listing_duplicate_copy" };
    if (input.envelope.portal_key === "mypropey") {
      if (hasForbiddenPropertyCheckout(visibleText)) return { live: false, reason: "property_online_checkout_or_fees_visible" };
      if (hasReferenceDateRenderedAsPrice(visibleText, adUid)) return { live: false, reason: "property_reference_date_used_as_price" };
    }
    const missing = textEvidenceMissing();
    if (missing) return { live: false, reason: missing };
    try {
      const expectedHost = input.envelope.portal_key ? publicWhatsappPortal(input.envelope.portal_key)?.url : null;
      if (expectedHost && new URL(input.finalUrl).hostname.replace(/^www\./, "") !== new URL(expectedHost).hostname.replace(/^www\./, "")) return { live: false, reason: "public_listing_wrong_portal_host" };
    } catch { return { live: false, reason: "invalid_public_listing_url" }; }
    return { live: true, reason: "public_listing_verified" };
  }
  if (input.envelope.service_category !== "financial_services") return { live: false, reason: "unknown_service_category" };
  let finalUrl: URL;
  try { finalUrl = new URL(input.finalUrl); } catch { return { live: false, reason: "invalid_public_listing_url" }; }
  const expectedHost = input.envelope.portal_key ? publicWhatsappPortal(input.envelope.portal_key)?.url : null;
  if (!expectedHost || finalUrl.hostname.replace(/^www\./, "") !== new URL(expectedHost).hostname.replace(/^www\./, "")) {
    return { live: false, reason: "financial_service_wrong_portal_host" };
  }
  const path = finalUrl.pathname.toLowerCase();
  const financialDetailPath = /^\/(?:financial-services|services\/financial)\/[0-9a-f-]{36}\/?$/i.test(path);
  if (!financialDetailPath) return { live: false, reason: "financial_service_wrong_public_section" };
  if (input.requestedUrl) {
    try {
      const requestedId = new URL(input.requestedUrl).pathname.match(/[0-9a-f-]{36}/i)?.[0]?.toLowerCase();
      const finalId = finalUrl.pathname.match(/[0-9a-f-]{36}/i)?.[0]?.toLowerCase();
      if (requestedId && requestedId !== finalId) return { live: false, reason: "financial_service_identity_redirect" };
    } catch {
      return { live: false, reason: "invalid_public_listing_url" };
    }
  }
  if (/\b(?:sale|asking|purchase)\s+price\b|\bprice\s+on\s+request\b|\bmonthly\s+rent\b|\bbuy\s+now\b|\bcheckout\b/i.test(visibleHtml)) {
    return { live: false, reason: "financial_service_price_or_checkout_visible" };
  }
  if (!groupEnvelopeDeliveryMediaReady(input.envelope)) {
    return { live: false, reason: "financial_service_verified_image_required" };
  }
  let driveId = "";
  try { driveId = new URL(input.envelope.generated_image_url ?? "").pathname.match(/^\/d\/([\w-]+)/)?.[1] ?? ""; } catch { /* invalid URL cannot be evidence */ }
  const driveImageVisible = Boolean(driveId && html.includes(`lh3.googleusercontent.com/d/${driveId}`));
  const approvedStoredImageVisible = /ai\/[0-9a-f-]{36}\/approved-[a-f0-9]{64}\.(?:png|jpg|webp)/i.test(html);
  if (!/representative\s+service\s+image/i.test(visibleHtml) || (!driveImageVisible && !approvedStoredImageVisible)) {
    return { live: false, reason: "financial_service_generated_image_not_visible" };
  }
  if (!adUid || copies === 0) return { live: false, reason: "financial_service_listing_identity_missing" };
  if (copies !== 1) return { live: false, reason: "financial_service_duplicate_listing_copy" };
  const missing = textEvidenceMissing();
  if (missing) return { live: false, reason: missing };
  return { live: true, reason: "financial_service_publication_verified" };
}

/** Shared dashboard rule: a returned listing URL is not live-publication proof. */
export function groupPublicationVerified(payload: unknown): boolean {
  return typeof (payload as { live_verified_at?: unknown } | null)?.live_verified_at === "string" &&
    Boolean((payload as { live_verified_at: string }).live_verified_at.trim());
}

export function groupSocialHashtags(envelope: Pick<GroupEnvelope, "listing_kind"> & { listing_topic?: string | null }): string[] {
  if (envelope.listing_kind === "service") return ["FinancialServices", "BusinessFunding"];
  if (envelope.listing_topic === "jobs") return ["Careers", "Hiring"];
  if (envelope.listing_topic === "business_sale") return ["BusinessForSale", "Investment"];
  if (envelope.listing_topic === "legal_services") return ["LegalServices", "Compliance"];
  return ["RealEstate"];
}

/** Bounded exponential backoff (minutes) for forward retries, capped at 6h. */
export function nextRetryDelayMinutes(attempts: number): number {
  const ladder = [5, 15, 60, 180, 360];
  return ladder[Math.min(Math.max(attempts - 1, 0), ladder.length - 1)];
}

export const MAX_FORWARD_ATTEMPTS = 5;

/** Only listing facts belong in an image prompt; CTA/contact text causes unwanted typography. */
export const LISTING_MEDIA_DISCLOSURE = "Representative listing image — actual property photos on request.";
export const SERVICE_LISTING_MEDIA_DISCLOSURE = "Representative service image — original advertiser artwork is not republished.";

export function withListingMediaDisclosure(text: string): string {
  const disclosure = classifyGroupListing(text).listingKind === "service" ? SERVICE_LISTING_MEDIA_DISCLOSURE : LISTING_MEDIA_DISCLOSURE;
  if (text.includes(disclosure)) return text;
  const [body = "", ...cta] = text.split("\n\n—\n");
  return [`${body.trim()}\n\n${disclosure}`, ...cta].join("\n\n—\n");
}

export function groupListingMediaSubject(text: string): string {
  return text
    .split(/\n\s*(?:—|📞|💬|✉️)/, 1)[0]
    .split(/\n/)
    .filter(line => !/^(?:contact|ref|phone|email|whatsapp)\b/i.test(line.trim()))
    .join(" ")
    .replace(/https?:\/\/\S+/g, " ")
    .replace(/[\w.+-]+@[\w.-]+\.[a-z]{2,}/gi, " ")
    .replace(/\+?\d[\d\s()-]{7,}\d/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 280);
}

/** One deterministic, listing-specific prompt; no original group artwork or advertiser contact text. */
export function groupListingImagePrompt(text: string, attempt = 1): string {
  const topic = groupListingTopic(text);
  const simple = attempt >= 2 ? " Keep the scene simple and uncluttered." : "";
  if (topic === "financial_services") {
    return `Premium corporate finance photograph. Business handshake, rising growth chart and modern city skyline, in a deep navy and emerald green colour palette, clean premium composition. No words, typography, numbers, phone numbers, contact details, watermarks, brands or logos.${simple}`;
  }
  if (topic === "jobs") {
    return `Photorealistic professional workplace representing this career opportunity: ${groupListingMediaSubject(text)}. Show a welcoming modern office, interview or collaborative team setting with premium emerald and deep navy accents. No words, typography, resumes, phone numbers, contact details, watermarks, brands or logos.${simple}`;
  }
  if (topic === "business_sale") {
    return `Photorealistic representative image for this business or digital asset opportunity: ${groupListingMediaSubject(text)}. Show the actual kind of business premises, product or digital-work setting, redesigned with clean emerald and deep navy accents. No words, typography, price, phone numbers, contact details, watermarks, brands or logos.${simple}`;
  }
  if (topic === "legal_services") {
    return `Premium legal-services photograph representing this request: ${groupListingMediaSubject(text)}. Show a professional consultation desk, scales of justice and documents without readable text, with emerald and deep navy accents. No words, typography, names, phone numbers, contact details, watermarks, brands or logos.${simple}`;
  }
  return `Photorealistic representative property photograph for this listing: ${groupListingMediaSubject(text)}. Show only the property or accommodation itself, redesigned in Innovexsis brand style: clean premium composition with emerald green and deep navy accents. No website, screenshot, instructions, typography, words, contact details, watermarks, brands or logos.${simple}`;
}

/** Priority websites always drain first; posts waiting for them never expire. */
export const PRIORITY_PORTAL_KEYS = ["mypropey", "pahlastepfb0c33a4", "pahlastep"];
/** Recheck interval for a post whose website has no receiving route yet (no attempt consumed). */
export const AWAITING_ROUTE_RECHECK_MINUTES = 2;

/**
 * A website that could not save a post's picture gets one different picture on
 * the next attempt, instead of the same picture until the attempts run out.
 */
export function shouldSwapRefusedPicture(lastError: string | null | undefined, payload: unknown): boolean {
  if (!/listing_picture_save_failed/.test(lastError ?? "")) return false;
  return typeof (payload as { picture_swapped_at?: unknown } | null)?.picture_swapped_at !== "string";
}

/** The same advert posted again in a group: same opening wording once spacing, case and symbols are ignored. */
export function sameAdvertText(a: string | null | undefined, b: string | null | undefined): boolean {
  const key = (s: string | null | undefined) => (s ?? "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim().slice(0, 80);
  const left = key(a);
  const right = key(b);
  const length = Math.min(left.length, right.length);
  return length >= 30 && left.slice(0, length) === right.slice(0, length);
}

/**
 * Posts for a website with no receiving address wait without taking a place in
 * the sending batch, so they can never hold back posts for connected websites.
 */
export function splitRoutableForwards<T extends { portal_key: string }>(
  rows: T[], hasRoute: (portalKey: string) => boolean, maxItems: number,
): { send: T[]; waiting: T[] } {
  const waiting = rows.filter(r => !hasRoute(r.portal_key));
  const send = sortForwardsByPriority(rows.filter(r => hasRoute(r.portal_key))).slice(0, Math.max(0, maxItems));
  return { send, waiting };
}

/** Missing-media reconciliation is bounded and uses the original wam_id. */
export function groupMediaRepairDue(payload: {
  envelope?: { generated_image_url?: unknown };
  media_repair_attempts?: unknown;
  media_repair_attempted_at?: unknown;
}, now = Date.now()): boolean {
  if (typeof payload.envelope?.generated_image_url === "string" && payload.envelope.generated_image_url) return false;
  const attempts = typeof payload.media_repair_attempts === "number" ? payload.media_repair_attempts : 0;
  if (attempts >= 8) return false; // ~2 days of 6-hourly retries before giving up
  const last = typeof payload.media_repair_attempted_at === "string" ? Date.parse(payload.media_repair_attempted_at) : 0;
  return !last || now - last >= 6 * 3600_000;
}

/** 404/405 = the website hasn't built its receiving page yet; keep waiting instead of failing. */
export function receiverNotBuiltYet(status: number): boolean {
  return status === 404 || status === 405;
}

/** A receiver's content refusal is final; nightly recovery must not resurrect it. */
export function finalGroupForwardFailure(error: unknown): boolean {
  return typeof error === "string" && /^portal returned 422\b/.test(error);
}

/** Shared automatic-recovery boundary: permanent portal rejections stay settled. */
export function retryableGroupForwardFailureIds(rows: Array<{ id: string; state: string; last_error?: unknown }>): string[] {
  return rows.filter(row => row.state === "failed" && !finalGroupForwardFailure(row.last_error)).map(row => row.id);
}

export function sortForwardsByPriority<T extends { portal_key: string }>(rows: T[]): T[] {
  const rank = (k: string) => {
    const i = PRIORITY_PORTAL_KEYS.indexOf(k.toLowerCase());
    return i === -1 ? PRIORITY_PORTAL_KEYS.length : i;
  };
  return rows.map((r, i) => ({ r, i })).sort((a, b) => rank(a.r.portal_key) - rank(b.r.portal_key) || a.i - b.i).map(x => x.r);
}

/** Map a matchSource() outcome to the receipt state/reason persisted for history. */
export function receiptForOutcome(outcome: string, autoPublish: boolean): { state: string; reason: string } {
  if (outcome === "matched") {
    return autoPublish
      ? { state: "matched", reason: "auto_publish_queued" }
      : { state: "held", reason: "awaiting_owner_approval" };
  }
  return { state: "rejected", reason: outcome };
}

/**
 * Public read sources for client-rendered portals (publishable keys only; the
 * same values the portal ships to every browser). Maps /listing/<section>/<uuid>.
 */
const PORTAL_PUBLIC_RECORDS: Record<string, { base: string; key: string; tables: Record<string, string> }> = {
  "mypropey.com": {
    base: "https://eoeynidaopypkyzgrefp.supabase.co/rest/v1/",
    key: "sb_publishable_qIlVTEgyZoQosX2lnueq5Q_0xGJCtLp",
    tables: {
      residential: "residential_listings_public", commercial: "commercial_listings_public",
      hotels: "hotel_listings_public", hospitals: "hospital_listings_public",
      schools: "school_listings_public", universities: "university_listings_public",
      colleges: "college_listings_public",
    },
  },
};

export function portalPublicRecordSource(listingUrl: string): { url: string; key: string } | null {
  let u: URL;
  try { u = new URL(listingUrl); } catch { return null; }
  if (u.protocol !== "https:") return null;
  const cfg = PORTAL_PUBLIC_RECORDS[u.hostname.replace(/^www\./, "")];
  const m = u.pathname.match(/^\/listing\/([a-z]+)\/([0-9a-f-]{36})\/?$/i);
  const table = m ? cfg?.tables[m[1].toLowerCase()] : undefined;
  if (!cfg || !m || !table) return null;
  return { url: `${cfg.base}${table}?id=eq.${m[2]}&select=id,title,description,status`, key: cfg.key };
}

/** A portal's own public record is proof only when it is published and carries this post's reference. */
export function assessPortalPublicRecord(record: unknown, envelope: { ad_uid?: string | null }): { live: boolean; reason: string } {
  const r = record as { status?: unknown; title?: unknown; description?: unknown } | null;
  if (!r) return { live: false, reason: "public_record_not_found" };
  if (r.status !== "published") return { live: false, reason: "public_record_not_published" };
  const uid = envelope.ad_uid?.trim();
  const text = `${typeof r.title === "string" ? r.title : ""}\n${typeof r.description === "string" ? r.description : ""}`;
  if (!uid || !text.includes(uid)) return { live: false, reason: "public_record_identity_missing" };
  return { live: true, reason: "public_record_verified" };
}

/**
 * True when a cleaned listing still says something of its own. A post that was
 * only a name and a phone number is empty once those are removed; it is never
 * published as a bare "Business Opportunity" with the contact block.
 */
export function groupListingHasDetails(text: string | null | undefined): boolean {
  const body = String(text ?? "")
    .replace(/\r\n?/g, "\n")
    .split(/\n\s*[—–-]{1,3}\s*\n/, 1)[0]
    ?.trim() ?? "";
  const lines = body.split("\n");
  const at = lines.findIndex((l) => /\p{L}/u.test(l));
  if (at < 0) return false;
  const headline = lines[at]?.trim() ?? "";
  const following = lines.slice(at + 1).join("\n").trim();
  // Sanitation adds a standalone bold headline when the original has no usable
  // heading. With nothing after it, only that generated headline remains.
  // Otherwise the first line is listing content too: many genuine adverts are
  // one paragraph, or put their facts there with only figures on later lines.
  if (!following && /^\*[^*\n]+\*$/.test(headline)) return false;
  return (body.match(/\p{L}/gu) ?? []).length >= 30;
}

```

```ts
import { describe, expect, it } from "vitest";
import {
  buildGroupEnvelope,
  extractGroupSignals,
  nextRetryDelayMinutes,
  receiptForOutcome,
  MAX_FORWARD_ATTEMPTS,
  groupListingMediaSubject,
  withListingMediaDisclosure,
  LISTING_MEDIA_DISCLOSURE,
  classifyGroupListing,
  normalizeGroupEnvelope,
  portalSupportsFinancialServices,
  FINANCIAL_SERVICE_CAPABILITY,
  assessGroupPublicationHtml,
  groupPublicationVerified,
  groupSocialHashtags,
  groupEnvelopeDeliveryMediaReady,
  groupReplayAllowed,
  groupFreshDeliveryAllowed,
  shouldReleaseHeldGroupPosts,
  shouldDrainGroupQueueOnIdle,
  sortGroupMaintenanceOldestFirst,
  groupMessageIsSynthetic,
  groupListingIdentityIsUnique,
} from "../wa-group-automation";
import { matchSource, type SourceRule } from "../whatsapp-source-policy";

const rule: SourceRule = {
  portal_key: "mypropi",
  group_ref: "Lucknow Property Deals",
  label: "Lucknow Property Deals",
  ref_kind: "forwarded_label",
  section: "/properties",
  allowed_forwarders: ["919717220498"],
  required_keywords: ["flat"],
  blocked_keywords: ["loan"],
  min_characters: 40,
  media_required: false,
  consent_confirmed: true,
  enabled: true,
  auto_publish: true,
};

describe("extractGroupSignals", () => {
  it("reads the group label from provider context fields", () => {
    const s = extractGroupSignals({ type: "text", context: { group_name: "Lucknow Property Deals" } }, "hello");
    expect(s.groupRef).toBe("Lucknow Property Deals");
    expect(s.hasMedia).toBe(false);
  });

  it("falls back to the 'Forwarded from <group>:' first-line convention", () => {
    const s = extractGroupSignals({ type: "text" }, "Forwarded from Lucknow Property Deals:\n2BHK flat available");
    expect(s.groupRef).toBe("Lucknow Property Deals");
  });

  it("detects media by message type", () => {
    expect(extractGroupSignals({ type: "image", image: { id: "m1" } }, "").hasMedia).toBe(true);
    expect(extractGroupSignals({ type: "video" }, "").mediaType).toBe("video");
  });

  it("returns an empty group ref when nothing identifies a group", () => {
    expect(extractGroupSignals({ type: "text" }, "plain chat").groupRef).toBe("");
  });
});

describe("source matching drives the automation outcome", () => {
  const base = { groupRef: "Lucknow Property Deals", forwarder: "919717220498", hasMedia: false };
  it("matches a compliant forward", () => {
    const text = "Spacious 2BHK flat available in Gomti Nagar, ready to move";
    expect(matchSource(rule, { ...base, text })).toBe("matched");
  });
  it("rejects a blocked keyword", () => {
    const text = "2BHK flat available, easy loan assistance provided here";
    expect(matchSource(rule, { ...base, text })).toBe("blocked_keyword");
  });
  it("rejects an unknown group", () => {
    const text = "Spacious 2BHK flat available in Gomti Nagar, ready to move";
    expect(matchSource(rule, { ...base, groupRef: "Random Group", text })).toBe("wrong_group");
  });
  it("rejects an unauthorized forwarder", () => {
    const text = "Spacious 2BHK flat available in Gomti Nagar, ready to move";
    expect(matchSource(rule, { ...base, forwarder: "910000000000", text })).toBe("unauthorized_forwarder");
  });
  it("never rejects a customer post only because media is missing", () => {
    const text = "Spacious 2BHK flat available in Gomti Nagar, ready to move";
    expect(matchSource({ ...rule, media_required: true }, { ...base, text })).toBe("matched");
    expect(matchSource({ ...rule, media_required: true }, { ...base, hasMedia: true, text })).toBe("matched");
  });
});

describe("receiptForOutcome", () => {
  it("queues auto-publish matches and holds manual ones", () => {
    expect(receiptForOutcome("matched", true)).toEqual({ state: "matched", reason: "auto_publish_queued" });
    expect(receiptForOutcome("matched", false)).toEqual({ state: "held", reason: "awaiting_owner_approval" });
  });
  it("records rejections with their reason", () => {
    expect(receiptForOutcome("blocked_keyword", true).state).toBe("rejected");
  });
});

describe("buildGroupEnvelope", () => {
  it("carries the section, filters context and generated image, capping text", () => {
    const env = buildGroupEnvelope({
      sourceId: "s1", portalKey: "mypropi", groupRef: "G", section: "/properties",
      text: "x".repeat(5000), forwarder: "919717220498", wamId: "wam1",
      hasMedia: false, mediaType: null, generatedImageUrl: "https://example.com/i.png",
    });
    expect(env.type).toBe("wa_group_post");
    expect(env.section).toBe("/properties");
    expect(env.generated_image_url).toBe("https://example.com/i.png");
    expect(env.text.length).toBe(4000);
  });
  it("preserves a text-only customer post even when no image provider returns media", () => {
    const env = buildGroupEnvelope({
      sourceId: "s1", portalKey: "mypropi", groupRef: "G", section: "/properties",
      text: "Genuine customer property feedback and details", forwarder: "919717220498", wamId: "real-1",
      hasMedia: false, mediaType: null, generatedImageUrl: null,
    });
    expect(env.text).toBe("Genuine customer property feedback and details");
    expect(env.generated_image_url).toBeNull();
  });
});

describe("financial services are not priced products", () => {
  const financeText = "Looking for Bridge Funding & Short Term Finance? Quick Financial Support for Companies with ₹50 Cr+ Turnover. Working Capital Support and Growth & Expansion Funding.";
  const input = {
    sourceId: "s1", groupRef: "Merger & Acquistion Deals", section: "/properties",
    text: financeText, forwarder: "919956999969", wamId: "reader:finance-1", hasMedia: true, mediaType: "image",
    generatedImageUrl: "https://lh3.googleusercontent.com/d/finance", generatedImageVerified: true, adUid: "IXA-20261121-FIN1",
  };

  it("classifies bridge funding and working capital as Financial Services", () => {
    expect(classifyGroupListing(financeText)).toEqual({ listingKind: "service", serviceCategory: "financial_services" });
  });

  it("classifies M&A, fundraising and venture-debt advisory as services", () => {
    for (const text of ["M&A advisory for growing companies", "Fundraising and investor support available", "Venture debt and loan syndication"]) {
      expect(classifyGroupListing(text)).toEqual({ listingKind: "service", serviceCategory: "financial_services" });
    }
  });

  it("routes PahlaStep finance posts to Services with no asking price or rent", () => {
    const env = buildGroupEnvelope({ ...input, portalKey: "pahlastep" });
    expect(env.listing_kind).toBe("service");
    expect(env.service_category).toBe("financial_services");
    expect(env.category).toBe("service");
    expect(env.section).toBe("service");
    expect(env.price).toBeNull();
    expect(env.monthly_rent).toBeNull();
  });

  it("routes MyPropey finance posts to the Financial Services category with no price", () => {
    const env = buildGroupEnvelope({ ...input, portalKey: "mypropey" });
    expect(env.category).toBe("financial_services");
    expect(env.section).toBe("/services");
    expect(env.price).toBeNull();
    expect(env.monthly_rent).toBeNull();
  });

  it("does not turn turnover into a price or remove it from the service facts", () => {
    const env = buildGroupEnvelope({ ...input, portalKey: "mypropey" });
    expect(env.text).toContain("₹50 Cr+ Turnover");
    expect(env.price).toBeNull();
  });

  it("keeps a genuine property advert as a product even when loan assistance is mentioned", () => {
    const text = "3BHK flat for sale in Gomti Nagar, asking price ₹85 lakh. Home loan assistance available.";
    expect(classifyGroupListing(text)).toEqual({ listingKind: "product", serviceCategory: null });
    const env = buildGroupEnvelope({ ...input, portalKey: "mypropey", text, generatedImageUrl: null });
    expect(env.section).toBe("/properties");
    expect(env.category).toBeUndefined();
    expect(env.price).toBeUndefined();
  });

  it("keeps a business explicitly for sale as a product even when funding is available", () => {
    expect(classifyGroupListing("Running restaurant business for sale in Lucknow. Funding available for the buyer."))
      .toEqual({ listingKind: "product", serviceCategory: null });
  });

  it("upgrades a durable legacy finance envelope before any retry", () => {
    const legacy = { ...buildGroupEnvelope({ ...input, portalKey: "mypropey" }), listing_kind: undefined } as unknown as ReturnType<typeof buildGroupEnvelope>;
    const normalized = normalizeGroupEnvelope({ ...legacy, section: "/properties" }, "mypropey");
    expect(normalized.listing_kind).toBe("service");
    expect(normalized.category).toBe("financial_services");
    expect(normalized.price).toBeNull();
  });

  it("requires the exact unpriced Financial Services capability before delivery", () => {
    expect(portalSupportsFinancialServices([FINANCIAL_SERVICE_CAPABILITY])).toBe(true);
    expect(portalSupportsFinancialServices(["property_listings"])).toBe(false);
    expect(portalSupportsFinancialServices(undefined)).toBe(false);
  });

  it("marks only a generated and safety-checked replacement picture as verified", () => {
    expect(buildGroupEnvelope({ ...input, portalKey: "pahlastep" }).generated_image_verified).toBe(true);
    expect(buildGroupEnvelope({ ...input, portalKey: "pahlastep", generatedImageUrl: null }).generated_image_verified).toBe(false);
  });
});

describe("Financial Services public readback", () => {
  const service = { listing_kind: "service" as const, service_category: "financial_services" as const, generated_image_verified: true, generated_image_url: "https://lh3.googleusercontent.com/d/finance-image", portal_key: "pahlastep", ad_uid: "IXA-20261121-FIN1" };
  const serviceUrl = "https://pahlastep.com/financial-services/3a7d570a-7f96-4ea8-8a2d-fe2c55b0dbb9";

  it("rejects the old Hospital page even when it returns HTML", () => {
    const result = assessGroupPublicationHtml({
      html: "<h1>Bridge Funding</h1><p>₹50 Cr</p>", finalUrl: "https://mypropey.com/listing/hospitals/4181e98c-d6a5-4c3f-a5ec-9205fce311d0", envelope: { ...service, portal_key: "mypropey" },
    });
    expect(result).toEqual({ live: false, reason: "financial_service_wrong_public_section" });
  });

  it("rejects sale price or checkout on a Financial Services page", () => {
    const result = assessGroupPublicationHtml({
      html: "<h1>Bridge Funding</h1><p>SALE PRICE ₹50 Cr</p><p>Representative service image</p>", finalUrl: serviceUrl, envelope: service,
    });
    expect(result).toEqual({ live: false, reason: "financial_service_price_or_checkout_visible" });
  });

  it("does not certify an accepted generated image until the public page displays it", () => {
    const result = assessGroupPublicationHtml({
      html: "<h1>Bridge Funding</h1><p>Eligibility: companies with ₹50 Cr+ Turnover</p>", finalUrl: serviceUrl, envelope: service,
    });
    expect(result).toEqual({ live: false, reason: "financial_service_generated_image_not_visible" });
  });

  it("passes an unpriced Financial Services page with eligibility facts and its disclosed image", () => {
    const result = assessGroupPublicationHtml({
      html: "<h1>Bridge Funding</h1><p>Eligibility: companies with ₹50 Cr+ Turnover</p><p>Ref: IXA-20261121-FIN1</p><figure><img src=\"https://lh3.googleusercontent.com/d/finance-image\"><figcaption>Representative service image</figcaption></figure>",
      finalUrl: serviceUrl, envelope: service,
    });
    expect(result).toEqual({ live: true, reason: "financial_service_publication_verified" });
  });

  it("rejects Price on request and a section landing page instead of a service detail", () => {
    expect(assessGroupPublicationHtml({
      html: "<h1>Bridge Funding</h1><p>Price on request</p>", finalUrl: serviceUrl, envelope: service,
    }).reason).toBe("financial_service_price_or_checkout_visible");
    expect(assessGroupPublicationHtml({
      html: "<h1>Financial Services</h1>", finalUrl: "https://mypropey.com/services/financial", envelope: { ...service, portal_key: "mypropey" },
    }).reason).toBe("financial_service_wrong_public_section");
  });

  it("does not mistake a neutral placeholder and disclosure for the generated picture", () => {
    expect(assessGroupPublicationHtml({
      html: "<figure><img src=\"/assets/service-goldbridge.jpg\"><figcaption>Representative service image</figcaption></figure>",
      finalUrl: serviceUrl, envelope: service,
    }).reason).toBe("financial_service_generated_image_not_visible");
  });

  it("accepts the portal's stored approved copy of the verified generated picture", () => {
    const id = "3a7d570a-7f96-4ea8-8a2d-fe2c55b0dbb9";
    const hash = "a".repeat(64);
    expect(assessGroupPublicationHtml({
      html: `<p>Ref: IXA-20261121-FIN1</p><figure><img src="/storage/v1/object/public/listing-media/ai/${id}/approved-${hash}.png"><figcaption>Representative service image</figcaption></figure>`,
      finalUrl: serviceUrl, envelope: service,
    }).live).toBe(true);
  });

  it("requires property identity, headline, portal host and full CTA without service-only price rules", () => {
    const envelope = { listing_kind: "product" as const, generated_image_verified: false, portal_key: "mypropey", ad_uid: "IXA-20261124-PROP1", text: "3BHK flat\nSale price ₹85 lakh" };
    const html = "<h1>3BHK flat</h1><p>Sale price ₹85 lakh</p><p>Ref: IXA-20261124-PROP1</p><a href=\"https://walink.me/39obmh\">WhatsApp</a><p>+91-97172-20498 · director@innovexsis.com</p>";
    expect(assessGroupPublicationHtml({ html, finalUrl: "https://mypropey.com/listing/residential/123", envelope })).toEqual({ live: true, reason: "public_listing_verified" });
    expect(assessGroupPublicationHtml({ html: "<h1>3BHK flat</h1><p>Ref: IXA-20261124-PROP1</p>", finalUrl: "https://mypropey.com/listing/residential/123", envelope }).reason).toBe("public_listing_full_cta_missing");
    expect(assessGroupPublicationHtml({ html, finalUrl: "https://evil.example/listing/residential/123", envelope }).reason).toBe("public_listing_wrong_portal_host");
  });
});

const serviceUrlForTest = "https://mypropey.com/services/financial/3a7d570a-7f96-4ea8-8a2d-fe2c55b0dbb9";

describe("publication evidence and social labels", () => {
  it("counts only live verification, never a returned listing URL alone", () => {
    expect(groupPublicationVerified({ listing_url: serviceUrlForTest })).toBe(false);
    expect(groupPublicationVerified({ listing_url: serviceUrlForTest, live_verified_at: "2026-11-21T08:00:00Z" })).toBe(true);
    expect(groupPublicationVerified(null)).toBe(false);
  });

  it("labels finance campaigns as services and property campaigns as real estate", () => {
    expect(groupSocialHashtags({ listing_kind: "service" })).toEqual(["FinancialServices", "BusinessFunding"]);
    expect(groupSocialHashtags({ listing_kind: "product" })).toEqual(["RealEstate"]);
    expect(groupSocialHashtags({ listing_kind: "product", listing_topic: "jobs" })).toEqual(["Careers", "Hiring"]);
    expect(groupSocialHashtags({ listing_kind: "product", listing_topic: "business_sale" })).toEqual(["BusinessForSale", "Investment"]);
  });
});

describe("forward retry backoff", () => {
  it("grows bounded and caps at 6 hours", () => {
    expect(nextRetryDelayMinutes(1)).toBe(5);
    expect(nextRetryDelayMinutes(3)).toBe(60);
    expect(nextRetryDelayMinutes(99)).toBe(360);
    expect(MAX_FORWARD_ATTEMPTS).toBe(5);
  });
});

describe("priority websites drain first", () => {
  it("puts MyPropey then PahlaStep ahead of other websites", async () => {
    const { sortForwardsByPriority } = await import("../wa-group-automation");
    const out = sortForwardsByPriority([
      { portal_key: "daretolaw" }, { portal_key: "pahlastepfb0c33a4" }, { portal_key: "h1bpivot" }, { portal_key: "mypropey" },
    ]).map(r => r.portal_key);
    expect(out).toEqual(["mypropey", "pahlastepfb0c33a4", "daretolaw", "h1bpivot"]);
  });
  it("rechecks a not-yet-connected website every 2 minutes", async () => {
    const { AWAITING_ROUTE_RECHECK_MINUTES } = await import("../wa-group-automation");
    expect(AWAITING_ROUTE_RECHECK_MINUTES).toBe(2);
  });
});

describe("listing image disclosure", () => {
  it("adds one honest representative-image disclosure", () => {
    const disclosed = withListingMediaDisclosure("3BHK flat in Dwarka");
    expect(disclosed).toContain(LISTING_MEDIA_DISCLOSURE);
    expect(withListingMediaDisclosure(disclosed)).toBe(disclosed);
  });
  it("describes finance artwork as a service image, never as property photos", () => {
    const disclosed = withListingMediaDisclosure("Bridge Funding and Working Capital Support");
    expect(disclosed).toContain("Representative service image");
    expect(disclosed).not.toContain("property photos");
    expect(withListingMediaDisclosure(disclosed)).toBe(disclosed);
  });
});

describe("listing image prompt", () => {
  it("keeps property facts but removes CTA, contact, email and URL text", () => {
    const subject = groupListingMediaSubject("3BHK flat in Dwarka, 1650 sq ft\n—\n📞 Phone / WhatsApp: +91-97172-20498\n✉️ director@innovexsis.com\nhttps://wa.me/919717220498\nRef: IXA-1");
    expect(subject).toContain("3BHK flat in Dwarka");
    expect(subject).not.toMatch(/97172|innovexsis|wa\.me|IXA/i);
  });
});

describe("missing group media repair", () => {
  it("repairs a missing picture at most three times with six-hour spacing", async () => {
    const { groupMediaRepairDue } = await import("../wa-group-automation");
    const now = Date.parse("2026-11-17T12:00:00Z");
    expect(groupMediaRepairDue({ envelope: { generated_image_url: null } }, now)).toBe(true);
    expect(groupMediaRepairDue({ envelope: { generated_image_url: "https://lh3.googleusercontent.com/d/image" } }, now)).toBe(false);
    expect(groupMediaRepairDue({ envelope: {}, media_repair_attempts: 8 }, now)).toBe(false);
    expect(groupMediaRepairDue({ envelope: {}, media_repair_attempts: 1, media_repair_attempted_at: "2026-11-17T10:00:00Z" }, now)).toBe(false);
    expect(groupMediaRepairDue({ envelope: {}, media_repair_attempts: 1, media_repair_attempted_at: "2026-11-17T05:00:00Z" }, now)).toBe(true);
  });
});

describe("final receiver failures", () => {
  it("never retries a portal content refusal during nightly recovery", async () => {
    const { finalGroupForwardFailure } = await import("../wa-group-automation");
    expect(finalGroupForwardFailure('portal returned 422: {"error":"not_a_genuine_listing"}')).toBe(true);
    expect(finalGroupForwardFailure("portal returned 500: temporary failure")).toBe(false);
    expect(finalGroupForwardFailure(null)).toBe(false);
    const { retryableGroupForwardFailureIds } = await import("../wa-group-automation");
    expect(retryableGroupForwardFailureIds([
      { id: "permanent", state: "failed", last_error: 'portal returned 422: {"error":"not_a_genuine_listing"}' },
      { id: "temporary", state: "failed", last_error: "portal returned 500: temporary failure" },
      { id: "settled", state: "sent", last_error: null },
    ])).toEqual(["temporary"]);
  });
});

describe("website receiver not built yet", () => {
  it("waits on 404/405 but not on other errors", async () => {
    const { receiverNotBuiltYet } = await import("../wa-group-automation");
    expect(receiverNotBuiltYet(404)).toBe(true);
    expect(receiverNotBuiltYet(405)).toBe(true);
    expect(receiverNotBuiltYet(401)).toBe(false);
    expect(receiverNotBuiltYet(500)).toBe(false);
  });
});

describe("groupPipelineConsumes", () => {
  it("lets a forwarder's ordinary chats fall through to the bot", async () => {
    const { groupPipelineConsumes } = await import("../wa-group-automation");
    // "approve abc123", "hi", menu taps: no bridge, no group label, no match.
    expect(groupPipelineConsumes({ fromBridge: false, groupRef: "", anyMatched: false })).toBe(false);
  });
  it("consumes a forwarded post that carries a group label even when filters reject it", async () => {
    const { groupPipelineConsumes } = await import("../wa-group-automation");
    expect(groupPipelineConsumes({ fromBridge: false, groupRef: "NCR REALTORS & ADVISOR", anyMatched: false })).toBe(true);
  });
  it("consumes bridge intake and matched posts", async () => {
    const { groupPipelineConsumes } = await import("../wa-group-automation");
    expect(groupPipelineConsumes({ fromBridge: true, groupRef: "", anyMatched: false })).toBe(true);
    expect(groupPipelineConsumes({ fromBridge: false, groupRef: "", anyMatched: true })).toBe(true);
  });
});

describe("seven listing integrity rules", () => {
  it("never certifies two different real advertisements against the same public listing", () => {
    expect(groupListingIdentityIsUnique("IXA-20261121-0GKR1", ["IXA-20261121-0GKR1", "IXA-20261121-IK2IQ"])).toBe(false);
    expect(groupListingIdentityIsUnique("IXA-20261121-0GKR1", ["IXA-20261121-0GKR1"])).toBe(true);
    expect(groupListingIdentityIsUnique("IXA-20261121-0GKR1", ["IXA-20261121-0GKR1", null])).toBe(false);
    expect(groupListingIdentityIsUnique("IXA-20261121-0GKR1", [])).toBe(false);
    expect(groupListingIdentityIsUnique(null, [])).toBe(false);
  });

  it("never freshly resends an accepted row, even when its listing link is missing", () => {
    expect(groupFreshDeliveryAllowed("sent")).toBe(false);
    expect(groupFreshDeliveryAllowed("published")).toBe(false);
    expect(groupFreshDeliveryAllowed("pending")).toBe(true);
    expect(groupFreshDeliveryAllowed(undefined)).toBe(true);
  });

  it("accepts the registered portal's www redirect but never an unrelated host", () => {
    const envelope = { listing_kind: "service" as const, service_category: "financial_services" as const, generated_image_verified: true, generated_image_url: "https://lh3.googleusercontent.com/d/finance-image", portal_key: "mypropey", ad_uid: "IXA-20261121-0GKR1" };
    const html = '<p>IXA-20261121-0GKR1</p><img src="https://lh3.googleusercontent.com/d/finance-image"><p>Representative service image</p>';
    expect(assessGroupPublicationHtml({ html, finalUrl: "https://www.mypropey.com/services/financial/4129026d-72ce-4b7e-9e91-557da6375998", envelope }).live).toBe(true);
    expect(assessGroupPublicationHtml({ html, finalUrl: "https://evil.mypropey.com/services/financial/4129026d-72ce-4b7e-9e91-557da6375998", envelope }).live).toBe(false);
  });
  const financeInput = {
    sourceId: "source-1", portalKey: "pahlastep", groupRef: "Real group", section: "/properties",
    text: "Bridge Funding and Working Capital Support", forwarder: "919956999969", wamId: "reader:real-1",
    hasMedia: true, mediaType: "image", generatedImageUrl: "https://lh3.googleusercontent.com/d/verified-image",
  };

  it("1. drains pending listings when no new inbound work arrives", () => {
    expect(shouldDrainGroupQueueOnIdle(false)).toBe(true);
    expect(shouldDrainGroupQueueOnIdle(true)).toBe(false);
  });

  it("2. requires explicit verified media, not merely an image URL", () => {
    const unproven = buildGroupEnvelope(financeInput);
    expect(unproven.generated_image_verified).toBe(false);
    expect(groupEnvelopeDeliveryMediaReady(unproven)).toBe(false);
    const verified = buildGroupEnvelope({ ...financeInput, generatedImageVerified: true });
    expect(verified.generated_image_verified).toBe(true);
    expect(groupEnvelopeDeliveryMediaReady(verified)).toBe(true);
    expect(buildGroupEnvelope({ ...financeInput, generatedImageUrl: "https://example.com/untrusted.png", generatedImageVerified: true }).generated_image_verified).toBe(false);
  });

  it("3. refuses Financial Services publication without verified media", () => {
    const result = assessGroupPublicationHtml({
      html: "<h1>Bridge Funding</h1><p>Ref: IXA-20261121-FIN1</p>",
      finalUrl: "https://pahlastep.com/financial-services/3a7d570a-7f96-4ea8-8a2d-fe2c55b0dbb9",
      envelope: { listing_kind: "service", service_category: "financial_services", generated_image_verified: false, generated_image_url: "https://lh3.googleusercontent.com/d/unverified", portal_key: "pahlastep", ad_uid: "IXA-20261121-FIN1" },
    });
    expect(result).toEqual({ live: false, reason: "financial_service_verified_image_required" });
  });

  it("4. rejects the wrong portal, a redirect to another listing and duplicate visible copies", () => {
    const envelope = { listing_kind: "service" as const, service_category: "financial_services" as const, generated_image_verified: true, generated_image_url: "https://lh3.googleusercontent.com/d/finance-image", portal_key: "pahlastep", ad_uid: "IXA-20261121-FIN1" };
    const finalUrl = "https://pahlastep.com/financial-services/3a7d570a-7f96-4ea8-8a2d-fe2c55b0dbb9";
    const media = "<img src=\"https://lh3.googleusercontent.com/d/finance-image\"><figcaption>Representative service image</figcaption>";
    expect(assessGroupPublicationHtml({ html: `<p>IXA-20261121-FIN1</p>${media}`, finalUrl: finalUrl.replace("pahlastep.com", "mypropey.com"), envelope }).reason).toBe("financial_service_wrong_portal_host");
    expect(assessGroupPublicationHtml({ html: `<p>IXA-20261121-FIN1</p>${media}`, finalUrl, requestedUrl: "https://pahlastep.com/financial-services/103c1e62-78a5-4474-899e-0e903adcd6b9", envelope }).reason).toBe("financial_service_identity_redirect");
    expect(assessGroupPublicationHtml({ html: `<p>IXA-20261121-FIN1</p><p>IXA-20261121-FIN1</p>${media}`, finalUrl, envelope }).reason).toBe("financial_service_duplicate_listing_copy");
  });

  it("5. puts older unfinished maintenance ahead of newer history", () => {
    const sorted = sortGroupMaintenanceOldestFirst([
      { id: "new", updated_at: "2026-11-23T08:00:00Z" },
      { id: "old", updated_at: "2026-11-20T08:00:00Z" },
    ]);
    expect(sorted.map(row => row.id)).toEqual(["old", "new"]);
  });

  it("6. never replays held, rejected, unconsented or non-automatic listings", () => {
    const source = { enabled: true, consentConfirmed: true, autoPublish: true };
    expect(groupReplayAllowed({ ...source, state: "pending" })).toBe(true);
    expect(groupReplayAllowed({ ...source, state: "held" })).toBe(false);
    expect(groupReplayAllowed({ ...source, state: "rejected" })).toBe(false);
    expect(groupReplayAllowed({ ...source, state: "sending" })).toBe(false);
    expect(groupReplayAllowed({ ...source, autoPublish: false, approved: true, state: "pending" })).toBe(true);
    expect(groupReplayAllowed({ ...source, autoPublish: false, approved: true, consentConfirmed: false, state: "pending" })).toBe(false);
    expect(groupReplayAllowed({ ...source, autoPublish: false, state: "pending" })).toBe(false);
    expect(groupReplayAllowed({ ...source, consentConfirmed: false, state: "pending" })).toBe(false);
    expect(groupReplayAllowed({ ...source, autoPublish: false, state: "pending" })).toBe(false);
    expect(groupReplayAllowed({ ...source, state: "failed", lastError: "portal returned 422: refused" })).toBe(false);
  });

  it("7. releases held rows only for an enabled consenting automatic source and excludes synthetic sends", () => {
    expect(shouldReleaseHeldGroupPosts({ enabled: true, consentConfirmed: true, autoPublish: true })).toBe(true);
    expect(shouldReleaseHeldGroupPosts({ enabled: true, consentConfirmed: false, autoPublish: true })).toBe(false);
    expect(shouldReleaseHeldGroupPosts({ enabled: true, consentConfirmed: true, autoPublish: false })).toBe(false);
    expect(groupMessageIsSynthetic({ wamId: "zz-selftest-123", groupRef: "Real group" })).toBe(true);
    expect(groupMessageIsSynthetic({ wamId: "pilot-20261123090744", groupRef: "NCR REALTORS & ADVISOR" })).toBe(true);
    expect(groupMessageIsSynthetic({ wamId: "reader:real-456", groupRef: "Pilot training properties" })).toBe(false);
    expect(groupMessageIsSynthetic({ wamId: "reader:real-123", groupRef: "Real group" })).toBe(false);
  });
});

```

---
## Carried forward from v93

Owner-approved 23 November 2026. Carry forward v92 and every earlier safeguard.
Implement locally, test, publish, then return the signed v93 acknowledgement with
same-host live proof where public. Delivery of this file is not adoption proof.

## A. Watched-group continuity (mandatory)

- Run reader bundle 1211270a or newer. On wake/reconnect, capture every enabled,
  consent-confirmed watched-group post since the saved checkpoint (48-hour bounded
  WhatsApp history), hold posts until the watch list loads, and upload until signed
  Command Center acknowledgement. Never drop backlog or treat connected as capture proof.
- Keep the original advertiser and original group artwork private. OCR is temporary;
  public pages receive masked factual text and a newly generated/approved Innovexsis
  image only. Report the latest captured post, delivery and live readback separately.
- Reuse the existing reader, delivery and recovery jobs. Do not add another cron.
- Valid posts are automatically classified, approved and published without a manual-review
  step. Invalid/unsupported/unverified items receive automatic safety holds; never bypass
  provider consent, security, payment or live-delivery proof.

## B. One post, one canonical portal, one relevant section

- Collapse aliases and overlapping rules before delivery: pahlastepfb0c33a4 and
  pahlastep are the same destination. A source ad_uid must never produce multiple
  homepage sections or duplicate listings on one canonical portal.
- Each portal shows only its industry-relevant topics. MyPropey = property + finance;
  PahlaStep = property + businesses/assets + finance; H1B Pivot = jobs; DareToLaw =
  legal services. The explicit cross-portal exception is finance on MyPropey and
  PahlaStep only. Future portals declare their own topics instead of sharing everything.
- Financial Services remain unpriced enquiry-only Services, never products, property,
  Hospitals or checkout. Jobs use workplace imagery; business sales use business scenes;
  neither may fall through to a property photograph.
- Preserve additive envelope fields listing_topic and short_description. Receivers stay
  backward compatible with older envelopes and dedupe by ad_uid before any insert/update.

## C. Install the reusable newest-first visual rails

Create src/lib/listing-discovery.ts exactly from this browser-safe implementation:

```ts
import { groupListingShortDescription, groupListingTopic, type GroupListingTopic } from "./wa-group-automation";

export interface ListingRailItem {
  id: string;
  /** Stable source reference; preferred for cross-section duplicate removal. */
  adUid?: string | null;
  title: string;
  text?: string | null;
  shortDescription?: string | null;
  imageUrl?: string | null;
  imageAlt?: string | null;
  imageDisclosure?: string | null;
  href: string;
  publishedAt?: string | null;
  topic?: GroupListingTopic | null;
  /** Public receivers set false for drafts, held posts and unapproved copies. */
  isPublic?: boolean;
}

export interface ListingRailGroup {
  topic: GroupListingTopic;
  title: string;
  description: string;
  items: Array<ListingRailItem & { shortDescription: string }>;
}

const GROUPS: Record<GroupListingTopic, { title: string; description: string }> = {
  real_estate: { title: "Properties", description: "Homes, plots and commercial spaces with their latest approved details." },
  business_sale: { title: "Businesses & assets", description: "Businesses and digital assets offered for their next owner." },
  financial_services: { title: "Financial Services", description: "Funding, loans and M&A support. Enquiry only; eligibility and terms apply." },
  jobs: { title: "Jobs & opportunities", description: "Current roles and work opportunities in one dedicated section." },
  legal_services: { title: "Legal Services", description: "Legal support and professional services, kept separate from property and products." },
  general: { title: "Other opportunities", description: "Other approved opportunities that fit this portal's audience." },
};

const ORDER: GroupListingTopic[] = ["real_estate", "business_sale", "financial_services", "jobs", "legal_services", "general"];
const PORTAL_TOPICS: Record<string, GroupListingTopic[]> = {
  mypropey: ["real_estate", "financial_services"],
  pahlastep: ["real_estate", "business_sale", "financial_services", "general"],
  pahlastepfb0c33a4: ["real_estate", "business_sale", "financial_services", "general"],
  h1bpivot: ["jobs"],
  daretolaw: ["legal_services"],
};

export function allowedListingTopics(portalKey: string): GroupListingTopic[] {
  return PORTAL_TOPICS[portalKey] ?? [...ORDER];
}

function safeLink(value: string | null | undefined): value is string {
  return typeof value === "string" && (/^https:\/\//i.test(value) || (/^\//.test(value) && !value.startsWith("//")));
}

export function isSyntheticPublicListing(item: Pick<ListingRailItem, "adUid" | "title" | "text">): boolean {
  const marker = `${item.adUid ?? ""}\n${item.title}\n${item.text ?? ""}`;
  return /(?:E2ETEST|synthetic|pilot)/i.test(item.adUid ?? "")
    || /(?:^E2E TEST LISTING\b|Fresh automated listing verification\s+\d+)/im.test(marker);
}

/**
 * Convert already-public rows into one stable set of homepage sections. No AI,
 * invented facts or cross-portal media: copy and images come from each row.
 */
export function buildListingServiceRails(items: ListingRailItem[], portalKey: string): ListingRailGroup[] {
  const allowed = new Set(allowedListingTopics(portalKey));
  const seen = new Set<string>();
  const rows = items
    .filter(item => item.isPublic !== false && !isSyntheticPublicListing(item) && safeLink(item.href) && (!item.imageUrl || safeLink(item.imageUrl)))
    .map((item, index) => {
      const topic = item.topic ?? groupListingTopic(`${item.title}\n${item.text ?? ""}`);
      return { item, index, topic };
    })
    .filter(entry => allowed.has(entry.topic))
    .sort((a, b) => {
      const aTime = Date.parse(a.item.publishedAt ?? "") || 0;
      const bTime = Date.parse(b.item.publishedAt ?? "") || 0;
      return bTime - aTime || a.index - b.index;
    })
    .filter(({ item }) => {
      const key = item.adUid?.trim() || item.href || item.id;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });

  return ORDER.flatMap(topic => {
    const matching = rows.filter(entry => entry.topic === topic).slice(0, 12);
    if (!matching.length) return [];
    const group = GROUPS[topic];
    return [{
      topic,
      ...group,
      items: matching.map(({ item }) => ({
        ...item,
        topic,
        shortDescription: groupListingShortDescription(item.shortDescription || item.text || item.title),
      })),
    }];
  });
}

```

Create src/components/public/ListingServiceRails.tsx exactly from this implementation:

```tsx
import { useEffect, useId, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, ImageOff } from "lucide-react";
import { buildListingServiceRails, type ListingRailGroup, type ListingRailItem } from "@/lib/listing-discovery";

/** Reusable public-homepage pattern: grouped, newest-first, accessible horizontal rails. */
export function ListingServiceRails({ items, portalKey }: { items: ListingRailItem[]; portalKey: string }) {
  const groups = buildListingServiceRails(items, portalKey);
  const id = useId();
  if (!groups.length) {
    return <p role="status" className="rounded-lg border border-dashed border-border p-6 text-sm text-muted-foreground">No approved listings are available in this portal’s services right now.</p>;
  }
  return <div className="space-y-10">{groups.map(group => <ListingRail key={group.topic} group={group} id={`${id}-${group.topic}`} />)}</div>;
}

function ListingRail({ group, id }: { group: ListingRailGroup; id: string }) {
  const rail = useRef<HTMLDivElement>(null);
  const [paused, setPaused] = useState(false);
  const move = (direction: 1 | -1) => {
    const node = rail.current;
    if (!node) return;
    const distance = Math.max(280, Math.round(node.clientWidth * 0.82));
    const atEnd = node.scrollLeft + node.clientWidth >= node.scrollWidth - 8;
    node.scrollTo({ left: direction === 1 && atEnd ? 0 : node.scrollLeft + distance * direction, behavior: "smooth" });
  };

  useEffect(() => {
    if (paused || group.items.length < 2 || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") move(1);
    }, 5000);
    return () => window.clearInterval(timer);
  }, [paused, group.items.length]);

  return (
    <section aria-labelledby={id} className="min-w-0">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div className="max-w-2xl">
          <h2 id={id} className="font-display text-2xl font-bold tracking-tight">{group.title}</h2>
          <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{group.description}</p>
        </div>
        {group.items.length > 1 && <div className="flex gap-2" role="group" aria-label={`Move through ${group.title}`}>
          <button type="button" onClick={() => move(-1)} className="inline-flex size-11 items-center justify-center rounded-full border border-border bg-card text-foreground hover:bg-muted" aria-label={`Previous ${group.title} cards`}><ArrowLeft className="size-4" /></button>
          <button type="button" onClick={() => move(1)} className="inline-flex size-11 items-center justify-center rounded-full border border-border bg-card text-foreground hover:bg-muted" aria-label={`Next ${group.title} cards`}><ArrowRight className="size-4" /></button>
        </div>}
      </div>
      <div
        ref={rail}
        tabIndex={0}
        aria-label={`${group.title}, newest first`}
        aria-live="off"
        onPointerEnter={() => setPaused(true)}
        onPointerLeave={() => setPaused(false)}
        onFocus={() => setPaused(true)}
        onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setPaused(false); }}
        onTouchStart={() => setPaused(true)}
        onTouchEnd={() => setPaused(false)}
        className="flex snap-x snap-mandatory gap-4 overflow-x-auto scroll-smooth pb-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {group.items.map((item, index) => <ListingCard key={item.adUid || item.id} item={item} newest={index === 0} />)}
      </div>
    </section>
  );
}

function ListingCard({ item, newest }: { item: ListingRailGroup["items"][number]; newest: boolean }) {
  const [imageFailed, setImageFailed] = useState(false);
  return (
    <article className="w-[17rem] shrink-0 snap-start overflow-hidden rounded-xl border border-border bg-card shadow-sm sm:w-[19rem]">
      <a href={item.href} className="group flex h-full flex-col focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
        <figure className="relative bg-muted">
          {item.imageUrl && !imageFailed ? (
            <img src={item.imageUrl} alt={item.imageAlt || item.title} loading="lazy" width="304" height="176" onError={() => setImageFailed(true)} className="h-44 w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]" />
          ) : (
            <div className="flex h-44 w-full flex-col items-center justify-center gap-2 text-sm text-muted-foreground"><ImageOff className="size-6" /><span>{imageFailed ? "Image unavailable" : "Approved image pending"}</span></div>
          )}
          {newest && <span className="absolute left-3 top-3 shrink-0 whitespace-nowrap rounded-full bg-primary px-2.5 py-1 text-[11px] font-semibold text-primary-foreground">Newest</span>}
          {item.imageDisclosure && <figcaption className="px-4 pt-2 text-[11px] leading-relaxed text-muted-foreground">{item.imageDisclosure}</figcaption>}
        </figure>
        <div className="flex flex-1 flex-col p-4">
          <h3 className="line-clamp-2 font-display text-lg font-semibold leading-snug">{item.title}</h3>
          <p className="mt-2 line-clamp-3 flex-1 text-sm leading-relaxed text-muted-foreground">{item.shortDescription}</p>
          <div className="mt-4 flex items-center justify-between gap-3 border-t border-border pt-3 text-xs">
            {item.publishedAt ? <time dateTime={item.publishedAt} className="text-muted-foreground">Added {item.publishedAt.slice(0, 10)}</time> : <span />}
            <span className="inline-flex items-center gap-1 font-semibold text-primary">View details <ArrowRight className="size-3.5" /></span>
          </div>
        </div>
      </a>
    </article>
  );
}

```

Create src/lib/listing-discovery.test.ts and run it with the existing portal tests:

```ts
import { describe, expect, it } from "vitest";
import { allowedListingTopics, buildListingServiceRails, type ListingRailItem } from "./listing-discovery";

const property: ListingRailItem = {
  id: "property-old", adUid: "IXA-PROPERTY", title: "3BHK flat for sale in Gomti Nagar",
  text: "3BHK flat for sale in Gomti Nagar, asking price ₹85 lakh\n—\nInnovexsis Consulting",
  imageUrl: "https://lh3.googleusercontent.com/d/approved-property", href: "/properties/property-old", publishedAt: "2026-11-20T10:00:00Z",
};
const finance: ListingRailItem = {
  id: "finance-new", adUid: "IXA-FINANCE", title: "Bridge Funding & Working Capital Support",
  text: "Bridge Funding & Working Capital Support for companies with ₹50 Cr+ turnover", topic: "financial_services",
  imageUrl: "https://lh3.googleusercontent.com/d/approved-finance", imageDisclosure: "Representative service image", href: "/services/financial/finance-new", publishedAt: "2026-11-23T05:00:00Z",
};
const job: ListingRailItem = {
  id: "job", title: "Hiring a visa sponsorship coordinator", text: "Hiring a visa sponsorship coordinator. Apply now for this full-time role.", topic: "jobs",
  imageUrl: "https://lh3.googleusercontent.com/d/approved-job", href: "/jobs/job", publishedAt: "2026-11-22T05:00:00Z",
};

describe("portal-specific listing service rails", () => {
  it("keeps MyPropey to property and finance while excluding jobs", () => {
    expect(allowedListingTopics("mypropey")).toEqual(["real_estate", "financial_services"]);
    const groups = buildListingServiceRails([property, finance, job], "mypropey");
    expect(groups.map(group => group.topic)).toEqual(["real_estate", "financial_services"]);
    expect(groups.flatMap(group => group.items).some(item => item.id === "job")).toBe(false);
  });

  it("keeps H1B Pivot to jobs and does not borrow property or finance listings", () => {
    const groups = buildListingServiceRails([property, finance, job], "h1bpivot");
    expect(groups).toHaveLength(1);
    expect(groups[0]?.topic).toBe("jobs");
    expect(groups[0]?.items[0]?.id).toBe("job");
  });

  it("orders every section newest-first and removes a repeated source ad", () => {
    const duplicate = { ...property, id: "property-duplicate-newer", publishedAt: "2026-11-23T06:00:00Z" };
    const groups = buildListingServiceRails([property, finance, duplicate], "pahlastep");
    const properties = groups.find(group => group.topic === "real_estate")?.items ?? [];
    expect(properties).toHaveLength(1);
    expect(properties[0]?.id).toBe("property-duplicate-newer");
    expect(groups.find(group => group.topic === "financial_services")?.items[0]?.id).toBe("finance-new");
  });

  it("uses only concise listing facts, not the appended contact block", () => {
    const groups = buildListingServiceRails([property], "mypropey");
    expect(groups[0]?.items[0]?.shortDescription).toBe("3BHK flat for sale in Gomti Nagar, asking price ₹85 lakh");
    expect(groups[0]?.items[0]?.shortDescription).not.toContain("Innovexsis Consulting");
  });

  it("excludes synthetic verification listings from every public rail", () => {
    const groups = buildListingServiceRails([
      { ...property, id: "e2e", adUid: "reader-e2e", title: "E2E TEST LISTING +91-0000000000" },
      { ...property, id: "verification", adUid: "reader-verification", text: "Fresh automated listing verification 1794937943182" },
    ], "mypropey");
    expect(groups).toEqual([]);
  });

  it("never treats a draft or an insecure image URL as public rail content", () => {
    const groups = buildListingServiceRails([
      { ...property, id: "draft", adUid: "draft", isPublic: false },
      { ...property, id: "bad-image", adUid: "bad-image", imageUrl: "http://unsafe.example/image.jpg" },
    ], "mypropey");
    expect(groups).toEqual([]);
  });
});

```

## D. Homepage data wiring (each public portal)

- Replace duplicated/static service-card grids below each key service with
  <ListingServiceRails items={publicItems} portalKey="<canonical-key>" />.
  Keep the portal's own design tokens, product name, content and data boundaries.
- Map only already-public/approved rows; the supplied helper excludes legacy E2E/synthetic
  verification listings. Supply stable id/adUid, title, factual text, approved image URL +
  honest disclosure, working detail href, publishedAt and topic.
  Never use original group artwork, another portal's picture, fabricated availability,
  an AI-rewritten fact, or a screenshot as the property image.
- Sort newest approved first, cap each rail at 12, and keep one section per service kind.
  Cards include image, short factual description and detail link; finance has no price.
- New records join through the existing public query invalidation/realtime path. Where
  no such path exists, revalidate only on navigation/focus or at a bounded interval while
  the tab is visible. No per-card polling, no new schedule and no paid AI rewrite.
- Rotation pauses on hover/focus/touch and for prefers-reduced-motion; manual previous/next
  controls and keyboard scrolling remain. Missing images and empty services are honest.

## E. Required proof

1. Run the supplied tests plus existing group-receiver, privacy and finance tests.
2. Publish the portal itself and return signed v93 adoption; a command acknowledgement
   or a committed markdown file is not implementation.
3. On the same public host, verify each relevant service appears once, cards scroll
   horizontally, newest records appear first, descriptions/images are visible, and a new
   approved record appears without a duplicate or wrong-industry cross-post.
4. Return timestamped desktop/mobile evidence. Until then report awaiting_adoption or
   awaiting_live_proof, never complete.

---
## Carried forward from v92

Owner-approved 23 November 2026. Carry forward v91 and every earlier safeguard.
Implement locally, test, publish, then return the signed v92 acknowledgement with
same-host live proof where public.

## A. One release every 24 hours (permanent cost rule)

- Accumulate routine policy, code, configuration, connector and repair updates into
  ONE compiled release per version and run the fleet release once every 24 hours.
- Plan every eligible portal in that release, but keep repository writes idempotent.
  Do not run overlapping patch, version-heal or routine republish schedules.
- Portals already awaiting signed adoption must not be downloaded, committed or
  republished again by each release. Retry failed delivery with a bounded attempt
  count; report exhausted failures instead of polling forever.
- Do not republish when nothing changed. A delivery, an acknowledgement and live
  publication remain three separate evidence states.

## B. Urgent exceptions and local ownership

- Only urgent security, consent, payment, workspace-transfer and accepted-delivery
  recovery may bypass the daily release. Ordinary audits, scans, maintenance and
  policy changes may not claim urgency to bypass batching.
- The existing three-day cadence still applies to non-delivery scans and audits.
  The daily fleet release is the sole specific exception for routine portal updates.
- Each portal implements and tests its own local changes. Command Center delivery
  is never proof of adoption; signed v92 acknowledgement and same-host live proof
  remain mandatory before reporting completion.

---
## Carried forward from v91

Owner-approved 22 November 2026. Carry forward v90 and every earlier safeguard.
Implement locally, test, publish, then return the signed v91 acknowledgement with
same-host live proof where public.

## A. Approved categories (permanent, every Innovexsis public portal)

- Every business-initiated service, onboarding, lead, alert, menu, campaign,
  image or video WhatsApp message must use a live-approved UTILITY template.
- OTP alone uses its dedicated live-approved AUTHENTICATION template. Payment
  messages must also use their live-approved UTILITY templates.
- Never send a MARKETING template. There is no interactive-menu exemption,
  media-header bypass, environment-name override or utility-routing kill-switch.
- Verify status=APPROVED and category=UTILITY/AUTHENTICATION with the provider,
  cached across recipients. If proof is unavailable or the only target needs
  unsupported components, refuse locally without calling the message endpoint.

## B. Utility-safe content (permanent)

- Utility bodies contain only requested operational updates, references and
  service help. Never relabel promotional offers, FOMO, prospect enrichment,
  prices or campaign copy as a utility notification.
- Promotional campaigns remain on their legitimate email/social channels. After
  a customer replies, normal service-window messages and interactive menus may
  continue; a business-initiated template failure never proves a service window.
- Use the shared three-variable project_status_update when live-approved:
  recipient name, Innovexsis source, requested service-update detail.

## C. Delivery proof and recovery

- Keep durable request IDs, shared-sender consent, suppression checks and atomic
  claims. Acceptance is not delivery; real minimized callbacks remain required.
- Run the WhatsApp recovery queue before slow CRM/Sheet work so a funded wallet
  is probed within the existing delivery schedule without adding a cron or AI.

---

## Carried forward from v90

Owner-approved 22 November 2026. Carry forward v89 and every earlier safeguard.
Implement locally, test, publish, then return the signed v90 acknowledgement with
same-host live proof where public.

## A. Sync-key gate (permanent)

- Command Center sends updates/commands only to portals that have passed a signed
  sync-key check (a signed heartbeat). Send your signed heartbeat first; until then
  you are listed as blocked, not updated.

## B. WhatsApp delivery receipts (permanent)

- Portals receiving WhatsApp provider callbacks relay ONLY minimized receipts to
  POST https://command.innovexsis.com/api/public/portal/wa-receipts, signed with
  X-Sync-Signature (hex HMAC-SHA256 of the raw body, this portal's sync key).
- Body: { portal_key, signed_at (within 5 min), receipts: [1..100 of
  { event_id, provider_message_id, state: sent|delivered|read|failed, provider_ts, error_code? }] }.
  No phone numbers, message text, media, templates or provider keys.
- 200 means stored, not delivered. Retry 5xx/timeouts with backoff; stop on 400/401/403.
- The weekly audit flags any receipt-relaying portal with no receipt in 24 hours.

## C. OpenRouter free models only (permanent)

- Use only model ids ending in ":free"; never OpenRouter images; a 402 skips to the
  next free provider and is never retried or escalated as a top-up request.

## D. Three-day cadence for every non-delivery job (permanent)

- Every scheduled job that runs more than once every three days moves to every three
  days, unless it delivers customer messages, payments, lead replies, publishing or
  portal pushes; those stay as frequent as delivery needs and are idle-gated.

## E. WhatsApp reader catch-up (permanent)

- A phone/linked-device reader that wakes up must capture every message received
  since its last saved checkpoint (including replayed history), hold posts that
  arrive before its group list loads instead of dropping them, and keep uploading
  until Command Center acknowledges every saved post.

---

## Carried forward from v89

Owner-approved 22 November 2026. Carry forward v88 and every earlier safeguard.
Implement locally, test, publish, then return the signed v89 acknowledgement with
same-host live proof where public. Delivery alone is never adoption or savings.

## A. Cost saving is the top rule before every task

- Before starting ANY task, first record the cheapest safe implementation path:
  reuse existing code/data/connections and approved media; prefer deterministic
  checks and authorised free/external specialists; batch related work; avoid new
  scans, providers, schedules and duplicate implementation unless evidence needs them.
- Lovable handles UI/UX and final verified implementation. Research, read-only
  audits, search, analysis, SEO and coding drafts use the ranked specialist lane.
- Cost priority never overrides security, consent, tenant isolation, provider
  terms, accepted delivery, payments, data continuity or test coverage. Do not
  change model quality or start paid spend as a hidden cost measure.

## B. Extend the existing three-day job; do not add another scanner

- Use the existing credit-independence verification job at 15 4 */3 * * (or the
  portal's equivalent existing three-day audit). Do not create a parallel cron.
- Use bounded reads of idle-gate status, cron health, recent AI routing evidence
  and pending portal commands. Make no AI call for the audit itself.
- Automatically re-enable the existing idle gate if it is disabled. Expire only
  pending commands whose own deadline passed. Coalesce only exact duplicate
  pending copies of known idempotent repair commands, keeping the oldest copy.
- Never alter dispatched, accepted, acknowledged or failed work. Never expire or
  coalesce lead, message, payment, consent or other delivery commands by similarity.
  Guard every cleanup update on status=pending so concurrent dispatch wins safely.
- Persist a secret-free audit result and list repeated failures/paid fallback as
  review findings, not automatic savings. Compare equivalent successful work and
  recorded deductions after billing ingestion before claiming actual savings.

---

## Carried forward from v88

Owner-approved 22 November 2026. Carry forward v87 and every earlier safeguard.
Implement locally, test, publish, then return the signed v88 acknowledgement with
same-host live proof where public. Client linking alone is never applicant proof.

## A. One provider callback, reused safely by every portal

- In the shared Google Search Console and LinkedIn OAuth apps, register ONLY
  https://connector-gateway.lovable.dev/api/v1/app-users/oauth2/callback
  as the App User Connector authorized redirect URI. Never register a portal,
  preview, published-app or custom-domain URL for this flow.
- Each portal still has its own return endpoint. The gateway sends that endpoint
  a one-time completion code; it is NOT the redirect URI configured at Google or
  LinkedIn. Do not add a forwarder that copies provider query parameters elsewhere.
- Reuse the existing provider apps across portals. Link each workspace App User
  Connector client to each project with offline access enabled. Do not create a
  new provider app per portal or copy another workspace's client secret.
- Publish the Google OAuth app (not Testing), otherwise Google can disconnect
  applicants every seven days. Keep scopes minimal and preserve customer consent.

## B. Remove the shared 100-secret-cap recurrence

- If a client link exceeds the runtime secret limit, relocate only provider-pool
  keys whose readers already support the encrypted vault. Never overwrite a
  different vault value: choose the next free numbered slot, verify exact decrypted
  readback, then remove only the runtime copy. Connector slots stay in runtime.
- Never delete an unverified key, weaken connector identity separation, or treat
  runtime capacity as a vault limit. Do not ask again for a key already reusable
  from the encrypted vault.

## C. Consent is complete only after a real provider read

- Start consent with the authenticated user's stable UUID and the provider's declared
  scopes. Use a same-origin popup return page that posts only the one-time code.
- The opener exchanges the code server-side, verifies the connector, performs the
  provider's first real read, and only then saves the encrypted connection key and
  shows Connected. A failed or malformed first read is not a successful connection.
  A completion without a one-time code (including offline_access_allowed=false)
  is also not a connection: reject it, save nothing and require offline access.
- Store keys encrypted, scoped by authenticated user and connector, in a server-only
  table. Never use owner credentials, shared placeholder user IDs, browser storage,
  plaintext handles or popup closure as a fallback.
- Distinguish client_linked, consent_entry_ok, provider_consent_completed and
  live_provider_read_verified in health evidence. A redirect mismatch at consent
  entry is provider configuration; a credential_* 401 after connection is that
  customer's reconnect; other provider errors remain errors, not reconnects.
- Provider-data connections stay optional and never block registration, sign-in,
  services, check-in/out or Razorpay. Real applicant consent and refresh require a
  real authorised applicant; automated client linking must not claim that proof.

## D. Required regression and live checks

1. The provider authorization request uses the shared gateway callback; the portal
   return route is used only for the one-time completion code.
2. A failed first provider read neither saves the key nor shows Connected.
3. One applicant cannot read, overwrite or disconnect another applicant's handle.
4. Capacity relocation preserves exact readback and never overwrites another key.
5. Run one real Google and LinkedIn applicant consent, refresh and provider read
   where an authorised test account exists; otherwise keep that exact check open.

## E. Three-day credit-saving cadence

- Move scans, audits, health checks and maintenance that currently run daily or
  more often to ONE staggered run every three days (day-of-month */3). Do not
  accelerate existing weekly jobs. Names containing daily/hourly are legacy labels;
  verify the stored expression before and after each change.
- Preserve transactional queues and the timing required for accepted delivery,
  payments, consent, security and data continuity. Keep idle gates, bounded batches
  and single-flight leases. Pause only proven duplicate schedules; never pause an
  accepted lead, message, payment or publishing drain to save credits.
- Safe credit-saving recommendations are standing pre-approved. Implement them
  automatically, but report actual execution/readback separately from estimated or
  cash savings. Do not start a paid auditor or change provider/model quality.

---

## Carried forward from v87

Owner-approved 22 November 2026. This release carries forward v86 (and through it
v85/v84/v83) unchanged. Implement locally, run regression checks, publish, then return
the signed v87 acknowledgement with same-host live proof where public.

## A. External expertise first, Lovable implements last

- Route eligible research, search, analysis, SEO, coding drafts and read-only audits
  to the strongest authorised external specialist for that segment, using the current
  weekly benchmark and daily health evidence. Never replace the ranking with a fixed
  preference or a consumer-login automation.
- Use deterministic local checks before AI. Reuse existing authorised connections,
  free allowances, exact safe caches and approved media. Do not start paid spend or
  weaken provider terms, consent, privacy, tenant isolation or quality review.
- Lovable is the UI/UX and final implementation/verified-fix layer. Batch related
  repairs into one evidence-backed implementation cycle with exact acceptance criteria.
  Reuse existing modules and tests; avoid speculative rebuilds, repeated scans and
  unverified rework. A saving claim requires comparable before/after evidence.

## B. Control users and portals before expensive work

- Every owner-only AI, publishing, fleet, credential and administrative server action
  verifies the caller's server-side admin role. Hiding navigation is not authorization.
  Customer product, billing and service flows keep their existing tenant boundaries.
- Reserve each portal/user daily AI call atomically BEFORE any provider request. Lock
  the quota row or use an equivalent transaction, count every reservation, and update
  that same reservation with success/failure. Retries do not consume extra call slots.
- Fail closed with a retryable unavailable response when quota controls cannot be read.
  Invalid input is rejected before reservation. A missing or stalled reservation must
  never allow unlimited provider calls. Keep output/token bounds and bounded retries.
- Workspace owners/admins also configure member, project and workspace Build/Run limits
  and low-balance alerts in Lovable Usage limits & alerts. Portal code cannot create or
  replace those workspace controls.

## C. Keep runtime savings measured and safe

- Preserve idle-gated schedules, narrow selects, pagination, private brand-scoped
  realtime, edge caching only for visitor-identical public pages, Drive media reuse,
  bounded log retention and external read-only audit coverage.
- Do not disable an operational schedule merely because its name sounds frequent.
  Measure due work, executions and resource impact first. Do not pause databases,
  resize instances, delete rows, reduce freshness or change model quality from a single
  quiet snapshot or a generic free-tier advertisement.
- Report requested credits, recorded deductions, estimated savings and observed resource
  reductions separately. Delivery is not adoption; adoption is not live proof.

## D. Required regression checks

1. A signed-in non-admin cannot invoke owner AI generation through its server endpoint.
2. Two calls against a one-call daily allowance produce one reservation and one rejection.
3. Provider retries update the original reservation instead of inserting new calls.
4. Quota lookup failure returns unavailable and performs no external AI request.
5. The credit rule remains first in signed fleet policy and carries forward v86 audits.

---

## Carried forward from v86

Owner-approved 22 November 2026. This release carries forward v85 (and through it
v84/v83) unchanged. Implement locally, run regression checks, publish, then return
the signed v86 acknowledgement with same-host live proof where public.

## A. External observe, Lovable repair

- Use the signed externalAuditing policy. Existing authorised GitHub Fleet Audit,
  Google Search Console, Bing Webmaster, Semrush and Apify connections come first.
  Do not buy a new audit service or spend on ads/data without explicit approval.
- Move suitable daily/weekly public availability, performance, SEO/AEO, indexing,
  ranking, backlink, repository and read-only compliance scans to the independent
  auditor. Deterministic checks do not need an AI model. Use fresh external evidence
  before running an internal fallback scan.
- Auditors are read-only. Never give them customer data, portal writes, provider
  credential values, publishing rights, payment rights or authority to change bids,
  budgets, DNS, consent or tenant permissions.
- Keep authentication, consent, payments, messaging, publishing, lead delivery,
  database leases, idempotency, exact-time changes and operational retries internal.
  These are operational jobs, not scanning work, and must not be handed off.
- Accept external findings only through the signed fleet-audit ingest contract.
  Deduplicate by portal + root-cause key + evidence window. Lovable/local code only
  applies a safe recommended fix; fresh external or same-host readback closes it.

## B. One challenge map for every market and portal

Report these stable challenge codes in local health/heartbeat evidence where relevant:
- master:enrollment — no fresh signed master check-in or unhealthy sync.
- release:delivery — the current compiled plan or local task is not delivered.
- release:adoption — files arrived but signed local installation is absent.
- release:live_proof — signed installation exists but public same-host proof does not.
- measurement:no_fresh_metrics / measurement:no_target — measurement access or fresh
  Search Console/Bing/Semrush evidence is missing.
- search:<issue_key> — the same indexing, canonical, sitemap, crawl or metadata cause
  can be grouped across portals instead of rediscovered independently.

Preserve the portal's vertical/market, verified public identity and monitor-only mode.
A scoped one-portal external report must never be labelled a full-fleet audit.

## C. Never repeat the same root cause

For each shared cause, implement one local safeguard and a regression test that can
fail. Reuse the existing handler rather than adding a parallel cron or database path.
Gate frequent fallback scans with cron_has_work and skip them while fresh external
evidence covers the same target and check. Never create duplicate jobs.

After applying, report version, adoption time, public URL, audit coverage and unresolved
challenge codes truthfully. Delivery is not adoption; adoption is not publication;
publication is not a ranking improvement. Monitor-only portals report but are not written.

## D. Required regression checks

1. A shared search issue on Marketplace/PahlaStep also names other affected portals.
2. A one-project external report is partial, never full-fleet coverage.
3. Signed installation without same-host public proof remains open.
4. No external finding can trigger a write without the existing authorised safe-repair path.
5. No new daily/weekly scanner bypasses cost gates or duplicates an existing schedule.

---

## Carried forward from v85

Owner-approved 22 November 2026. This release carries forward v84 (and through it
v83) unchanged, and adds the items below. Implement locally, run the checks,
publish, then return the signed v85 acknowledgement with same-host live proof.

## A. Cursor is retired everywhere

- Remove every Cursor dependency: Cursor API clients, CURSOR_API_KEY /
  CURSOR_AI_BASE_URL / CURSOR_AI_MODEL lanes, ".cursor/rules" files, "cursor" task
  assignees and Cursor copy in dashboards or docs. Do not delete the runtime
  secret value itself; leave it unused so nothing breaks while it is removed.
- Engineering work (backend, debugging, refactor, tests, performance, security)
  goes to the strongest healthy provider for the "coding" segment, in the
  benchmark-plus-daily-health order from the shared AI segment policy. Free
  providers come first. Paid Lovable AI is never used for engineering segments.
- Master briefs now arrive with a specialist plan in .agent-tasks/plans/<task>.md.
  Use the plan as guidance only. Verify every file path against your own code.

## B. Daily search repairs must be handled locally and truthfully

Your command handler reported "unsupported_local_command" for
apply_search_remediation. Add a local handler that only repairs public SEO
defects in this portal's own code: self-referencing canonical, unique title and
description per public route, one H1, valid same-origin sitemap.xml, robots.txt that
references the sitemap and never opens private routes, and Open Graph/Twitter tags.
Keep noindex intent, approved names and content. After publishing, fetch the live
URL and ack the command only with that fresh readback. Otherwise report the exact
reason with retryable=false.

## C. Republish acknowledgements

A portal cannot publish its own Lovable deployment. For a republish command,
compare the live bundle with the latest committed build. If they match, ack with
same-host live proof. If not, ack once with status "awaiting_owner_publish",
retryable=false, so the master stops retrying and shows the owner which portal
needs a Publish click. Never claim publish_verified without fresh live proof.

---

## Carried forward from v84

Owner-approved 22 November 2026. This release carries forward v83 and adds the
new owner requirements. Implement locally in each compatible portal, run the
acceptance checks, publish, then return the signed v84 acknowledgement with
same-host live proof. Repository delivery or an agent accepting a task is not
adoption. MarTech is eligible again; its old monitor-only blocker is removed.

## Protected behavior and evidence

Preserve every v83 assignment and all product names, canonical URLs, routes,
content, permissions, tenant boundaries, integrations and business calculations.
Do not edit generated route trees, authentication/RLS, server contracts, payment
math, regulatory consent or private/public visibility as presentation work.
Make.com stays retired. Financial Services stay unpriced enquiry-only services.

Never invent metrics, ratings, reviews, prices, customer activity, search ranking,
citations or verification. Do not expose private/customer data in public charts.
Do not bump dates without a real content change, create thin city/keyword pages,
buy links, force AI-crawler access against privacy choices or guarantee rankings.

## 1. Summary-first visual portal experience

Above detailed homepage content, add an attractive, compact visual summary using
the existing semantic navy/gold/neutral design system and accessible charts/cards.
Use only real portal-appropriate data and label its source and time window. Useful
examples are actual service/category counts, published listing counts, completed
journey stages or verified operational health. If no meaningful data exists, show
a concise honest empty state and primary action, never demo numbers.

- Lead with one clear H1, primary task and 3–5 useful KPI/visual items; put charts
  and status before long catalogues, explanations and secondary promotions.
- Use simple bars/progress/donuts only when they aid a decision. Provide a text
  alternative, accessible labels, icon+text statuses, keyboard/focus support and
  reduced-motion behavior. No horizontal page overflow at 360/411px.
- Keep visual sections compact and lazy-load below-fold detail. Optimize the real
  LCP element, use explicit media dimensions and preserve SSR-readable content.
- Preserve the complete catalogue on its existing destination and all v83 compact
  navigation, drawer, safe-area, accessibility and financial-service safeguards.

Portal-specific summary direction:
- Public Innovexsis: verified product/service family counts and concise discovery.
- MarTech: real campaign/channel/publishing health available to the visitor's role;
  public visitors see only approved public service/category information.
- MyPropey: real published listing/service/category counts and property search;
  Financial Services remain unpriced and outside property/product charts.
- PahlaStep: real marketplace/service discovery counts without implying sale prices.
- DareToLaw: real service-category and legal-information discovery; retain prominent
  legal-information/not-advice and advocate-advertising boundaries.
- H1B/AlternateVisa: real published destination/guide/plan readiness information;
  preserve official sources, checked dates and sub-program identity.
- Social Growth: publishing/attention health before detailed charts; label capped
  or all-time windows truthfully and keep role-filtered data private.
- Apply Compass: real local readiness/document counts; distinguish readiness checks
  from submitted applications and preserve disconnected/preview disclosures.

## 2. Four-to-five-step customer journeys

Map registration, login/logout, service use, check-in/out and Razorpay journeys.
Remove duplicate screens and redundant data entry so each primary journey finishes
in at most four-to-five clear steps where feasible. Preserve deep links and recovery.

1. Discover/choose the service or sign-in method.
2. Provide only required details and mandatory privacy consent.
3. Complete genuine provider/security/payment confirmation.
4. Show the verified result and next action; five steps is the maximum, not a target.

Automatically advance immediately after real authentication, OTP/CAPTCHA where
required, email verification, server confirmation or Razorpay webhook/signature
verification. Never require an administrator to move a confirmed customer forward.
Never fabricate verification, skip consent/credentials, mark an uncertain payment
successful, weaken tenant checks or auto-replay an uncertain Razorpay payment.
Pending, failed, cancelled, expired and retry states must remain clear and safe.
Logout must clear the local session and return to a useful public destination.

Test signed-out, signed-in, failure, retry and success paths on mobile and desktop.
Verify that a real confirmed journey advances without a manual admin action and
that an unconfirmed journey cannot advance. Preserve existing payment calculations,
mandatory privacy checkbox, dual-portal rules and any regulated verification.

## 3. Daily performance, accessibility and search self-healing

Add this work to the existing daily maintenance, not a duplicate cron family.
Use bounded, single-flight, idempotent background batches with durable progress,
a depth budget and work-gated follow-ups. Keep free-first provider routing and
provider quotas. A scheduler acknowledgement is never a completed audit.

Every day, for every eligible public portal:
- Measure mobile performance/accessibility and record actual performance, LCP and
  CLS when the provider returns them. Missing/provider-limited data stays unknown.
- Audit home plus rotating deeper public pages for HTTP, unique metadata, one H1,
  self-canonical, social tags, SSR content, valid sitemap/robots and accurate schema.
- Collect verified Google Search Console, Bing and Semrush evidence where access
  exists. Track clicks/impressions/position and AEO/GEO citation evidence without
  treating estimates as actual visits or declines as proof of causation.
- Queue only deterministic safe repairs within the existing fleet-write policy:
  public metadata/canonical/sitemap/robots defects and verified performance assets.
  Require fresh live readback before resolving an issue. Preserve noindex intent.
- Keep content quality, legal, ownership, DNS, credentials and ambiguous failures
  visible with their true status. Do not auto-rewrite approved identity or content.

SEM/PPC work is limited to keyword/landing-page/conversion-measurement readiness,
negative-keyword research and recommendations. Never create/launch a campaign,
spend, change bids/budgets or enable tracking without a connected account, explicit
approved budget, measurable conversion goal and required consent.

## 4. Automatic master implementation and recovery

The master delivers this compiled bundle, creates one durable portal/version
implementation task and uses the existing signed agent/delivery queue. Each portal
must preserve its own repository and data ownership. Do not create duplicate tasks
on retries. Delivery, agent acceptance, code adoption and live publication remain
separate states with readback after each stage.

After implementation, run focused and existing tests, browser-check the primary
journeys and visual summary, run mobile performance/accessibility measurements,
publish, and report changed files, scores, screenshots, live URL and limitations.
Then send the signed v84 applied_version acknowledgement and fresh same-host live
proof. Pending agents, missing acknowledgements or unverified publication stay open.


<!-- applied-by: MARTECH master | version: v121 | reason: loopback-self-heal | at: 2026-12-28T17:30:21.071Z -->
