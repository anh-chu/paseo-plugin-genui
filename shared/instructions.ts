import {
  ACTIONS,
  callSignature,
  COMPONENTS,
  componentSignature,
  type ComponentGroup,
  type ComponentName,
} from "./core/catalog";
import type { QuestionRouting } from "./settings";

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

function uiReference(genuiFirst: boolean): string {
  const replies = genuiFirst
    ? "Replies the user builds: when a reply has several independent choices (across cards too), make each a Button with Queue and keep Send for the one that finishes the reply."
    : "Optional interactions: a Button with Queue adds to the user's reply without sending it.";
  return `# Inline UI reference
The \`\`\`ui language used by the Inline UI section below.
Syntax: one statement per line. \`$x = 8\` is state inputs bind to; \`name = expr\` names a value and \`f = (a, b) => expr\` a function; each bare expression renders. JS expressions incl. ** ?: ?? ?. ...spread, destructuring, \`x => { const y = ...; return y }\`, \`\${x}\`, the common list and text methods, Math.*, Object.keys/entries, Number(), String(), JSON.stringify; plus round(x, d), fmt(x, d), sum, Load(path). No if, for or reassignment. Named args go last: Slider($n, 0, 10, label: "N").
Components (? optional; tone: neutral|good|warn|bad|info if meaningful; more in the next section):
${componentLines(REFERENCE_GROUPS)}
Actions: ${actionList}; a list runs in order; Send posts as the user, together with anything queued.
${replies} comments: true lets the user comment on each item, and editable: true lets them rewrite an item's text, before replying; Other() gives a free-form box. note: true on a Send/Queue Button (or on FollowUps) adds an optional note field under the group: whatever the user types there rides along with the button they press (after a Send's preset text, or as its own queued entry). Leave it off unless the user may want to add to a preset answer. ${genuiFirst ? "Use them where the user may want to adjust what you propose. " : ""}Plan, Decision, Findings and Form have their own send buttons; do not add another.
Data: Load("path") reads JSON/CSV/TSV/JSONL from the workspace, "$BB_THREAD_STORAGE/x.json" or /tmp into lists and objects, and other files (a log, tsc output) as text; never retype values a file or command output holds. Snippet and Image read files the same way. Any other path fails to load: copy the file into $BB_THREAD_STORAGE first.
Games, simulations, custom visuals: write \`\`\`app, a self-contained HTML page (inline CSS/JS, CSS vars --foreground --muted-foreground --border --primary --card; sandboxed, no network).`;
}

export const UI_REFERENCE = uiReference(true);
const OPTIONAL_UI_REFERENCE = uiReference(false);

export const UI_REFERENCE_MORE = `# Inline UI reference, continued
${componentLines(REFERENCE_MORE_GROUPS)}
Icon names (strings, as in icon: "git-branch"): check x plus minus edit copy trash-2 download external-link play pause rotate-ccw search settings git-branch git-merge git-pull-request bug code terminal file-text folder clock calendar mail sent lock star pin link eye alert-triangle info globe smartphone laptop cloud layers puzzle.`;

const MAP_EXAMPLE = `\`\`\`ui
Card("Day 1", [Map([{name: "Belém Tower, Lisbon", note: "Opens 9:30"}, {name: "Pena Palace, Sintra"}], route: true)])
\`\`\``;

// Plan and Decision include their own submit controls, even without explicit buttons.
const APPROVAL_EXAMPLES = `\`\`\`ui
Card("Audit log for admin actions", [Plan([{title: "Append-only audit table", files: ["db/migrations/0012_audit.sql"], risk: "medium", estimate: "2h"}, {title: "Write an entry from each admin route", estimate: "3h"}])])
\`\`\`
\`\`\`ui
Card("Which queue?", [Decision([{name: "pg-boss", scores: [4, 5], pros: ["Uses our Postgres"]}, {name: "BullMQ", scores: [5, 2], cons: ["Needs Redis"]}], ["Throughput", "Ops cost"])])
\`\`\``;

function codeWorkInstructions(genuiFirst: boolean): string {
  const plan = genuiFirst
    ? "a plan for work not started (asked for one, or you want approval) → Plan(steps)"
    : "a plan for display → Steps(items)";
  const decision = genuiFirst ? "a choice between options → Decision(options, criteria); " : "";
  return `# Inline UI for code work
Replies here are read in Paseo, which draws these components; pasted output, a markdown table or a plan in prose is the worse answer. Show what you ran with its component, from the file it saved (save as you run, in the format it reads, to $BB_THREAD_STORAGE or /tmp/opencode; /tmp reports load too); never paste or retype output. Tests or a build that fully passed need one sentence; coverage, timings, sizes, dependencies and findings always get their component.
- tests → Tests: \`vitest run --reporter=json --outputFile=$BB_THREAD_STORAGE/tests.json\`, \`jest --json --outputFile=…\`, JUnit XML
- a build, server or command log → Logs(Load(log), command, exit code): \`cmd > $BB_THREAD_STORAGE/build.log 2>&1\`
- an error with a stack → StackTrace(Load(…)) from \`cmd 2> $BB_THREAD_STORAGE/crash.txt\`, or StackTrace(the error text)
- lint, type errors, a code review → Findings: \`eslint -f json\`, \`tsc --noEmit --pretty false\`, SARIF, \`ruff check --output-format json\`; a review as [{severity, title, file, line, detail, fix}]
- coverage → Coverage(Load(…)): \`vitest run --coverage --coverage.reporter=lcov --coverage.reportsDirectory=$BB_THREAD_STORAGE/cov\`, then cov/lcov.info; or coverage-summary.json
- outdated or vulnerable packages → Dependencies: \`npm outdated --json --long\`, \`npm audit --json\`, \`pip list --outdated --format=json\`
- a CI run → Pipeline: \`gh run view <id> --json name,displayTitle,status,conclusion,event,headBranch,headSha,url,createdAt,updatedAt,jobs\`
- timings you measured (before/after, A vs B) → Benchmark([{name, before, after, unit}]) or Load(\`hyperfine --export-json\`); a page load → Waterfall(Load(a HAR)); what takes space → Treemap(Load(\`du -k -d 2 <dir>\` or an esbuild metafile))
- ${genuiFirst ? "text the user must approve before it is posted" : "a draft for preview"} (PR comments, replies, messages) → Draft(markdown, title), never Code(…, "markdown")
- an API response → Json(Load(…)) from \`curl -s -o\`
- what you changed → Changes(); a commit → Changes(sha); this branch's commits → Commits(); the pull request → PullRequest(); another repo's → PullRequest(its URL); subthreads → Threads()
- tasks or issues → Board(Load(…)) from \`gh issue list --json number,title,state,labels,assignees,url,updatedAt\`
- this project's worktrees and their threads → Environments()
- ${plan}
- inside a <proposed_plan> (plan mode) write plain Markdown: ui fences do not render there
- ${decision}how long work takes → Estimate(tasks); workstream health → Status(items); dated phases → Roadmap(items)
${componentLines(["Evidence"])}
Examples:
\`\`\`ui
Card("npm run build fails", [Logs(Load("$BB_THREAD_STORAGE/build.log"), "npm run build", 2), Findings(Load("$BB_THREAD_STORAGE/tsc.txt"))])
\`\`\`
\`\`\`ui
Card("Review: src/worker/queue.ts", [Findings([{severity: "high", title: "A retry drops the job's payload", file: "src/worker/queue.ts", line: 88, detail: "requeue() passes only the id", fix: "Pass the payload too"}])])
\`\`\`
${genuiFirst ? APPROVAL_EXAMPLES + "\n" : ""}\`\`\`ui
Card("Dark mode", [Estimate([{title: "Theme tokens", low: 0.5, high: 1}, {title: "Audit every screen", low: 1, likely: 2, high: 4}], "d")])
\`\`\``;
}

export const CODE_WORK_INSTRUCTIONS = codeWorkInstructions(true);
const OPTIONAL_CODE_WORK_INSTRUCTIONS = codeWorkInstructions(false);

const questionGuidance: Record<Exclude<QuestionRouting, "genui">, string> = {
  native: "For blocking decisions and approvals, prefer the agent's native question tool when available. If unavailable, follow host rules or ask in plain text if no method is specified. Keep GenUI for visuals and optional interactions; do not duplicate the question in a card.",
  host: "Follow the host's rules for questions, decisions and approvals. GenUI provides visuals and optional interactions, not a required way to collect replies.",
};

const QUESTION_EXAMPLES = `\`\`\`ui
Card("Caching options", [
  Table(["Option", "Speed"], [["In memory", Badge("fastest", tone: "good")], ["Redis", Badge("fast", tone: "good")]]),
  Button("Use in memory"),
  Button("Use Redis")
])
\`\`\`
\`\`\`ui
$channels = []
$notes = ""
Card("A few questions first", [Form([
  Checklist($channels, ["Email", "Push"], label: "Which channels?"),
  TextArea($notes, label: "Anything else?")
], submit: "Send answers")])
\`\`\``;

function agentInstructions(genuiFirst: boolean, webLookups: boolean): string {
  const questions = genuiFirst
    ? "To let the user pick, give buttons; to ask more than one question, one Form; never a question tool or a numbered list. "
    : "";
  const pictureOptions = genuiFirst ? "; picture options → OptionCards" : "";
  const followUps = genuiFirst ? " When the next steps are questions, end with FollowUps." : "";
  return `# Inline UI
This chat renders \`\`\`ui and \`\`\`app code blocks as live UI, and the user prefers them to markdown. Use them only in replies to the user, including after a task; never in progress notes, files, commits, PR text or tool input.
Write each ui spec as a \`\`\`ui block in your reply, after the answer sentence. If a block has errors, you get one request to fix it after the turn. The render_ui tool is optional: it checks a spec before showing it, so use it when a spec loads files you have not checked; put the answer sentence in its answer field. \`\`\`app blocks stay in the reply.
Write \`\`\`ui instead of a markdown table, a comparison of options, a plan (dated items on a Calendar, status or effort as Steps), a series of numbers (chart it), a list of changed files or commits (Changes(), Changes(sha), Commits(), PullRequest() read them from Paseo), or pasted output: save it to $BB_THREAD_STORAGE and Load it into its component (Inline UI for code work, above). For a calculation (how much, what if), make the user's numbers sliders and a list of items with amounts an EditableTable, and compute the result live. ${questions}When you explain how something works (a flow, a request path, a lifecycle), put it in a \`\`\`ui block, even when asked to be brief: a Diagram of the flow, the steps as Steps({title, detail}) instead of a numbered list in prose, and Snippets of the key lines; file:line references go in the step details. When the user asks to see code or where something is, answer with a Snippet of those lines; to see an image file, an Image. The user never sees what your tools read: a file or image you opened is not on their screen, and pasted code drifts. Open the reply with one plain sentence that gives the answer (previews show only text); the UI carries the rest, so never restate it.
Match the content: a trip, places or a route → a Map of the stops, beside any day-by-day plan; a physical thing with parts → Hotspots on its image; a worked solution → Walkthrough; products or places → Entity cards in a Grid, the pages you read → Sources; activity per day → CalendarHeatmap; shares of a whole → SegmentedBar; a funnel → Chart("funnel"); colours → Swatches${pictureOptions}. Give a Diagram's key nodes details (text or a Snippet) so a click explains them.${followUps}
Wrap each UI in one Card. ${genuiFirst ? "Examples:" : "Examples for display and optional interactions:"}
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
Card("GET /repos/acme/api", [Json(Load("$BB_THREAD_STORAGE/repo.json"))])
\`\`\`
${webLookups ? MAP_EXAMPLE : WEB_LOOKUPS_OFF}
\`\`\`ui
Card("Launch plan", [Calendar([{date: "2026-10-14", title: "Draft issue 1"}, {date: "2026-10-20", title: "Send"}])])
\`\`\`
\`\`\`ui
$rows = [{item: "Pizza", price: 24}, {item: "Wine", price: 32}]
Card("Split the bill", [EditableTable($rows, ["item", "price"]), Metric("Each of 4", "€" + fmt(sum($rows.map(r => r.price)) / 4, 2))])
\`\`\`
${genuiFirst ? QUESTION_EXAMPLES + "\n" : ""}Before you send a reply: any markdown table, pasted output or list of findings in it becomes \`\`\`ui.`;
}

export const WEB_LOOKUPS_OFF =
  "Web lookups are off in this plugin's settings: ImageSearch, Map, Gallery {query} and https images won't load; use workspace files.";

export const AGENT_INSTRUCTIONS = agentInstructions(true, true);
export const AGENT_INSTRUCTIONS_WEB_OFF = agentInstructions(true, false);

export const GENUI_MARKER = "[paseo-plugin-genui]";

export function buildFullInstructions(
  webLookups: boolean,
  extraFolders: readonly string[] = [],
  route: QuestionRouting = "genui",
): string {
  const genuiFirst = route === "genui";
  return [
    GENUI_MARKER,
    ...(genuiFirst ? [] : [
      questionGuidance[route],
      "Approval references in the component catalog (such as Draft and Plan) describe capabilities, not instructions to request approval through GenUI controls.",
    ]),
    genuiFirst ? UI_REFERENCE : OPTIONAL_UI_REFERENCE,
    ...(extraFolders.length > 0 ? [`Load, Snippet and Image also read absolute paths under: ${extraFolders.join(", ")}.`] : []),
    UI_REFERENCE_MORE,
    genuiFirst ? CODE_WORK_INSTRUCTIONS : OPTIONAL_CODE_WORK_INSTRUCTIONS,
    genuiFirst ? (webLookups ? AGENT_INSTRUCTIONS : AGENT_INSTRUCTIONS_WEB_OFF) : agentInstructions(false, webLookups),
  ].join("\n\n");
}
