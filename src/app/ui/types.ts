export interface Preferences {
  jobType: "full-time" | "part-time" | "contract" | "internship";
  function: string;
  seniority: "entry" | "associate" | "mid" | "senior" | "lead";
  locations: string[];
  remote: "remote" | "hybrid" | "onsite" | "any";
  industries: string[];
  targetCompanies: string[];
  brief: string;
  excludeKeywords: string[];
  dailyAutoSearch: boolean;
}
export interface ResumeMeta { fileName: string; size: number; lineCount: number; uploadedAt: string; lines: string[] }
export type SearchStage = "profile" | "plan" | "fetch" | "rank" | "tailor" | "finalize" | "done";
export interface Search { id: string; status: "queued" | "running" | "completed" | "failed"; stage?: SearchStage; createdAt: string; stats: Record<string, number>; error?: string; nextRunAt?: string }
export interface Me { profile: { name: string; email: string }; resume: ResumeMeta | null; preferences: Preferences | null; searches: Search[] }
export interface JobItem {
  id: string; title: string; company: string; location: string; remote: string; url: string; applyUrl: string; source: string;
  score: number; status: string; postedAt?: string; hasTailored: boolean; tailoredFlags: number; matchReasons: string[]; salary?: string;
}
export interface DiffPart { value: string; added?: boolean; removed?: boolean }
export interface JobDetail extends JobItem {
  description: string; gaps: string[];
  tailored: null | {
    summary: string; coverNote: string;
    bullets: { text: string; sourceLines: number[]; flagged: boolean; original: string; diff: DiffPart[] }[];
    serverFactCheck: { bullet: number; kind: string; detail: string }[];
    factCheck?: { passed: boolean; issues: string[] };
  };
}
