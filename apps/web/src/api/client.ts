import {
  type Application,
  type ApplicationList,
  type ApplicationSummary,
  type Backlink,
  type Company,
  type CompanyList,
  type CompanyListing,
  type CompanySummary,
  type Direction,
  type EvidencePart,
  type ExperienceNote,
  type ExperienceNoteKind,
  type ExperienceOverview,
  type FitAnalysis,
  getApplication as fetchApplication,
  getApplications as fetchApplications,
  getCompanies as fetchCompanies,
  getCompany as fetchCompany,
  getDirection as fetchDirection,
  getExperience as fetchExperience,
  getExperienceNote as fetchExperienceNote,
  getHealth as fetchHealth,
  getLatestFit as fetchLatestFit,
  getLatestScan as fetchLatestScan,
  getLatestScanAll as fetchLatestScanAll,
  getListing as fetchListing,
  getShortlist as fetchShortlist,
  getSkill as fetchSkill,
  getSkills as fetchSkills,
  getTargets as fetchTargets,
  type Gap,
  type GetApplicationsParams,
  type GetShortlistParams,
  type Health,
  type Job,
  type JobStep,
  type Listing,
  type NotePage,
  type Problem,
  type ProjectSummary,
  type Requirement,
  type ResolvedLink,
  type RoleEntry,
  type RoleSummary,
  type ScanAll,
  type ScanAllCompany,
  type Shortlist,
  type ShortlistListing,
  type SkillsInventory,
  type SkillUse,
  type StorySummary,
  type Targets,
  type Watchlist,
} from "./generated";

export type {
  Application,
  ApplicationList,
  ApplicationSummary,
  Backlink,
  Company,
  CompanyList,
  CompanyListing,
  CompanySummary,
  Direction,
  EvidencePart,
  ExperienceNote,
  ExperienceNoteKind,
  ExperienceOverview,
  FitAnalysis,
  Gap,
  GetApplicationsParams,
  GetShortlistParams,
  Health,
  Job,
  JobStep,
  Listing,
  NotePage,
  ProjectSummary,
  Requirement,
  ResolvedLink,
  RoleEntry,
  RoleSummary,
  ScanAll,
  ScanAllCompany,
  Shortlist,
  ShortlistListing,
  SkillsInventory,
  SkillUse,
  StorySummary,
  Targets,
  Watchlist,
};

/**
 * The result of an API call. On a failure, `code` is the `code` of the problem response.
 * `api_unreachable` is the one code that Web makes itself, for an API that does not answer.
 */
export type ApiResult<T> = { ok: true; data: T } | { ok: false; code: string; traceId?: string };

type ApiResponse<T> = { status: 200; data: T } | { status: number; data: Problem };

async function result<T>(call: () => Promise<ApiResponse<T>>): Promise<ApiResult<T>> {
  try {
    const response = await call();
    if (response.status === 200) return { ok: true, data: response.data as T };
    const problem = response.data as Problem;
    return { ok: false, code: problem.code, traceId: problem.traceId };
  } catch {
    return { ok: false, code: "api_unreachable" };
  }
}

export function getHealth(): Promise<ApiResult<Health>> {
  return result(() => fetchHealth());
}

export function getApplications(params?: GetApplicationsParams): Promise<ApiResult<ApplicationList>> {
  return result(() => fetchApplications(params));
}

export function getApplication(slug: string): Promise<ApiResult<Application>> {
  return result(() => fetchApplication(slug));
}

export function getExperienceNote(kind: ExperienceNoteKind, slug: string): Promise<ApiResult<ExperienceNote>> {
  return result(() => fetchExperienceNote(kind, slug));
}

export function getExperience(): Promise<ApiResult<ExperienceOverview>> {
  return result(() => fetchExperience());
}

export function getSkills(): Promise<ApiResult<SkillsInventory>> {
  return result(() => fetchSkills());
}

export function getSkill(skill: string): Promise<ApiResult<SkillUse>> {
  return result(() => fetchSkill(skill));
}

export function getShortlist(params?: GetShortlistParams): Promise<ApiResult<Shortlist>> {
  return result(() => fetchShortlist(params));
}

export function getCompanies(): Promise<ApiResult<CompanyList>> {
  return result(() => fetchCompanies());
}

export function getCompany(company: string): Promise<ApiResult<Company>> {
  return result(() => fetchCompany(company));
}

export function getListing(company: string, slug: string): Promise<ApiResult<Listing>> {
  return result(() => fetchListing(company, slug));
}

export function getDirection(): Promise<ApiResult<Direction>> {
  return result(() => fetchDirection());
}

export function getTargets(): Promise<ApiResult<Targets>> {
  return result(() => fetchTargets());
}

/** The newest fit analysis of one listing, or `null` if the listing has none. */
export function getLatestFit(company: string, slug: string): Promise<ApiResult<Job | null>> {
  return result(async () => {
    const response = await fetchLatestFit(company, slug);
    return response.status === 200 ? { status: 200, data: response.data.job } : response;
  });
}

/** The newest scan of one company, or `null` if the company has none. */
export function getLatestScan(company: string): Promise<ApiResult<Job | null>> {
  return result(async () => {
    const response = await fetchLatestScan(company);
    return response.status === 200 ? { status: 200, data: response.data.job } : response;
  });
}

export function getLatestScanAll(): Promise<ApiResult<ScanAll | null>> {
  return result(async () => {
    const response = await fetchLatestScanAll();
    return response.status === 200 ? { status: 200, data: response.data.scan } : response;
  });
}
