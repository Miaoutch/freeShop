// Shared types of the Side Panel mod. The plain types describe the data the hooks build (helper cards,
// the context rail, usage rings, the cost split, the advisor card); the module declaration at the end
// lists every value the mod keeps in its pane state ($.state) and what each one holds.
/** State of a helper card. */
export type HelperPhase = 'working' | 'done' | 'failed'

/** Kind of one helper step, shown as its icon. */
export type StepKind = 'Command' | 'Connector' | 'File read' | 'File write' | 'Skill' | 'Web' | 'Subagent' | 'Tool'

/** One step a helper took, shown on its card. */
export type Step = {
  kind: StepKind

  /** Main text of the step. */
  label: string

  /** Secondary text shown dimmed, such as the folder of a file. */
  dim: string

  /** Full path of a file step, so the pane can show the file. */
  path?: string

  /** Present-tense text for the card's live line while this is the latest step. */
  live: string
}

/** A live card for one helper agent: a Claude subagent, or a run on GPT, Gemini or another tool. */
export type Helper = {

  id: string
  description: string

  /** Subagent type or provider label. */
  type: string

  /** Model display name. */
  model: string

  effort: string

  /** True when model and effort come from the helper's own marker and must not be replaced from its transcript. */
  pinned?: boolean

  /** For a Gemini CLI run: its prompt, start time, and the folder name of its transcript. */
  gemini?: { prompt: string; at: number; brain?: string }
  phase: HelperPhase

  /** Start and end times in ms; endedAt is 0 while working. */
  startedAt: number
  endedAt: number

  /** Number of steps taken. */
  count: number

  /** Steps shown on the card. */
  steps: Step[]

  /** Tokens of finished turns, and of the turn in progress. */
  tokens: number
  turnTokens: number

  /** Whether any token count has been seen. */
  hasUsage: boolean

  /** Order in which the helper started. */
  seat: number

  /** Colour index of the card. */
  hue: number
}

/** State of one plan step. */
export type PlanStatus = 'pending' | 'in_progress' | 'completed'

/** The chat's plan (to-do list) shown in the pane. */
export type BandPlan = {
  title: string
  steps: { text: string; status: PlanStatus }[]

  /** Whether the plan has been shown. */
  shown: boolean

  /** Time left for the current step and for the whole plan, and the estimated finish time, as display text. */
  eta: { step: string; all: string; at: string } | null

  /** "Still working" line once every step is done while work goes on. */
  still: string
}

/** One row of the context breakdown. */
export type RailRow = {
  name: string

  /** Used tokens, free space, the auto-compact buffer, or deferred items (loaded on demand). */
  kind: 'used' | 'free' | 'buffer' | 'deferred'
  tokens: number

  /** Colour of the row. */
  color: string
}

/** A name and where it comes from (an MCP server, or a memory file type). */
export type RailName = { name: string; from: string }

/** The context section: tokens used, window size and percent, room before auto-compact, rows, MCP tools and memory files. */
export type RailContext = {

  used: number
  window: number
  percent: number

  /** Tokens left before auto-compact, or null when auto-compact is off or unknown. */
  until: number | null

  rows: RailRow[]

  /** Number and names of the MCP tools loaded, or null. */
  mcp: { count: number; names: RailName[] } | null

  /** Memory files loaded with the chat, or null. */
  memory: RailName[] | null
}

/** A connector shown in the connectors list. */
export type RailConnector = { name: string }

/** What the context rail shows; at is the time of the count. */
export type Rail = {

  at: number
  context: RailContext | null
  connectors: RailConnector[]
}

/** A usage limit reading: percent used, reset time (ms), and whether that reset time has passed. */
export type Quota = { percent: number; resetsAt: number; past: boolean }

/** One ring of a usage table: name, percent used (null for none), whether its reset passed, reset text, and an optional value text. */
export type UsageRing = { name: string; pct: number | null; past: boolean; reset: string; value?: string }

/** A table of usage rings for one provider: label, age of the reading, rows and an optional note. */
export type OutsideTable = { label: string; age: string; rows: UsageRing[]; note?: string }

/** The Claude API credit: amount left, share of the monthly credit, renewal date (long and short), whether renewal is due, age in days, workspace table. */
export type ApiCredit = { value: string; share: number; reset: string; resetShort: string; due: boolean; days: number; table: OutsideTable | null }
/** One account's usage line and table. */
export type OutsideBlock = { id: string; text: string; table: OutsideTable | null }

/** A file the chat wrote, listed under outputs. */
export type Output = { path: string; name: string }

/** A connector used in this chat: key, name, number of uses, order of the last use, last tool, and whether a command-line tool was used. */
export type UsedConnector = {
  key: string
  name: string
  count: number
  seq: number
  last: string
  cli: boolean

  /** MCP server name, used to find where the server is defined. */
  server?: string
}

/** A file read in this chat, or loaded with it (auto), with the order of its last use. */
export type ContextFile = { path: string; auto: boolean; seq: number }

/** A skill used in this chat; always marks a skill loaded with the chat. */
export type UsedSkill = {
  name: string
  count: number
  seq: number
  always: boolean

  /** Path of its SKILL.md when known. */
  path?: string
}

/** Everything used in this chat: connectors, files and skills. */
export type Inventory = { connectors: UsedConnector[]; files: ContextFile[]; skills: UsedSkill[] }

/** Role of a row in the cost split. */
export type SplitRole = 'lead' | 'earlier lead' | 'helpers' | 'advisor' | 'agents'

/** One row of the "what this chat cost" table. */
export type SplitRow = {

  /** Display name of the model. */
  name: string

  /** Model key used for pricing. */
  model: string
  role: SplitRole

  /** Effort level, or several joined with commas. */
  effort: string

  /** Whether fast mode was used; then tokens and cost in USD. */
  fast: boolean
  tokens: number
  usd: number

  /** True when priced at GPT/Gemini API rates (not part of the Claude spend). */
  api?: boolean

  /** Whether a price was found for that model. */
  priced?: boolean

  /** Provider the price was taken from. */
  via?: string

  /** Number of API calls, for API agent rows. */
  calls?: number

  /** Share of the chat's tokens, from 0 to 1. */
  share: number

  /** Tooltip text. */
  tip: string
}

/** Progress of the transcript count: files done out of all files. */
export type Counting = { done: number; of: number }

/** The cost split of a chat. */
export type ChatSplit = {

  rows: SplitRow[]

  /** When it was computed. */
  at?: number

  /** Totals over all rows. */
  tokens: number
  usd: number

  /** What the whole chat would cost on the priciest Claude model used, or null. */
  allOnLead: { name: string; usd: number } | null
}

/** One call to the advisor. */
export type AdvisorCall = {

  /** When the answer arrived, or null when unknown. */
  at: number | null

  /** Answered, redacted, or failed. */
  kind: 'answer' | 'redacted' | 'error'

  /** Answer text, or the error code. */
  text: string

  /** Whether the lead or a helper asked. */
  by: 'lead' | 'helper'

  /** Output tokens of the answer, when known. */
  outTokens?: number
}

/** Data for the advisor card. */
export type AdvisorInfo = {

  /** Display name of the advisor model. */
  name: string

  /** Lead model display name and its effort. */
  lead: string
  leadEffort: string

  /** Every advisor call, oldest first. */
  calls: AdvisorCall[]

  /** Start of the chat, or null. */
  start: number | null

  /** Full id of the advisor model. */
  id?: string

  /** Whether ultracode is on. */
  ultracode?: boolean
}

declare module 'claude-code' {
  // Pane state this mod keeps through $.state, under its plugin name.
  interface PluginState {
    'side-panel': {
      /** Helper cards of this chat. */
      helpers: Helper[]

      /** Tick counter and current time, updated on a timer so time-based text redraws. */
      clock: { tick: number; now: number }

      /** Section ids the user opened or folded. */
      view: { open: string[]; folded: string[] }

      /** Chat cost in USD, or null when unknown. */
      cost: { usd: number | null }

      /** Whether the pane is switched off. */
      off: boolean

      /** The chat's plan, or null. */
      plan: BandPlan | null

      /** Context and connectors data, or null before the first count. */
      rail: Rail | null

      /** Minutes since the context was last counted. */
      age: number

      /** Whether the first prompt has been seen (the pane opens by itself on it). */
      intro: boolean

      /** 5-hour session limit reading. */
      quota: Quota | null

      /** Weekly limit reading. */
      week: Quota | null

      /** Files written in this chat. */
      outputs: Output[]

      /** Connectors, files and skills used in this chat. */
      inv: Inventory

      /** Scroll position of the files and outputs lists. */
      tops: { files: number; outputs: number }

      /** Where each used skill and MCP server is defined on disk, keyed "skill:<name>" or "conn:<server>" ("" when not found). */
      where: Record<string, string>

      /** Latest context token total seen between exact counts, or null. */
      live: number | null

      /** Total tokens of the main transcript, or null. */
      tokens: { total: number | null }

      /** Minutes the chat has spent working, or null. */
      time: { min: number | null }

      /** Whether a turn is running. */
      turn: boolean

      /** Whether the last context count was taken mid-turn, and whether it is out of date. */
      reading: { midTurn: boolean; stale: boolean }

      /** Reset time of the 5-hour and weekly windows for which the "save your work" prompt was already sent. */
      save: { five_hour: number | null; seven_day: number | null }

      /** The cost split, or null. */
      split: ChatSplit | null

      /** Advisor card data, or null. */
      advisor: AdvisorInfo | null
      /** Progress of the transcript count, or null when not counting. */
      counting: Counting | null

      /** Mark of the newest running copy of the mod, so an older copy (after a reload) stops writing state. */
      copy: { mark: string }

      /** Set while the Fable allowance is over, with the time it resets. */
      fableOver: { until: number } | null

      /** Fable weekly window reading. */
      fableRing: Quota | null

      /** The pace forecast line ("Weekly reaches 97% ~Fri 3:00 PM"). */
      nextLimit: { text: string } | null

      /** ChatGPT, Gemini and Claude API usage shown below the rings, or null when none is set up. */
      outsideLine: {
        text?: string
        /** Whether ChatGPT is signed out. */
        down?: boolean

        /** One usage block per ChatGPT account. */
        accounts?: OutsideBlock[]
        /** Gemini usage text. */
        gemini?: string

        /** Usage tables of the providers. */
        tables?: OutsideTable[]

        /** Claude API credit. */
        api?: ApiCredit
      } | null

      /** "Quit and reopen" notice when a newer version is installed than the one running. */
      stale: { text: string } | null

      /** The last /reload-plugins attempt: installed version, time, and whether the command was available. */
      reloadTry: { version: string; at: number; tried: boolean } | null
    }
  }
}
