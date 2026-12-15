# Methodology — Build Your Own AI Industry Intelligence Desk

**Evidence level:** Concept · Prompt builder

This artifact is a browser-local prompt builder and educational template, not a
live research system. It encodes a repeatable way for a small-business owner to
ask an AI assistant for an industry briefing while keeping source verification
and decisions in human hands.

## What the builder does

1. Accepts six configuration areas: business description and industry,
   geographic market, competitors, topics of interest, research priorities,
   reporting frequency, and preferred output format.
2. Normalizes list fields (splitting on new lines, commas, and semicolons;
   trimming; removing duplicates; capping each item at 160 characters and each
   list at 12 items).
3. Validates required text fields and length caps in memory, then assembles a
   plain-text prompt with `buildIntelligencePrompt()`.
4. Lets the visitor copy the prompt manually. The page never contacts an AI
   service, never submits a form to a server, never reads a customer list, and
   never stores inputs in a browser database.

## Input bounds

| Field | Rule |
| --- | --- |
| Business description | Required, 20–600 characters |
| Industry | Required, 2–120 characters |
| Geographic market | Required, 2–160 characters |
| Competitors and alternatives | Optional, up to 600 characters |
| Topics of interest | Optional, up to 600 characters |
| Extra priority notes | Optional, up to 240 characters |
| Reporting frequency | One-time, daily, weekly, or monthly |
| Preferred output format | Executive brief, narrative memo, triage table first, or email digest |

## Prompt design choices

- **Research window follows cadence.** Daily looks back about 24–48 hours; weekly
  looks back 7 days; monthly looks back 30 days; a one-time scan looks back 30
  days and flags upcoming deadlines. Each cadence also sets a deadline horizon.
- **Evidence labels are mandatory.** The prompt requires the assistant to label
  findings as VERIFIED FACT, ATTRIBUTED CLAIM, SPECULATION / ANALYSIS, or
  UNKNOWN / NOT VERIFIED, and to list a source URL and date for every finding.
- **Triage is explicit.** Every finding must be classified ACT NOW, MONITOR, or
  IGNORE. ACT NOW items require an action, a suggested owner role, and a
  deadline; MONITOR items require a trigger that would escalate them.
- **Practical implications only.** The prompt asks for consequences to revenue,
  costs, staffing, compliance, supply, customer demand, or competitive position,
  and requires rough effort and cost for recommended actions.
- **Human decision boundary.** The generated prompt instructs the assistant not
  to act, send, publish, or change accounts, and to end with a reminder that the
  briefing is a research draft rather than a decision.

## Limitations and honesty notes

- The example business ("Copper Kettle Bakery") is fictional and illustrative.
- The builder does not verify that any AI assistant actually follows every
  instruction. Model behavior, web access, and source quality vary.
- Date checks and source verification are instructions to the assistant and a
  checklist for the human reviewer; the page cannot confirm that a third-party
  assistant obeyed them.
- No claim is made about measured time savings or research accuracy. Evidence
  level `concept` reflects a transparent framework with an illustrative example,
  not a benchmarked deployment.
- This is not legal, tax, accounting, or investment advice. Owners should verify
  obligations with the relevant agency or a qualified professional.

## Attribution

Inspired by the AI-assisted editorial pipeline described in
[Who Gets to Build the Future?](https://elasticbanana.com/the-peel/who-gets-to-build-the-future/)
by Elastic Banana's *The Peel* (published 2026-12-15; checked 2026-12-15).
A public example of source-labeled, dated research appears in
[The Open Frontier's NSPM-19 dispatch](https://theopenfrontier.org/ledger/national-security-presidential-memorandum-nspm-19/)
(published 2026-12-15; checked 2026-12-15).
