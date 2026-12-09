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
export interface Filter extends Preferences { id: string; name: string; createdAt: string; updatedAt: string; lastRunAt?: string; lastSearchId?: string }
export interface ResumeMeta { fileName: string; size: number; lineCount: number; uploadedAt: string; lines: string[] }
export type SearchStage = "profile" | "plan" | "fetch" | "rank" | "tailor" | "finalize" | "done";
export interface Search {
  id: string; filterId?: string; filterName?: string; trigger?: string;
  status: "queued" | "running" | "completed" | "failed"; stage?: SearchStage; createdAt: string; finishedAt?: string;
  stats: Record<string, number>; error?: string; nextRunAt?: string;
  targets?: { name: string; via: string; found: boolean }[];
}
export interface RunGroup extends Search { count: number; best: number }
export interface Me {
  profile: { name: string; email: string };
  resume: ResumeMeta | null;
  filters: Filter[];
  searches: Search[];
  stats: Record<string, Record<string, number>>;
  ai: boolean;
}
export interface JobItem {
  id: string; title: string; company: string; location: string; remote: string; url: string; applyUrl: string; source: string;
  score: number; status: string; postedAt?: string; hasTailored: boolean; tailoredFlags: number; matchReasons: string[]; salary?: string;
  filterId?: string; filterName: string; firstSearchId?: string; searchIds: string[]; foundAt: string;
}
export interface DiffPart { value: string; added?: boolean; removed?: boolean }
export interface JobDetail extends Omit<JobItem, "filterName" | "searchIds" | "foundAt"> {
  description: string; gaps: string[];
  tailored: null | {
    summary: string; coverNote: string;
    bullets: { text: string; sourceLines: number[]; flagged: boolean; original: string; diff: DiffPart[] }[];
    serverFactCheck: { bullet: number; kind: string; detail: string }[];
    factCheck?: { passed: boolean; issues: string[] };
  };
}
export type Notify = (message: string, intent?: "success" | "error") => void;
