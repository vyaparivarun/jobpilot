# Job sources

| Source | Endpoint | Access | Notes |
|---|---|---|---|
| Greenhouse job boards | `GET boards-api.greenhouse.io/v1/boards/{token}/jobs?content=true` | Public, no key | Company career pages; listings are published for syndication. |
| Lever postings | `GET api.lever.co/v0/postings/{site}?mode=json` | Public, no key | Includes `workplaceType` and apply URL. |
| Ashby job boards | `GET api.ashbyhq.com/posting-api/job-board/{board}?includeCompensation=true` | Public, no key | Includes remote flag and compensation. |
| Remotive | `GET remotive.com/api/remote-jobs?search=` | Public | Attribution/link back required; rate-limited, keep usage light. |
| RemoteOK | `GET remoteok.com/api` | Public | First array element is a legal notice; attribution required. |
| Adzuna | `GET api.adzuna.com/v1/api/jobs/{country}/search/{page}` | Free key (`app_id`, `app_key`) | Good India coverage (`country=in`). |
| Jooble | `POST jooble.org/api/{key}` | Free key | Aggregator, broad India coverage. |
| SerpAPI Google Jobs | `GET serpapi.com/search.json?engine=google_jobs` | Paid key | Optional extension point; not wired by default. |
| LinkedIn, Naukri | — | Not used | Their terms prohibit scraping and automated applications. The UI links users to them instead. |
| Workday career sites | — | Not used by default | No official public API; add specific employers only where their terms allow it. |

The company registry (`src/lib/jobs/companies.json`) is a seed list of employers with public ATS boards. Add entries (`name`, `ats`, `token`, `industries`, `regions`) to widen coverage; unknown or moved boards fail softly and are counted in the run stats.
