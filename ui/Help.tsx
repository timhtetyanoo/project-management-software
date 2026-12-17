import { useState } from 'react';
import type { Workspace } from '../src/core/types.ts';
import { Icon } from './icons.tsx';

/** The help page: a short walk through the chain for someone new, then how-tos
 *  for the jobs people actually come with, then what the pieces are.
 *
 *  It follows what the documentation people agree on: a tutorial and a how-to
 *  are different things and are kept apart (Diátaxis), and help is searchable,
 *  written from the reader's goal, concrete in its steps and short (Nielsen's
 *  tenth heuristic). Everything here is in the app's own words — Stakeholders,
 *  Needs, Requirements — so the page and the sidebar say the same things. */

interface How {
  /** The reader's goal, in their words. */
  title: string;
  /** What to do, a step a line. */
  steps: string[];
  /** One line on why it works that way, where it is not obvious. */
  note?: string;
}

interface Part { name: string; what: string }

/** One artifact, in the reader's terms: what it is for, what an item of it
 *  holds, and where it sits in the chain. Keyed by the definitions' own key,
 *  so the page takes its name, icon and id label from the schema and only the
 *  words are written here. */
interface About { key: string; what: string; holds: string; chain: string; example: string }

const ABOUT: About[] = [
  {
    key: 'stakeholder',
    what: 'Someone with an interest in the system — who uses it, runs it, owns it or certifies it.',
    holds: 'A title, a type (primary uses it, secondary is affected by it), whether it is a **key** stakeholder — starred wherever it is listed, whichever type it is — and a description.',
    chain: 'Nothing traces from a stakeholder. Needs point back at them.',
    example: 'Skipper · Lock operator · Waterway authority',
  },
  {
    key: 'need',
    what: 'What a stakeholder wants, in their words — the problem, not the solution.',
    holds: 'Status, priority (MoSCoW), the date it was registered, an expiry date, and the stakeholder who raised it.',
    chain: 'Every need names one stakeholder, and should be met by at least one requirement.',
    example: '"Passage for laden barges"',
  },
  {
    key: 'requirement',
    what: 'What the system shall do, how well it shall do it, or what limits the solution. Three kinds, each numbered and listed on its own: functional (FR), quality (QR) and constraint (CR).',
    holds: 'Status, priority, dates, and the needs it meets. A quality requirement also names its ISO 25010 characteristic; a constraint has neither status nor priority, and names its needs only if it has any.',
    chain: 'A functional or quality requirement meets one or more needs and should be verified by a test. A constraint may name the needs it came from, and is asked for neither those nor a test — naming a need does not meet it.',
    example: '"A gate shall open only when the water on its two sides is within 20 mm"',
  },
  {
    key: 'concern',
    what: 'A question the architecture has to answer, raised by the requirements — where the design could go wrong.',
    holds: 'Cost and risk (low, medium, high), a priority worked out from them unless you set it, the date, and the requirements that raise it.',
    chain: 'A concern comes from one or more requirements and should be addressed by a decision.',
    example: '"Interlock integrity when a component fails"',
  },
  {
    key: 'decision',
    what: 'What was decided about a concern, and why — an architecture decision record.',
    holds: 'A decision story, a rationale with an optional trade-off analysis, a log of what happened, a status and the concerns it addresses.',
    chain: 'Every decision names the concerns it addresses. Nothing traces on from it.',
    example: '"Hard-wired safety interlock, independent of the controller"',
  },
  {
    key: 'test',
    what: 'How a requirement is shown to hold, in words or as a Gherkin scenario. The tool records the result; it never runs anything.',
    holds: 'A description — prose, or Given, When and Then with notes — a result of unknown, pass or fail, and the requirements it verifies.',
    chain: 'Every test verifies one or more requirements.',
    example: '"Opening one gate locks the other"',
  },
  {
    key: 'concept',
    what: 'A thing the domain talks about, and what it is called. Together they are the vocabulary the other artifacts are written in.',
    holds: 'A description, UML-style attributes, and relations to other concepts: is a kind of, is related, consists of, synonym.',
    chain: 'Concepts sit outside the chain: they describe the domain rather than trace through it. They have a diagram as well as a list.',
    example: 'Chamber · Gate · Pound lock',
  },
];

/** The project half: declared, and no further. One line each on what the
 *  artifact is for — no "holds" and no place in a chain, because neither has
 *  been decided, and inventing them here would be writing help for something
 *  that does not exist. */
const SOON: { key: string; what: string; holds?: string; example?: string }[] = [
  {
    key: 'party',
    what: 'The people and organisations involved in running the project — a sponsor, a contractor, a regulator — as against the classes of interest the product half calls stakeholders. The two overlap without being the same thing.',
    holds: 'Whether it is a person or an entity, what it is to the project, every way it prefers to be reached — more than one where more than one is true — where it sits on the stakeholder map, and the date it entered the picture. It may also name, under **Instance of**, the stakeholder it is a case of, and may equally name none: a landowner whose field the works cross is a party and no part of the product\u2019s picture of who it is for. Its page also carries the map itself and the communication plan.',
    example: 'Waterway authority · Harbourmaster · Hydraulics contractor',
  },
  { key: 'risk', what: 'What could go wrong, how likely it is, what it would cost, and what you mean to do about it.' },
  {
    key: 'activity',
    what: 'The work, broken down two levels. The top level reads as the work packages; what sits under one is the work in it.',
    holds: 'What it is part of, when it starts and finishes, and how far along it is. An activity with others under it takes all three from them.',
    example: 'Design and permits › Survey the chamber · Permit application',
  },
  { key: 'deliverable', what: 'Something an activity produces, written on its page as a name and nothing more. Not a milestone until it is given a date and put in the register.' },
  { key: 'milestone', what: 'A date the project is judged by: a thing owed on a day, and the forecasts of when it will land.' },
];

const START: How = {
  title: 'Start here: from a stakeholder to a test',
  steps: [
    'Open **Stakeholders** and press **New Stakeholder**. Give it a title — who they are, such as "Skipper".',
    'Open **Needs**, press **New Need**, and set **Stakeholder** to the one you just made. A need is what they want, in their words.',
    'Open **Requirements › Functional** and press **New Functional requirement**. Under **Needs**, add the need it meets. This is what the system shall do about it.',
      'Open **Tests**, press **New Test**, and under **Verifies** add that requirement. Write how it is checked in words, or press **Gherkin** for **Given** the situation, **When** something is done, **Then** what must follow.',
    'Open **Traceability**. Your stakeholder, need, requirement and test now read across the page as one chain.',
  ],
  note: 'Everything is written to markdown files in the workspace folder as you go; there is nothing to save.',
};

const HOWTOS: How[] = [
  {
    title: 'Jump to anything',
    steps: [
      'Press **⌘K** — **Ctrl+K** on Windows and Linux — anywhere in the app.',
      'Type an id (`FR-2`), a tag (`skp`), or any words from a title.',
      'Arrow to what you want and press **Enter**. Pages are listed too, so `trace` reaches the traceability view.',
    ],
  },
  {
    title: 'Take back a change',
    steps: [
      'Press **⌘Z** — **Ctrl+Z** on Windows and Linux — anywhere outside a text box.',
      'It takes back the last thing written: a field, a link, a tag, a move on the canvas, a deleted item and the links that went with it.',
      'After a delete, a bar offers **Undo** as well. Press it again to keep going back.',
    ],
    note: 'Inside a text box, ⌘Z is the box\'s own and takes back your typing. An undo is refused if the file has changed since — from another window, or another editor.',
  },
  {
    title: 'Write down what limits the solution',
    steps: [
      'Open **Requirements › Constraints** and press **New Constraint**.',
      'Say what is fixed: "operated from the existing control cabin".',
    ],
    note: 'A constraint stands alone in the chain: no status, no priority, and never flagged as uncovered. Add the needs it came from if it came from any; leaving it empty is not a gap, and naming one does not meet it — that need still wants a requirement.',
  },
  {
    title: 'Say how well the system must do something',
    steps: [
      'Open **Requirements › Quality** and press **New Quality requirement**.',
      'Write it so it can be checked: "a full cycle takes no more than 12 minutes".',
      'Set **Quality** to the characteristic it is about, and press **Guide** beside the field to see what each one covers.',
    ],
    note: 'The nine characteristics are the product quality model of ISO/IEC 25010:2023.',
  },
  {
    title: 'Record an architecture decision',
    steps: [
      'Open **Concerns** and press **New Concern** for the question the design has to answer. Set its **Cost** and **Risk**; **Priority** follows from them unless you set it yourself.',
      'Open **Decisions**, press **New Decision**, and add the concern under **Source**.',
      'Click the **Description** to open the story boxes, and fill in the sentence: in the *context*, facing *concerns*, we decided *this* and not *that*, to achieve *these*, accepting *those*.',
      'Write why in **Rationale**, and keep what happened in **Log**.',
    ],
  },
  {
    title: 'Compare the options behind a decision',
    steps: [
      'On the decision, press **+ Trade-off analysis** under the rationale.',
      'Name the options across the top and the criteria down the side.',
      'Give each criterion a weight — they should add up to 1 — and score every option from 1 to 5.',
      'The best score on each criterion goes green, and the winning option is marked with its weighted total.',
    ],
  },
  {
    title: 'Name another item inside a sentence',
    steps: [
      'Give the item you want to name a **Tag** on its page: a short word such as `skp`.',
      'In any prose — a description, a story box, a rationale, a log entry, a scenario step — type **@** and then part of its name.',
      'Pick it from the list. It goes in as a chip with the item\'s name, and clicking it opens that item.',
    ],
    note: 'Renaming a tag rewrites every reference to it. Removing the tag or the item leaves the references flagged as naming nothing.',
  },
  {
    title: 'Draw the domain model',
    steps: [
      'Open **Concepts** and switch to **Diagram**.',
      'Under **Draw**, press **Add** and click the canvas to place a concept.',
      'Under **Relations**, pick a relation, then drag from one box to another to draw it.',
      'Press **Auto layout** to arrange everything, or drag the boxes yourself.',
    ],
  },
  {
    title: 'Relate two concepts from the list',
    steps: [
      'Open **Concepts**, stay in **List**, and open one of them.',
      'Under **Add relation**, choose the relation and then the concept at the other end.',
      'It shows in the list above, and on the diagram as a line.',
    ],
    note: 'On the diagram you draw the line instead, so the row is not there.',
  },
  {
    title: 'Look at part of the model only',
    steps: [
      'On the diagram, select a box — hold **⌘** or **Ctrl** to take several — and press **Scope** to keep them and everything related to them.',
      'Press **Remove** to take the selected boxes out of the view, or **Clear filter** to bring everything back.',
      'Press **Concepts** under **Filter** to tick them one by one instead. Type in the box at the top to find one in a long list; ticking does not close the menu, so a run of them is a run of presses.',
      'Press **Save view** in the topbar to keep the result under a name; the picker beside it switches between views.',
    ],
    note: 'A view holds which concepts are shown, nothing else. Default always shows them all.',
  },
  {
    title: 'Find what is missing',
    steps: [
      'Open **Traceability**. A card is flagged when something is missing: a need no requirement meets, a requirement no test verifies, a concern no decision addresses.',
      'Hover a card to light its chain, or click it to narrow the view to that chain; **Full view** goes back.',
      'Use **Show** to hide the columns you are not interested in; lines bridge a hidden column.',
      'Anything wrong in a file — a missing date, a link pointing nowhere — appears in **Checks** at the bottom of that artifact\'s page, and the sidebar marks where it is.',
    ],
  },
  {
    title: 'Set a table up the way you read it',
    steps: [
      'Press a column heading to sort by it: once for ascending, again for descending, a third time to put it back in the order the file holds.',
      '**Columns** hides the ones you are not using and turns row grouping on and off. **Filter** narrows an enum column to the values you want.',
      'Drag the edge of a heading to set that column\'s width. Double-click the edge to let it choose for itself again.',
    ],
    note: 'The id and the title hold their place when a wide table is scrolled sideways, so you can always tell which row you are reading. All of this is how you look at the table rather than anything about the items, so it stays in this browser and changes no file — and each kind of item remembers its own, whether you set it up on that kind\'s own page or in its section of the artifact\'s.',
  },
  {
    title: 'Change a dozen items at once',
    steps: [
      'Hover a row and tick the box at its left edge. The box in the heading ticks every row the list is showing.',
      'The bar above the list becomes what can be done to the ones you ticked: a **Set…** list for each of the item\'s choices, and a date field for each of its dates.',
      'Pick a value and every ticked item takes it. **— clear —** empties a choice on all of them; the cross beside a date does the same for a date.',
      'Press **Done**, or go somewhere else, and the ticks are forgotten.',
    ],
    note: 'Choices and dates, because those are the edits a set of items can share — fifteen registered the same day, a dozen pushed to the same finish. A title or a tag names one thing, and putting one on a dozen items names none of them. It is a single change to the files, so ⌘Z takes the whole sweep back in one press — and a sweep that would break a rule is refused whole, rather than half-applied.',
  },
  {
    title: 'Make one more like this one',
    steps: [
      'Open an item and press the **copy** button at the top of the panel, beside Delete.',
      'The copy goes straight after the original and opens, ready to be edited down.',
    ],
    note: 'Everything the item says about itself comes along — its fields, its text, the links it holds — since a copy is made when the next one is almost this one, and deleting a field is quicker than finding it. Its id is new, because an id is identity; its tag is left empty, because a tag is a name for one item and no two may share one; and anything nested under it stays where it is, since this makes one item and not a branch. ⌘Z takes it back in one step.',
  },
  {
    title: 'Follow the links between items',
    steps: [
      'On an item, click a row under a link — **Needs**, **Verifies**, **Source** — to open the item it names.',
      'A single link such as **Stakeholder** has an arrow beside it that opens it.',
      'The **Back** arrow at the top of the panel retraces your steps, as in a browser. Escape does the same.',
      '**↑** and **↓** step to the item above or below in the list behind the panel, so a register can be read straight through without closing it. They follow whatever order the list is in — sorted, filtered, grouped, or stepped in as a breakdown — and do nothing once you have followed a link somewhere else, since the list you came from is no longer what they would mean.',
    ],
    note: 'Links are edited on the item that holds them, which is always the later one: a requirement names its needs, not the other way round.',
  },
  {
    title: 'Give the requirements to someone who will not open this',
    steps: [
      'Press the workspace card at the foot of the sidebar and choose **Export workbook**.',
      'One xlsx file comes down: a sheet per artifact, a sheet per trade-off analysis, a sheet per plan, every link as a row, and a traceability matrix — a row per trace path, from the stakeholder to what came of their need, with the gaps shaded.',
      'From a terminal, `npm run export` writes the same file into the workspace folder.',
    ],
    note: 'It is an export, not a round trip: editing the workbook changes nothing here.',
  },
  {
    title: 'Place the parties on the stakeholder map',
    steps: [
      'Open **Stakeholder (party) analysis**. Where a party is a case of one of the **stakeholders** from the product half — the harbourmaster is an operator — name it under **Instance of** on the party\u2019s page. Leave it empty where it is not one; the link is offered and never asked for.',
      'Scroll to **Stakeholder map**.',
      'A new party starts under **Not placed**, below the plane. Drag it from there into the quarter it belongs in. A dot is dragged, not opened — open a party from the list above.',
      'Drag a dot back down onto **Not placed** to take it off the map again.',
      'Press the icon on a dot to open that party. The rest of the dot is the handle it is carried by, which is why the icon has a different cursor.',
      'Left to right is how much the party cares; bottom to top is how much it can do about it. The quarter it lands in says how to treat it: monitor, keep informed, keep satisfied, manage closely.',
    ],
    note: 'Dragging writes the two numbers on the party itself. Its page shows them as two bars and does not ask for them: where a party sits among the others is the answer, and a number on its own only looks like one, so the map is the one place it is said. Unlike a diagram\u2019s layout, where a box sits where you happened to put it, here the position is the analysis, so it travels with the file.',
  },
  {
    title: 'Plan who hears what, and how often',
    steps: [
      'Open **Stakeholder (party) analysis** and scroll to **Communication plan**.',
      'Press **+ Line**, pick who it is with, and say what it is about.',
      '**How** starts from the first channel that party prefers; change it where this particular conversation wants another. **When** is the cadence — weekly through quarterly, at milestones, or as needed.',
    ],
    note: 'A line per conversation to be had, regular or as it comes up. The plan lives at the foot of `parties.md`, so it travels with the parties it is about.',
  },
  {
    title: 'Keep a risk register',
    steps: [
      'Open **Risks** and press **New Risk**. Title it as the thing that might happen, not as a worry: *gate fabrication slips past the winter stoppage*.',
      'Set **Registered** to today, and **Expires** to the day it stops being a risk — the window closes, or the work it threatens is done. Leave Expires empty while that is not in sight.',
      'Set **Probability** (improbable → frequent) and **Impact** (negligible → catastrophic). **Level** then says itself: the two multiplied and banded low, medium, high, extreme. Choose a value there only where the matrix does not do the risk justice.',
      'Write **Mitigation** — how to prevent it and make it less likely — and **Contingency**, what to do if it happens anyway. Two different questions, both answered before the day they are needed.',
      'If it happens, turn **Realised** on. It records today, which you can correct, and opens **Actions taken** and **Findings** — which are not on the page until there is something to write in them.',
    ],
    note: 'A realised risk stays where it is. It is the same risk, and the register is worth more as a record of what did go wrong beside what might than as two lists that have to be kept in step.',
  },
  {
    title: 'Break the work down and chart it',
    steps: [
      'Open **Activities** and press **New Activity** for each work package.',
      'Hover a row and press the **+** beside its number to make a sub-activity inside it, or pick a **Part of** beside **New Activity** to say where the new one goes. The breakdown goes two levels — a work package and the work in it — so a row on the second level has no **+**: it is already as deep as the plan goes.',
      'To rearrange the breakdown, go to the chart and carry a row by the **grip** at its left edge: drop it on the top or bottom third of another row to put it beside that row, or on the middle to put it inside. Whatever is under it comes too. **Part of**, on the item\'s own page, is still there for a move to somewhere else entirely.',
      'Press **Dates** in the Gantt chart\'s toolbar to choose which of the project\'s notable dates it draws — each is a vertical line where that day falls, named beside it. The milestone trend has the same control and its own answer. Add the dates themselves under **Notable dates** in **Project settings…**; a date outside the project\'s span is simply not drawn here.',
      'Give the ones that are actual work a **start** and a **finish**, and drag the **Progress** slider — on the item\'s page or in the chart — to say how far along they are. A work package holding others has no slider in either place: its progress is its parts\' answer, weighted by how long each one runs, and it is shown rather than asked for.',
      'Give a work package a **start** and a **finish** of its own and that becomes the window the work in it has to fall in: a part may sit anywhere inside, but may not begin before it or end after it. The date fields on a part only offer days inside the window, a bar dragged past the edge slides back against it keeping its length, and a package cannot be pulled in so far that it no longer covers its parts. Leave a package without dates and it asks nothing of its parts — its bar goes on being read off them, which is what you want before anything is scheduled.',
      'Under **Deliverables** on an activity\'s page, press **Add deliverable** and write what the work is meant to produce \u2014 a name each, Enter for the next one. Works on a work package or on the work inside it, since both hand things over. These carry no dates and nothing is tracked against them: the few that are worth tracking get made **Milestones**, which is a separate register and is not matched up with this list. The rule for when something has outgrown the list is that the moment it needs a date or a state of its own, it belongs in a register instead.',
      'The ID column carries the shape: a breakdown number (`A1`, `A1.1`, `A1.1.1`), stepped in, with an arrow beside anything that holds others. Press it to fold them away, or the button above the list to do the lot — it says **Collapse all** while anything is open, and **Expand all** once nothing is. The list and the chart each fold their own way, so folding a branch to read the rows does not take it off the calendar.',
      'Scroll to **Gantt chart**. Drag a bar to move it, or pull either end to make it longer or shorter. Each row is named by its id and its title, so a bar can be pointed at and called something. The **Progress** column beside the names is a slider per activity; a summary shows the figure it takes from its parts instead. **Zoom in** and **Zoom out** step through days, weeks and months; **Zoom to fit** puts the whole project on screen, which is where a chart starts.',
      'The colour says how each one stands against today — done, on track, delayed, or not started — and the key is at the end of the toolbar. Nothing is set by hand: it follows from the dates and the progress, and an activity counts as delayed when it is more than a day of its own work behind, or past its finish and still not done.',
    ],
    note: 'The breakdown number says where an activity sits and moves when it does; its id (`A-7`) says which activity it is and never changes. Its page shows both. An activity with others under it is a summary: its bar spans them and its own dates, its progress is theirs weighted by length, and it is not dragged — move its parts instead. Where it has dates of its own, those are also the window its parts run in, and its bar is that window. The red line is today. How long the project runs is set in **Project settings**, from the card at the foot of the sidebar.',
  },
  {
    title: 'Track what you hand over, and watch the dates move',
    steps: [
      'Open **Milestones** and press **New Milestone**. Name it as the thing handed over, not as the work: *replacement gates, installed*.',
      'Set **Due** to the day it is owed — what was agreed, which holds still until something else is agreed.',
      'Set **From activity** where it comes out of one. Leave it empty where it does not — a report the funder asks for is owed before it is anybody\'s work — and the list keeps those under **Unassigned**.',
      'In **Forecasts**, press **Add forecast** each time you are asked when it will land: the day you are asked, and the day you then expect. That is the other question — not what was agreed, but what it looks like from here — and the gap between the two is the slip. The first one is the baseline of the series. Nothing is overwritten; each telling is a line of its own.',
      'When it lands, turn **Delivered** on.',
      'Scroll to **Milestone trend analysis** to see every milestone at once. Hover a line or its name to pick it out; press the name to open it.',
      'Too many lines to read? Hover a row in the list above and press the **eye** beside its id to take that line off the chart, or the one beside a group heading to take a whole activity\'s worth off at once. It changes the chart and nothing else — the row stays exactly as it was, and the struck-through eye is the only sign, so you never lose sight of a milestone by hiding its line. Press it again to put the line back. Nothing is written to a file: it is how you are looking at the chart, like the sort and the hidden columns.',
      'Press **Dates** in the section\'s toolbar to choose which of the project\'s notable dates this chart draws. Each is a line straight across, so you can see what is forecast to land either side of it. The Gantt chart has the same control and its own answer — the hearing worth a line there is often noise here. Add the dates themselves under **Notable dates** in **Project settings…**.',
    ],
    note: 'Told along the bottom, expected up the side, both the same calendar — so the diagonal is where the two agree. A flat line is a promise being kept, one climbing at the diagonal\'s own angle is losing a week every week, and one falling is being pulled in. A line meets the diagonal on the day the thing is delivered and can never cross it: nothing is expected in the past. The three lines that belong to nobody — the diagonal, today, and each notable date — are drawn in plain ink and told apart by how they are drawn: solid, dotted, dashed. The only colour on the chart belongs to a milestone.',
  },
  {
    title: 'Name the project, say how long it runs, and mark the notable dates',
    steps: [
      'Press the workspace card at the foot of the sidebar and choose **Project settings…**.',
      'Change the **Name**, or **Runs from** — how long the project runs, which is the window a Gantt chart draws. Leave an end empty and the work itself decides it.',
      'Under **Notable dates**, press **Add** for each fixed day the rest is read against — a hearing, the day a season opens. Give it a day and say what it is. This is only where they are written down; each chart is told separately which of them to draw.',
      'Press **Save**. Nothing is written until you do, so you can think better of it by closing the panel instead.',
    ],
    note: 'All of it is the workspace\u2019s own. A notable date is not work and not a milestone: nothing is owed on it and nothing is done on it, which is why it is here rather than in a register. Ids, modules and links are named after none of it, so nothing inside changes — and ⌘Z takes any of it back like any other edit.',
  },
  {
    title: 'Work on the files directly',
    steps: [
      'Everything lives in the workspace folder: one markdown file per artifact, such as `requirements.md`, plus `.pma/` for the workspace file, diagram layouts and saved views.',
      'Edit a file in any editor and the app follows it as you save.',
      'Run `npm run check ./your-workspace` to see the same problems from a terminal.',
    ],
  },
];

const PARTS: Part[] = [
  { name: 'Category', what: 'The two halves of a workspace: Project, how the work is run, and Product, what that work builds. The tabs at the top of the sidebar switch between them, and each holds its own artifacts.' },
  { name: 'Artifact', what: 'One kind of thing, one file, one page — Needs, Requirements, Risks. Each tab lists its own down the side.' },
  { name: 'Item', what: 'One entry in an artifact, with an id such as N-3 that never changes, even when you rename, reorder or re-nest it.' },
  { name: 'Breakdown number', what: 'Where an item sits where its artifact nests — A1, A1.1, A1.1.1. Shown in place of the id in the list, and beside it on the item. Unlike the id it moves whenever the shape does.' },
  { name: 'Kind', what: 'Requirements come in three: functional (FR), quality (QR) and constraint (CR). The id says which, and it is fixed when you make it. Press Requirements for all three on one page, a section apiece that rolls up; press one underneath for that kind on its own.' },
  { name: 'Tag', what: 'Your own name for an item — letters, digits and underscores. Unique within its artifact, and how prose names it: @stakeholder.skp.' },
  { name: 'Trace link', what: 'A link between artifacts — a requirement to the needs it meets. It is what the traceability view draws, and what coverage is counted from.' },
  { name: 'Relation', what: 'A link between two concepts — is a kind of, consists of. It describes the domain and is drawn on the diagram; it is not traceability.' },
  { name: 'View', what: 'A saved subset of a diagram. Sorting, hidden columns and the theme are remembered in your browser, never in the workspace.' },
];

/** The little markup the help text uses: **what to press** and `what to type`. */
const marked = (text: string, key: string) =>
  text.split(/(\*\*.+?\*\*|`.+?`)/g).map((part, i) => {
    if (part.startsWith('**')) return <strong key={`${key}${i}`}>{part.slice(2, -2)}</strong>;
    if (part.startsWith('`')) return <code key={`${key}${i}`}>{part.slice(1, -1)}</code>;
    return <span key={`${key}${i}`}>{part}</span>;
  });

const matches = (how: How, needle: string) =>
  !needle || `${how.title} ${how.steps.join(' ')} ${how.note ?? ''}`.toLowerCase().includes(needle);

export function Help({ workspace, onGo }: { workspace: Workspace; onGo: (artifact: string) => void }) {
  const [search, setSearch] = useState('');
  const needle = search.trim().toLowerCase();
  const hows = HOWTOS.filter((h) => matches(h, needle));
  const startShown = matches(START, needle);

  return (
    <div className="help">
      <div className="help-head">
        <h2>How to use {workspace.name ? 'this' : 'the tool'}</h2>
        <p>
          A workspace is a folder of markdown files, in two halves: <strong>Project</strong>,
          how the work is run, and <strong>Product</strong>, what that work builds. The tabs
          at the top of the sidebar switch between them. The product half is the finished
          one; this page walks through its chain once, then answers the questions that come
          up along the way.
        </p>
        <label className="search help-search">
          <Icon name="search" size={15} />
          <input placeholder="Search the help…" value={search} onChange={(e) => setSearch(e.target.value)} />
        </label>
      </div>

      {startShown && (
        <section className="help-start">
          <h3>{START.title}</h3>
          <ol>
            {START.steps.map((step, i) => <li key={i}>{marked(step, `s${i}`)}</li>)}
          </ol>
          {START.note && <p className="help-note">{START.note}</p>}
          <button className="primary" onClick={() => onGo('stakeholder')}>
            <Icon name="right" size={15} /> Start with a stakeholder
          </button>
        </section>
      )}

      {hows.length > 0 && (
        <section>
          <h3 className="help-section">How to…</h3>
          <div className="help-grid">
            {hows.map((how) => (
              <article className="help-card" key={how.title}>
                <h4>{how.title}</h4>
                <ol>
                  {how.steps.map((step, i) => <li key={i}>{marked(step, `${how.title}${i}`)}</li>)}
                </ol>
                {how.note && <p className="help-note">{how.note}</p>}
              </article>
            ))}
          </div>
        </section>
      )}

      {!startShown && hows.length === 0 && (
        <p className="help-none">Nothing in the help matches “{search.trim()}”.</p>
      )}

      {!needle && (
        <section>
          <h3 className="help-section">The product artifacts</h3>
          <div className="help-grid">
            {ABOUT.map((about) => {
              const def = workspace.schema.artifacts[about.key];
              if (!def) return null;
              const kinds = def.kinds?.map((k) => k.label).join(' · ') ?? def.label;
              return (
                <article className="help-card about" key={about.key}>
                  <h4>
                    <span className="about-icon"><Icon name={def.icon} size={15} /></span>
                    {def.plural}
                    <span className="about-label">{kinds}</span>
                  </h4>
                  <p>{about.what}</p>
                  <dl>
                    <dt>Holds</dt><dd>{about.holds}</dd>
                    <dt>In the chain</dt><dd>{about.chain}</dd>
                    <dt>For example</dt><dd>{about.example}</dd>
                  </dl>
                  <button className="help-go" onClick={() => onGo(about.key)}>
                    Open {def.plural} <Icon name="right" size={14} />
                  </button>
                </article>
              );
            })}
          </div>
        </section>
      )}

      {!needle && (
        <section>
          <h3 className="help-section">The project artifacts</h3>
          <p className="help-note">
            Parties and Activities are built. What the rest hold, and how their pages are laid out,
            comes next — they are not expected to look like the product half.
          </p>
          <div className="help-grid">
            {SOON.map((soon) => {
              const def = workspace.schema.artifacts[soon.key];
              if (!def) return null;
              return (
                <article className="help-card about" key={soon.key}>
                  <h4>
                    <span className="about-icon"><Icon name={def.icon} size={15} /></span>
                    {def.plural}
                    <span className="about-label">{def.label}</span>
                  </h4>
                  <p>{soon.what}</p>
                  {soon.holds ? (
                    <dl>
                      <dt>Holds</dt><dd>{soon.holds}</dd>
                      <dt>For example</dt><dd>{soon.example}</dd>
                    </dl>
                  ) : <p className="help-note">Declared, and empty.</p>}
                  <button className="help-go" onClick={() => onGo(soon.key)}>
                    Open {def.plural} <Icon name="right" size={14} />
                  </button>
                </article>
              );
            })}
          </div>
        </section>
      )}

      {!needle && (
        <section>
          <h3 className="help-section">What the pieces are</h3>
          <dl className="help-parts">
            {PARTS.map((part) => (
              <div key={part.name}>
                <dt>{part.name}</dt>
                <dd>{part.what}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}
    </div>
  );
}
