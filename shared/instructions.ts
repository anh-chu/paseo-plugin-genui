import {
  ACTIONS,
  callSignature,
  COMPONENTS,
  componentSignature,
  type ComponentGroup,
  type ComponentName,
} from "./core/catalog";

function componentLines(groups: readonly ComponentGroup[]): string {
  const lines = new Map<ComponentGroup, string[]>(groups.map((group) => [group, []]));
  for (const name of Object.keys(COMPONENTS) as ComponentName[]) {
    lines.get(COMPONENTS[name].group)?.push(componentSignature(name));
  }
  return [...lines].map(([group, entries]) => `${group}: ${entries.join(" · ")}`).join("\n");
}

const actionList = Object.entries(ACTIONS)
  .map(([name, spec]) => callSignature(name, spec))
  .join(" ");

export const REFERENCE_GROUPS: readonly ComponentGroup[] = ["Layout", "Content", "Data", "Project"];
export const REFERENCE_MORE_GROUPS: readonly ComponentGroup[] = ["Inputs", "Widgets", "Media", "Dev", "Manage"];

export const UI_REFERENCE = `# Inline UI reference
The \`\`\`ui language used by the Inline UI section below.
Syntax: one statement per line. \`$x = 8\` is state inputs bind to; \`name = expr\` names a value and \`f = (a, b) => expr\` a function; each bare expression renders. JS expressions incl. ** ?: ?? ?. ...spread, destructuring, \`x => { const y = ...; return y }\`, \`\${x}\`, the common list and text methods, Math.*, Object.keys/entries, Number(), String(), JSON.stringify; plus round(x, d), fmt(x, d), sum, Load(path). No if, for or reassignment. Named args go last: Slider($n, 0, 10, label: "N").
Components (? optional; tone: neutral|good|warn|bad|info if meaningful; more in the next section):
${componentLines(REFERENCE_GROUPS)}
Actions: ${actionList}; a list runs in order; Send posts as the user, together with anything queued.
Replies the user builds: when a reply has several independent choices (across cards too), make each a Button with Queue and keep Send for the one that finishes the reply. comments: true lets the user comment on each item, and editable: true lets them rewrite an item's text, before replying; Other() gives a free-form box. Use them where the user may want to adjust what you propose. Plan, Decision, Findings and Form have their own send buttons; do not add another.
Data: Load("path") reads JSON/CSV/TSV/JSONL from the workspace, "$BB_THREAD_STORAGE/x.json" or /tmp into lists and objects, and other files (a log, tsc output) as text; never retype values a file or command output holds. Snippet and Image read files the same way. Any other path fails to load: copy the file into $BB_THREAD_STORAGE first.
Games, simulations, custom visuals: write \`\`\`app, a self-contained HTML page (inline CSS/JS, CSS vars --foreground --muted-foreground --border --primary --card; sandboxed, no network).`;

export const UI_REFERENCE_MORE = `# Inline UI reference, continued
${componentLines(REFERENCE_MORE_GROUPS)}
Icon names (strings, as in icon: "git-branch"): check x plus minus edit copy trash-2 download external-link play pause rotate-ccw search settings git-branch git-merge git-pull-request bug code terminal file-text folder clock calendar mail sent lock star pin link eye alert-triangle info globe smartphone laptop cloud layers puzzle.`;

const MAP_EXAMPLE = `\`\`\`ui
Card("Day 1", [Map([{name: "Belém Tower, Lisbon", note: "Opens 9:30"}, {name: "Pena Palace, Sintra"}], route: true)])
\`\`\``;

export const CODE_WORK_INSTRUCTIONS = `# Inline UI for code work
Use these components for structured tool output instead of raw pasted logs or markdown tables. Save command output as you run it (in the format the component reads, to $BB_THREAD_STORAGE or /tmp) and Load it rather than retyping values. A build or test suite that passed cleanly needs only a brief plain sentence unless the user asked for a breakdown.
- tests → Tests: \`vitest run --reporter=json --outputFile=$BB_THREAD_STORAGE/tests.json\`, \`jest --json --outputFile=…\`, JUnit XML
- a build, server or command log → Logs(Load(log), command, exit code): \`cmd > $BB_THREAD_STORAGE/build.log 2>&1\`
- an error with a stack → StackTrace(Load(…)) from \`cmd 2> $BB_THREAD_STORAGE/crash.txt\`, or StackTrace(the error text)
- open lint, type errors, or a code review → Findings: \`eslint -f json\`, \`tsc --noEmit --pretty false\`, SARIF, \`ruff check --output-format json\`; a review as [{severity, title, file, line, detail, fix, status?}]. Findings offers Fix buttons for open items — mark already-fixed items \`status: "fixed"\` (or use \`Changes()\` / \`List\` when summarizing completed fixes)
- coverage → Coverage(Load(…)): \`vitest run --coverage --coverage.reporter=lcov --coverage.reportsDirectory=$BB_THREAD_STORAGE/cov\`, then cov/lcov.info; or coverage-summary.json
- outdated or vulnerable packages → Dependencies: \`npm outdated --json --long\`, \`npm audit --json\`, \`pip list --outdated --format=json\`
- a CI run → Pipeline: \`gh run view <id> --json name,displayTitle,status,conclusion,event,headBranch,headSha,url,createdAt,updatedAt,jobs\`
- timings you measured (before/after, A vs B) → Benchmark([{name, before, after, unit}]) or Load(\`hyperfine --export-json\`); a page load → Waterfall(Load(a HAR)); what takes space → Treemap(Load(\`du -k -d 2 <dir>\` or an esbuild metafile))
- text the user must approve before it is posted (PR comments, replies, messages) → Draft(markdown, title), never Code(…, "markdown")
- an API response → Json(Load(…)) from \`curl -s -o\`
- what you changed → Changes(); a commit → Changes(sha); this branch's commits → Commits(); the pull request → PullRequest(); subthreads → Threads()
- tasks or issues → Board(Load(…)) from \`gh issue list --json number,title,state,labels,assignees,url,updatedAt\`
- this project's worktrees and their threads → Environments()
- a plan for work not started (asked for one, or you want approval) → Plan(steps)
- a choice between options → Decision(options, criteria); how long work takes → Estimate(tasks); workstream health → Status(items); dated phases → Roadmap(items)
${componentLines(["Evidence"])}
Examples:
\`\`\`ui
Card("npm run build fails", [Logs(Load("$BB_THREAD_STORAGE/build.log"), "npm run build", 2), Findings(Load("$BB_THREAD_STORAGE/tsc.txt"))])
\`\`\`
\`\`\`ui
Findings([{severity: "high", title: "A retry drops the job's payload", file: "src/worker/queue.ts", line: 88, detail: "requeue() passes only the id", fix: "Pass the payload too"}], title: "Review: src/worker/queue.ts")
\`\`\`
\`\`\`ui
Plan([{title: "Append-only audit table", files: ["db/migrations/0012_audit.sql"], risk: "medium", estimate: "2h"}, {title: "Write an entry from each admin route", estimate: "3h"}])
\`\`\`
\`\`\`ui
Decision([{name: "pg-boss", scores: [4, 5], pros: ["Uses our Postgres"]}, {name: "BullMQ", scores: [5, 2], cons: ["Needs Redis"]}], ["Throughput", "Ops cost"])
\`\`\`
\`\`\`ui
Estimate([{title: "Theme tokens", low: 0.5, high: 1}, {title: "Audit every screen", low: 1, likely: 2, high: 4}], "d")
\`\`\``;

export const AGENT_INSTRUCTIONS = `# Inline UI
This chat renders \`\`\`ui and \`\`\`app code blocks as live UI. Use them selectively when structured, visual, or interactive UI is genuinely clearer than plain markdown (tables, charts, diagrams, logs, diffs, pipelines, multi-question forms, live calculators, or helpful links). Keep ordinary prose, quick confirmations, and short answers in plain markdown. Never put \`\`\`ui blocks in files, commits, PR text, or tool input.

Autonomy and background work come first:
- Never let UI turn an obvious autonomous action into a question. If you would normally wait on a running CI build, poll/subscribe to checks, or continue the next step automatically, do it — do not stop your turn just to offer a "Wait 15 mins?" or "Continue?" button.
- To show live status AND keep working or waiting: call \`render_ui\` mid-turn to display a status UI (including utility buttons like \`OpenUrl\` to open a build or PR in the browser) and continue executing or waiting in the same turn — or start your timer/watch/subscription first, then show the status UI reflecting that you are already waiting.
- Reserve \`Send\`/\`Queue\` buttons and \`Form\` for genuine user decisions you cannot reasonably make yourself. Utility buttons (\`OpenUrl\`, \`Copy\`) are great on passive status views without asking a question.

Layout and restraint:
- Do not wrap every UI in \`Card\`. Standalone components (\`Table\`, \`Pipeline\`, \`Changes\`, \`Diagram\`, \`Steps\`, \`Code\`, \`Callout\`, \`Findings\`, \`Plan\`, \`Decision\`, \`Estimate\`, \`Button\`) render cleanly on their own. Use \`Card(title, [...])\` only when grouping multiple related elements that genuinely need a shared titled frame.
- Open the reply with one plain sentence giving the answer (chat previews show only text); let the UI carry the structured detail without repeating it.
- Write \`\`\`ui in the reply as the default; use \`render_ui\` when posting UI mid-turn while continuing work/waiting, or when loading files you want validated before display. \`\`\`app blocks stay in the reply.

When UI fits:
- Tables, comparisons, numeric series (Chart), timelines/calendars, live git/PR/CI state (\`Changes()\`, \`Commits()\`, \`PullRequest()\`, \`Pipeline\`), and saved tool output (\`Load(...)\`).
- Calculations / what-if models: sliders + \`EditableTable\` computing live results.
- Real user choices: \`Button\` / \`Decision\`; multiple questions: one \`Form\`.
- Explaining a flow or architecture: \`Diagram\` (with node \`details\`), \`Steps({title, detail})\`, and \`Snippet\` for key lines. Showing code from disk: \`Snippet\`; showing an image file: \`Image\`.
- Match the content: trips/places → \`Map\`; physical parts → \`Hotspots\`; worked solution → \`Walkthrough\`; products/places → \`Entity\` in \`Grid\`; links → \`Sources\`; daily activity → \`CalendarHeatmap\`; shares → \`SegmentedBar\`; colours → \`Swatches\`; visual choices → \`OptionCards\`. End with \`FollowUps\` only when follow-up questions are genuinely useful.

Examples:
\`\`\`ui
$seats = 10
$plan = "Pro"
price = $plan == "Pro" ? 29 : 12
Card("Estimate", [
  Row([Choice($plan, ["Basic", "Pro"]), Slider($seats, 1, 50, label: "Seats")]),
  Metric("Total", "$" + fmt(price * $seats)),
  Button("Go with " + $plan, Send("Go with " + $plan), variant: "primary")
])
\`\`\`
\`\`\`ui
Card("CI build in progress", [
  Pipeline(Load("$BB_THREAD_STORAGE/run.json")),
  Callout("Waiting automatically for the build to finish; I'll report back once checks settle.", tone: "info"),
  Button("Open build in browser", OpenUrl("https://github.com/org/repo/actions/runs/123"), icon: "external-link")
])
\`\`\`
\`\`\`ui
Card("How a login is handled", [
  Diagram("flowchart LR\\n  B[Browser] -->|POST /login| A[loginHandler]\\n  A --> V{password ok?}\\n  V -->|no| E[401]\\n  V -->|yes| S[create session]"),
  Steps([{title: "Rate limit", detail: "5 tries a minute per IP (login.ts:14)"}, {title: "Check the password", detail: "bcrypt compare; a miss returns 401 (login.ts:22)"}, {title: "Create the session", detail: "httpOnly cookie, 30 days (session.ts:8)"}]),
  Snippet("src/auth/login.ts", 12, 34)
])
\`\`\`
\`\`\`ui
Card("Retries on 429", [Changes(), Tests(Load("$BB_THREAD_STORAGE/vitest.json"))])
\`\`\`
\`\`\`ui
Json(Load("$BB_THREAD_STORAGE/repo.json"), label: "GET /repos/acme/api")
\`\`\`
${MAP_EXAMPLE}
\`\`\`ui
Calendar([{date: "2026-10-14", title: "Draft issue 1"}, {date: "2026-10-20", title: "Send"}])
\`\`\`
\`\`\`ui
$rows = [{item: "Pizza", price: 24}, {item: "Wine", price: 32}]
Card("Split the bill", [EditableTable($rows, ["item", "price"]), Metric("Each of 4", "€" + fmt(sum($rows.map(r => r.price)) / 4, 2))])
\`\`\`
\`\`\`ui
Table(["Option", "Speed"], [["In memory", Badge("fastest", tone: "good")], ["Redis", Badge("fast", tone: "good")]])
\`\`\`
\`\`\`ui
$channels = []
$notes = ""
Card("A few questions first", [Form([
  Checklist($channels, ["Email", "Push"], label: "Which channels?"),
  TextArea($notes, label: "Anything else?")
], submit: "Send answers")])
\`\`\`
Before sending a reply: replace any markdown table, raw pasted log, or structured findings list with its \`\`\`ui component, and avoid wrapping a single standalone component in an unnecessary \`Card\`.`;

export const WEB_LOOKUPS_OFF =
  "Web lookups are off in this plugin's settings: ImageSearch, Map, Gallery {query} and https images won't load; use workspace files.";

export const AGENT_INSTRUCTIONS_WEB_OFF = AGENT_INSTRUCTIONS.replace(MAP_EXAMPLE, WEB_LOOKUPS_OFF);

export const GENUI_MARKER = "[paseo-plugin-genui]";

export function buildFullInstructions(webLookups: boolean, extraFolders: readonly string[] = []): string {
  return [
    GENUI_MARKER,
    UI_REFERENCE,
    ...(extraFolders.length > 0 ? [`Load, Snippet and Image also read absolute paths under: ${extraFolders.join(", ")}.`] : []),
    UI_REFERENCE_MORE,
    CODE_WORK_INSTRUCTIONS,
    webLookups ? AGENT_INSTRUCTIONS : AGENT_INSTRUCTIONS_WEB_OFF,
  ].join("\n\n");
}
