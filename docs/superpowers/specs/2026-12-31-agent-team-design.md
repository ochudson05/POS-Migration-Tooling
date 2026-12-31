# Agent team for big venue jobs: design

Date: 2026-12-31. Status: approved and built 2026-12-31; trial on a real job still to do.

## Why

Big jobs (for example BMS Group) mix price changes, menu configuration, checks on the online store,
Uber Eats and DoorDash, and testing. One Claude working screen by screen takes about three times as
long as a simple job should. The user wants to chat to one manager, which hands the work out by itself
to several agents working at the same time, each able to use Chrome.

## Goals

- One chat. The user describes a job; the manager plans it, splits it, sends agents and reports back.
- The manager can send agents to investigate the best way to do something, make back office changes,
  check customer-facing sites, test, and draft emails.
- Agents run at the same time, each with its own context and Chrome tab.
- A capable model makes the decisions; cheaper models do routine work.
- Simple jobs finish faster than they do today.

## Not doing

- No custom app, API account or live dashboard.
- No watching each worker live (the user chose results over live view).
- No unattended or scheduled runs.

## Would count as failure

- Something goes live or reaches a customer without the user's yes.
- Two agents overwrite each other's changes.
- An agent reports a change as done without checking it saved.
- It is no faster than one chat.

## Approaches considered

| Approach | Trade-off |
|---|---|
| **One manager chat with role agents (chosen)** | Quickest to build, uses what exists. Results are visible more than live work. |
| A separate session per worker | Each can be watched and steered, but more to manage, and starting them needs the user's say-so. |
| Own app on the Claude Agent SDK | Most control and a live board. Far more work, billed by usage. |

The user picked the first.

## How it works

### The manager

A skill, `venue-manager`, turns the chat into the manager. The chat's own model is the manager's
model, so the user picks the strongest one in the app's model menu before starting.

For each job it:

1. Asks what it needs that it cannot find itself (orgs, venues, what changes, by when).
2. Writes a job sheet: one row per task with org, venue, role, status and result.
3. Shows the plan and the changes to be made, and gets a yes.
4. Sends agents, runs independent tasks side by side, and updates the sheet as they report.
5. Has a checker confirm every change, then reports what was done, what failed and what is left.

The job sheet and job files live in `exports\<job name>\`, so a job can be picked up in a new chat.

### The agents

| Agent | Does | Model to start with | May change things |
|---|---|---|---|
| `venue-researcher` | Finds the best way to do a task: help guides, past notes, a read-only look | Sonnet | No |
| `office-worker` | Imports and edits in Oolio Office | Sonnet | Yes, only the approved list |
| `venue-checker` | Compares online store, Uber Eats, DoorDash and back office to the expected list | Sonnet (moved from Haiku after it broke a rule in testing) | No |
| `venue-tester` | Runs test sales and flows on the demo store | Sonnet | Demo store only |
| `email-writer` | Drafts emails and follow-ups | Sonnet | Drafts only |

Each agent file says what it needs in its brief, what it returns, and when to stop. They reuse the
existing skills (`oolio-office-browser`, `oolio-office-map`, `oolio-menu-update`, the follow-up email
skill) instead of repeating them.

### Splitting the work

The manager decides per job:

- **Separate orgs** (BMS): one worker per org, side by side, if test 2 below passes.
- **Several venues in one org** (Hot Water Beach): workers split the items between them, and one worker
  handles anything shared. Checkers still run side by side, one per venue or channel.
- Several workers may change one org at once when their items don't overlap (changed 2026-12-31 at the user's request). Shared option groups, layouts and price lists go to one worker.
- At most four agents at once to begin with, to save plan limits and keep Chrome usable.

### Speed rules for workers

- Use an import file or a price list before editing products one at a time.
- Read page text first; screenshot only when the text is unclear or something looks wrong.
- The manager passes on what is already known, so agents don't rediscover it.

### Approvals and safety (proposed by Claude)

- Research, checking and drafting run without asking.
- Saving price or menu changes, publishing and sending email need the user's yes. The manager asks;
  the yes covers the exact list shown, and a worker stops if reality differs from it.
- Agents cannot ask the user. When unsure they stop and report back to the manager.
- No passwords, CAPTCHAs or test orders on live venues. Test sales happen on "Oscars Demo".
- A change counts as done only after it has been read back.

## Build order

1. **Test 1:** two agents read two Oolio Office pages in two Chrome tabs at the same time. Do both
   work, and is it quicker than one after the other?
2. **Test 2:** the same with two different orgs. Does either tab jump to the other org?
3. Write the manager skill and the five agent files.
4. Trial on one small real job, read-only checks first, then one approved change.
5. Time it against the old way and adjust models and agent count.

If test 1 fails, the fallback is one Chrome worker at a time, with research, drafting and file work
running alongside it. If only test 2 fails, one org is changed at a time.

## Where things go

The skill goes in `~/.claude/skills` and the agents in `~/.claude/agents`, so they work from any
folder. Venue and customer details stay out of them and go in the job sheet.

## Left to the builder

Exact wording of the skill and agent files, the job sheet layout, and how results are summarised.

## Not yet known

- Whether Chrome copes with several agents at once (tests 1 and 2).
- Whether Uber Eats and DoorDash pages let an agent read them. If they block it, the checker says so
  and the user checks by hand.
- Whether Haiku is accurate enough for checking. If it misses things in the trial, use Sonnet.
