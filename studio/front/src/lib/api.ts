/** Свободный JSON из бэка (meta, result агента) — форма зависит от источника. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any

export const API_URL = process.env.NEXT_PUBLIC_API_URL || "/api/v1"

export type ClipStatus =
  | "FOUND" | "RENDERED" | "IN_REVIEW" | "REJECTED" | "APPROVED"
  | "SCHEDULED" | "POSTED" | "MEASURED" | "DISCARDED" | "FAILED"

export type PublishPlan = { platforms: Platform[]; scheduledAt: string | null }
export type PublishOptions = {
  allowed: Platform[]
  defaults: Platform[]
  /** Площадки, которые правила playbook не пускают на предложенное время. */
  playbookDrops: { platform: Platform; reason: string }[]
  suggestedAt: string | null
  current: { platforms: Platform[]; scheduledAt: string } | null
  busy: string[]
  campaign: { name: string; hours: { from: number; to: number } } | null
  timeZone: string
  minGapMin: number
  minLeadMin: number
}

export type Clip = {
  id: number
  template: "STREAMER" | "SETTINGS" | "CAMPAIGN"
  campaignKey: string | null
  streamer: string | null
  game: string | null
  startSec: number | null
  lengthSec: number | null
  hook1: string | null
  hook2: string | null
  killTimes: number[]
  caption: string | null
  youtubeTitle: string | null
  filePath: string | null
  status: ClipStatus
  reviewComment: string | null
  revision: number
  agentNotes: string | null
  meta: Record<string, Json>
  designId?: number | null
  createdAt: string
  updatedAt: string
}

export type Platform = "TIKTOK" | "INSTAGRAM" | "YOUTUBE"

export type Post = {
  id: number
  clipId: number
  platform: Platform
  scheduledAt: string
  postedAt: string | null
  status: "PLANNED" | "UPLOADING" | "SCHEDULED" | "POSTED" | "FAILED" | "CANCELLED"
  url: string | null
  caption: string | null
  crSubmitStatus: "NOT_REQUIRED" | "PENDING" | "SUBMITTED" | "MISSED" | "FAILED"
  crCampaignId: string | null
  lastError: string | null
  meta: Record<string, Json>
  clip?: Pick<Clip, "id" | "hook1" | "hook2" | "streamer" | "campaignKey" | "status" | "game">
}

export type AgentRun = {
  id: number
  agent: "SCOUT" | "EDITOR" | "PUBLISHER" | "ANALYST" | "GUARDIAN" | "SYSTEM"
  jobId: string | null
  sessionId: string
  status: "RUNNING" | "SUCCEEDED" | "FAILED" | "TIMEOUT"
  prompt: string
  result: Json
  error: string | null
  costUsd: string | null
  model: string | null
  usage: Record<string, number> | null
  numTurns: number | null
  durationMs: number | null
  entityType: string | null
  entityId: number | null
  startedAt: string
  finishedAt: string | null
}

export type QueueCounts = Record<"waiting" | "active" | "completed" | "failed" | "delayed" | "paused", number>

export type Paged<T> = { items: T[]; total: number }

/** Ошибка API: бэк отвечает `{ status, message }`, message — ключ (`clip_wrong_status:APPROVED`). */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    /** Ошибки валидации полей: [{ property, constraints: { max: "max" } }]. */
    readonly fields: { property: string; value?: unknown; constraints?: Record<string, string> }[] = [],
  ) {
    super(message)
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_URL}${path}`, {
    ...init,
    headers: { "Content-Type": "application/json", ...(init?.headers || {}) },
  })
  const data = await response.json().catch(() => null)
  if (!response.ok) {
    throw new ApiError(response.status, data?.message || response.statusText, Array.isArray(data?.errors) ? data.errors : [])
  }
  return data as T
}

export const fetcher = <T,>(path: string) => request<T>(path)

export const api = {
  approveClip: (id: number) => request<Clip>(`/clips/${id}/approve`, { method: "POST" }),
  publishOptions: (id: number) => request<PublishOptions>(`/clips/${id}/publish-options`),
  approveWithPlan: (id: number, plan: PublishPlan) =>
    request<Clip>(`/clips/${id}/approve-plan`, { method: "POST", body: JSON.stringify(plan) }),
  rescheduleClip: (id: number, plan: PublishPlan) =>
    request<{ pending?: boolean; done?: boolean }>(`/clips/${id}/reschedule`, { method: "POST", body: JSON.stringify(plan) }),
  rejectClip: (id: number, comment: string) =>
    request<Clip>(`/clips/${id}/reject`, { method: "POST", body: JSON.stringify({ comment }) }),
  clipVideoUrl: (id: number, revision: number) => `${API_URL}/clips/${id}/video?r=${revision}`,
  createCandidate: (body: CandidateInput) => request<Clip>(`/clips/candidates`, { method: "POST", body: JSON.stringify(body) }),
  runScout: (body: ScoutRunParams) => request<ScoutRun>(`/scout/run`, { method: "POST", body: JSON.stringify(body) }),
  campaignOffers: () => request<{ mode: "auto" | "ask"; offers: CampaignOffer[] }>(`/campaign-offers`),
  scanCampaignOffers: () => request<{ jobId: string }>(`/campaign-offers/scan`, { method: "POST" }),
  setCampaignScoutMode: (mode: "auto" | "ask") => request<{ mode: "auto" | "ask" }>(`/campaign-offers/mode`, { method: "PUT", body: JSON.stringify({ mode }) }),
  acceptCampaignOffer: (id: number) => request<{ queued: boolean }>(`/campaign-offers/${id}/accept`, { method: "POST" }),
  rejectCampaignOffer: (id: number) => request<{ rejected: boolean }>(`/campaign-offers/${id}/reject`, { method: "POST" }),
  createDesign: (body: { name: string; fromId?: number }) => request<Design>(`/designs`, { method: "POST", body: JSON.stringify(body) }),
  updateDesign: (id: number, body: { name?: string; description?: string | null; spec?: Partial<DesignSpec> }) =>
    request<Design>(`/designs/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  deleteDesign: (id: number) => request<{ deleted: boolean }>(`/designs/${id}`, { method: "DELETE" }),
  setDefaultDesign: (id: number, kind: "webcam" | "no_webcam") => request<Design[]>(`/designs/${id}/default`, { method: "POST", body: JSON.stringify({ kind }) }),
  designChat: (id: number, message: string, spec: Partial<DesignSpec>) =>
    request<{ reply: string; spec: Partial<DesignSpec>; name: string | null; chat: Design["chat"] }>(`/designs/${id}/chat`, {
      method: "POST",
      body: JSON.stringify({ message, spec }),
    }),
  /** Превью несохранённого черновика — PNG как blob-ссылка. */
  agentInstruction: (name: string) => request<AgentInstruction>(`/agent-instructions/${name}`),
  updateAgentInstruction: (name: string, body: string, baseUpdatedAt?: string) =>
    request<AgentInstruction>(`/agent-instructions/${name}`, { method: "PUT", body: JSON.stringify({ body, baseUpdatedAt }) }),
  agentInstructionVersion: (name: string, id: string) => request<{ id: string; body: string }>(`/agent-instructions/${name}/versions/${id}`),
  restoreAgentInstruction: (name: string, id: string) => request<AgentInstruction>(`/agent-instructions/${name}/versions/${id}/restore`, { method: "POST" }),
  agentInstructionRu: (name: string) => request<{ body: string; updatedAt: string }>(`/agent-instructions/${name}/ru`),
  designDraftPreview: async (id: number, spec: Partial<DesignSpec>, clipId?: number | null) => {
    const res = await fetch(`${API_URL}/designs/${id}/preview.png`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ spec, ...(clipId ? { clipId } : {}) }),
    })
    if (!res.ok) throw new ApiError(res.status, "preview_failed")
    return URL.createObjectURL(await res.blob())
  },
  designPreviewUrl: (id: number, version: string, clipId?: number | null) =>
    `${API_URL}/designs/${id}/preview.png?v=${encodeURIComponent(version)}${clipId ? `&clipId=${clipId}` : ""}`,
  createScoutTarget: (body: ScoutTargetInput) => request<ScoutTarget>(`/scout/targets`, { method: "POST", body: JSON.stringify(body) }),
  updateScoutTarget: (id: number, body: ScoutTargetInput) => request<ScoutTarget>(`/scout/targets/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  deleteScoutTarget: (id: number) => request<{ deleted: boolean }>(`/scout/targets/${id}`, { method: "DELETE" }),
  searchTwitchGames: (q: string) => request<TwitchGame[]>(`/scout/targets/games?q=${encodeURIComponent(q)}`),
  collectStats: () => request<{ jobId: string }>(`/analytics/collect`, { method: "POST" }),
  runAnalyst: () => request<{ jobId: string }>(`/analyst/run`, { method: "POST" }),
  approveProposal: (id: number) => request<Proposal>(`/proposals/${id}/approve`, { method: "POST" }),
  rejectProposal: (id: number, comment?: string) => request<Proposal>(`/proposals/${id}/reject`, { method: "POST", body: JSON.stringify({ comment }) }),
  usageProbe: () => request<{ jobId: string }>(`/agent-runs/usage-probe`, { method: "POST" }),
  guardianScan: () => request<{ jobId: string }>(`/guardian/scan`, { method: "POST" }),
  guardianMode: (mode: "auto" | "notify") => request<GuardianSettings>(`/guardian/settings`, { method: "PUT", body: JSON.stringify({ mode }) }),
  resumeAgents: () => request<GuardianSettings>(`/guardian/resume-agents`, { method: "POST" }),
  resolveIncident: (id: number) => request<Incident>(`/guardian/incidents/${id}/resolve`, { method: "POST" }),
  redecideIncident: (id: number) => request<{ queued: boolean }>(`/guardian/incidents/${id}/redecide`, { method: "POST" }),
  confirmRestricted: (id: number) => request<{ queued: boolean }>(`/guardian/incidents/${id}/restricted`, { method: "POST" }),
  produceCampaignClip: (key: string, idea?: string) =>
    request<Clip>(`/campaigns/${key}/clips`, { method: "POST", body: JSON.stringify(idea ? { idea } : {}) }),
  askClip: (clipId: number, question: string) =>
    request<ClipQuestion>(`/clips/${clipId}/questions`, { method: "POST", body: JSON.stringify({ question }) }),
  unscheduleClip: (id: number) => request<{ done?: boolean; pending?: boolean }>(`/clips/${id}/unschedule`, { method: "POST" }),
  deleteClip: (id: number) => request<{ done?: boolean; pending?: boolean }>(`/clips/${id}`, { method: "DELETE" }),
  createCampaign: (body: CampaignInput) => request<Campaign>(`/campaigns`, { method: "POST", body: JSON.stringify(body) }),
  updateCampaign: (id: number, body: Partial<CampaignInput>) => request<Campaign>(`/campaigns/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  deleteCampaign: (id: number) => request<{ deleted: boolean }>(`/campaigns/${id}`, { method: "DELETE" }),
  updateClip: (id: number, body: Partial<Pick<Clip, "hook1" | "hook2" | "caption" | "youtubeTitle" | "designId">>) =>
    request<Clip>(`/clips/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
}

export type SourceFile = { path: string; sizeMb: number; modifiedAt: string }

export type CandidateInput = {
  sourcePath: string
  streamer: string
  game: string
  windowStart?: number
  windowLength?: number
  idea?: string
}

export type ScoutRunParams = { streamers?: string[]; targetIds?: number[]; periodDays?: number; count?: number; idea?: string; url?: string }

export type ScoutTarget = {
  id: number
  kind: "STREAMER" | "GAME"
  platform: "TWITCH" | "YOUTUBE"
  youtubeHandle: string | null
  title: string
  twitchLogin: string | null
  twitchGame: string | null
  gameFilter: string[]
  label: string | null
  minViews: number
  languages: string[]
  cam: string | null
  delogo: string | null
  designId: number | null
  imageUrl: string | null
  active: boolean
  notes: string | null
  createdAt: string
  stats: { clips: number; inReview: number; posted: number; views: number; lastClipAt: string | null }
}

/** Шаг агента: вызов инструмента или реплика (t — секунды от старта). */
export type AgentStep = { t: number; kind: "tool" | "text"; tool?: string; text: string }

export type AgentRunTrace = {
  id: number
  agent: string
  task: string | null
  status: "RUNNING" | "SUCCEEDED" | "FAILED" | "TIMEOUT"
  model: string | null
  startedAt: string
  finishedAt: string | null
  durationMs: number | null
  error: string | null
  result: {
    decision?: string
    reason?: string
    hook1?: string
    hook2?: string
    startSec?: number
    lengthSec?: number
    ok?: boolean
    issues?: string[]
    /** Scout: сколько выбрал и что отклонил. */
    picked?: number
    skipped?: { momentId: string; reason: string }[]
  } | null
  steps: AgentStep[]
}

export type PickTrace = {
  momentId: string
  stage: "downloading" | "cam" | "done" | "failed" | null
  stageAt: string | null
  error: string | null
  clip: {
    id: number
    status: string
    editorStage: string | null
    hook1: string | null
    hook2: string | null
    lengthSec: number | null
    revision: number
    agentNotes: string | null
    reviewComment: string | null
    renderedAt: string | null
    createdAt: string
    updatedAt: string
  } | null
  agentRuns: AgentRunTrace[]
}

export type ScoutRunTrace = { id: number; status: string; agentRuns: AgentRunTrace[]; picks: PickTrace[] }

export type AgentInstructionSummary = { name: string; label: string; model: string | null; description: string; size: number; updatedAt: string }
export type AgentInstruction = AgentInstructionSummary & { body: string; versions: { id: string; savedAt: string }[] }

export type ScoutTargetInput = {
  kind?: ScoutTarget["kind"]
  platform?: ScoutTarget["platform"]
  twitch?: string
  gameFilter?: string[]
  label?: string | null
  minViews?: number
  languages?: string[]
  cam?: string | null
  notes?: string | null
  active?: boolean
  designId?: number | null
  /** YouTube-канал Twitch-стримера: ссылка/@ник, "" — убрать, не передано — Studio ищет сама. */
  youtube?: string | null
}

export type CampaignOffer = {
  id: number
  crCampaignId: string
  name: string
  organization: string | null
  status: "NEW" | "PROPOSED" | "SKIPPED" | "JOINING" | "ACTIVE" | "FAILED" | "REJECTED"
  kind: "footage" | "streamer" | "other" | null
  fit: boolean | null
  score: number | null
  reason: string | null
  data: {
    payouts?: { platform: string; rateCents: number; minPayoutCents: number }[]
    budgetCents?: number
    spentPercent?: number
    creators?: number
    joined?: boolean
    description?: string
  }
  config: { title: string; game: string | null; tagline: string; platforms: string[]; minSec: number; maxSec: number; rules: string[] } | null
  campaignKey: string | null
  error: string | null
  createdAt: string
  updatedAt: string
}

export type DesignSpec = {
  layout: "panel" | "full" | "stack" | "float"
  accent: string
  background: { type: "grid" | "solid" | "gradient" | "blur"; color: string; color2: string; glow: boolean }
  panel: { height: number }
  hook: { color: string; color2: string | null; size: number; italic: boolean; decor: boolean; second: boolean; stroke: number; strokeColor: string; seconds?: number }
  pills: { show: boolean; items: { text: string; style: "pink" | "outline" | "accent" | "solid" }[] }
  webcam: { enabled: boolean; position: "left" | "right" | "center"; scale: number; radius: number; border: boolean; height: number; width?: number; y?: number; borderColor?: string }
  info: { show: boolean }
  gameplay: { cropWidth: number; offsetX: number; grade?: boolean }
  subtitles: { show: boolean; y: number | null; size: number; highlight: string | null; italic?: boolean }
  killCounter: { show: boolean }
  bottomLine: boolean
  /** Врезки HUD игры (HP/броня, килфид): кусок исходника поверх кадра. */
  hud?: { name: string; src: string; x: number; y: number; scale: number; radius: number; border: boolean; dim: boolean; anchor?: "card"; borderColor?: string }[]
  hudByStreamer?: Record<string, Record<string, string>>
}

export type Design = {
  id: number
  name: string
  description: string | null
  renderer: "classic" | "design"
  spec: Partial<DesignSpec>
  builtin: boolean
  defaultFor: "webcam" | "no_webcam" | null
  chat: { role: "user" | "assistant"; text: string; at: string }[]
  needsWebcam: boolean
  usage?: { clips: number; targets: number }
  updatedAt: string
}

export type TwitchGame = { name: string; imageUrl: string | null; viewers: number }

export type ScoutMoment = {
  id: string
  targetId?: number
  streamer: string
  streamerLogin?: string
  clipSlug?: string
  vodId: string
  vodTitle: string
  vodCreatedAt: string
  game: string | null
  windowStart: number
  windowLength: number
  at: number
  signal: "chat" | "clip" | "link" | "game_clip" | "replay" | "comments"
  score: number
  detail: string
  samples: string[]
}

export type ScoutPick = { momentId: string; game: string; idea: string; reason: string; clipId?: number; sourcePath?: string; error?: string }

export type ScoutRun = {
  id: number
  trigger: "cron" | "manual"
  status: "SCANNING" | "DECIDING" | "FETCHING" | "DONE" | "NOTHING_NEEDED" | "FAILED"
  params: ScoutRunParams
  needed: number
  moments: ScoutMoment[]
  picks: ScoutPick[]
  error: string | null
  createdAt: string
  finishedAt: string | null
}

export type VodSource = {
  id: number
  streamer: string
  externalId: string
  url: string
  title: string
  durationSec: number
  recordedAt: string
  status: string
  meta: { game?: string; chat?: { minute: number; count: number; samples: string[] }[]; chatScannedAt?: string }
}

export type AnalyticsRow = {
  postId: number
  clipId: number
  platform: Platform
  url: string
  postedAt: string
  capturedAt: string | null
  views: number | null
  views24h: number | null
  likes: number | null
  comments: number | null
  shares: number | null
  earningsCents: number
  earningsEstimated: boolean
  streamer: string | null
  campaignKey: string | null
  hook1: string | null
  hook2: string | null
  lengthSec: number | null
  imported: boolean
}

export type AnalyticsOverview = {
  days: number
  totals: { posts: number; clips: number; views: number; likes: number; earningsCents: number; lastCapturedAt: string | null }
  byPlatform: { platform: Platform; posts: number; measured: number; views: number; avgViews: number | null; likes: number }[]
  bySource: { key: string; kind: "campaign" | "streamer"; clips: number; posts: number; views: number; avgViews: number | null; earningsCents: number }[]
  daily: ({ day: string } & Record<Platform, number>)[]
}

export type Proposal = {
  id: number
  title: string
  text: string
  evidence: { text?: string }
  playbookPatch: Record<string, Json> | null
  status: "PENDING" | "APPROVED" | "REJECTED"
  decisionComment: string | null
  decidedAt: string | null
  createdAt: string
}

export type PlaybookEntry = { id: number; key: string; value: Json; version: number; proposalId: number | null; updatedAt: string }

export type TokenStats = { runs: number; succeeded: number; failed: number; inputTokens: number; outputTokens: number; costUsd: number; avgDurationMs: number | null }

export type AgentCardData = {
  agent: "SCOUT" | "EDITOR" | "PUBLISHER" | "ANALYST" | "GUARDIAN"
  /** background — Claude не запущен, но идёт фоновая работа агента (скачивание, рендер, сабмит). */
  state: "running" | "background" | "queued" | "idle"
  background: { name: string; label: string; state: string; entity: string | null; startedAt: string | null }[]
  running: { id: number; task: string; startedAt: string; entityType: string | null; entityId: number | null; model: string | null } | null
  queue: { waiting: number; delayed: number; next: { name: string; runAt: string; state: string }[] }
  last: { id: number; status: AgentRun["status"]; startedAt: string; finishedAt: string | null; prompt: string } | null
  day: TokenStats | null
  week: TokenStats | null
  schedule: { label: string; nextAt: string | null }
  /** Настроено: какая модель на какой задаче (opus / sonnet / haiku). */
  modelTasks: { task: string; model: string }[]
  /** Чем реально работал за 7 дней. */
  models: { model: string; runs: number }[]
}

export type RateWindow = { utilization: number; resetsAt: string | null }

export type AgentStats = {
  subscription: { status: string; fiveHour: RateWindow | null; sevenDay: RateWindow | null; capturedAt: string } | null
  studio: Record<"fiveHours" | "day" | "week", { inputTokens: number; outputTokens: number; runs: number }>
  agents: AgentCardData[]
}

export type GuardianSettings = { mode: "auto" | "notify"; agentsPaused: { until: string; reason: string } | null }

export type Incident = {
  id: number
  kind: string
  entityType: string | null
  entityId: number | null
  status: "OPEN" | "WAITING" | "FIXED" | "ESCALATED" | "RESOLVED"
  severity: "info" | "warning" | "critical"
  summary: string
  details: Record<string, Json>
  diagnosis: string | null
  confidence: number | null
  action: string | null
  actionResult: Record<string, Json> | null
  createdAt: string
  resolvedAt: string | null
}

export type CampaignRates = Partial<Record<Platform, { cpmCents: number; minPayoutCents: number }>>

export type Campaign = {
  id: number
  key: string
  title: string
  active: boolean
  crCampaignId: string | null
  platforms: Platform[]
  rates: CampaignRates
  layout: "single" | "split"
  sources: { files?: string[]; dir?: string }
  overviewFps: number
  game: string | null
  header: string | null
  tagline: string
  labels: [string, string] | null
  cta: [string, string] | null
  minSec: number
  maxSec: number
  stock: number
  rules: string[]
  keywords: string[]
  notes: string | null
  stats: { inWork: number; inReview: number; scheduled: number; posted: number; views: number; earningsCents: number }
}

export type CampaignInput = Omit<Campaign, "id" | "key" | "crCampaignId" | "stats"> & { crCampaign?: string; key?: string }

export type ClipQuestion = {
  id: number
  clipId: number
  question: string
  answer: string | null
  status: "PENDING" | "ANSWERED" | "FAILED"
  channel: "dashboard" | "telegram"
  createdAt: string
  answeredAt: string | null
}

export type DashboardSummary = {
  publishMode: "live" | "draft"
  guardianMode: "auto" | "notify"
  agentsPaused: { until: string; reason: string } | null
  inReview: number
  proposalsPending: number
  incidentsEscalated: number
  incidents: { id: number; summary: string; severity: string; createdAt: string }[]
  running: { agent: string; task: string; startedAt: string }[]
  subscription: { fiveHour: RateWindow | null; sevenDay: RateWindow | null; capturedAt: string } | null
  stock: number
}

export type TaskJob = {
  id: string
  queue: "agent" | "mech"
  name: string
  label: string
  state: "active" | "waiting" | "delayed" | "failed"
  ref: { kind: "clip" | "post" | "candidate" | "incident" | "question" | "campaign"; id: string } | null
  runAt: string
  createdAt: string
  processedOn: string | null
  finishedOn: string | null
  attemptsMade: number
  attempts: number
  failedReason: string | null
}

export type TasksOverview = {
  running: TaskJob[]
  queued: TaskJob[]
  failed: TaskJob[]
  nextPublication: {
    clipId: number
    scheduledAt: string
    platforms: Platform[]
    hook: string | null
    label: string | null
    crSubmit: boolean
  } | null
  crSubmits: { id: number; clipId: number; platform: Platform; url: string | null; postedAt: string; deadline: string; lastError: string | null }[]
  crons: { name: string; title: string; who: string; detail: string; cron: string; nextRunAt: string; lastRunAt: string | null }[]
}
