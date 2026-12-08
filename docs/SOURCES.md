# Job sources

| Source | Endpoint | Access | Notes |
|---|---|---|---|
| Greenhouse job boards | `GET boards-api.greenhouse.io/v1/boards/{token}/jobs?content=true` | Public, no key | Company career pages; listings are published for syndication. |
| Lever postings | `GET api.lever.co/v0/postings/{site}?mode=json` | Public, no key | Includes `workplaceType` and apply URL. |
| Ashby job boards | `GET api.ashbyhq.com/posting-api/job-board/{board}?includeCompensation=true` | Public, no key | Includes remote flag and compensation. |
| Remotive | `GET remotive.com/api/remote-jobs?search=` | Public | Attribution/link back required; rate-limited, keep usage light. |
| RemoteOK | `GET remoteok.com/api` | Public | First array element is a legal notice; attribution required. |
| Himalayas | `GET himalayas.app/jobs/api/search?q=&country=` | Public; optional free key (`HIMALAYAS_API_KEY`, 10k req/day) | Official API. Apply must use `applicationLink`; show Himalayas as the source; don't re-syndicate. |
| We Work Remotely | `GET weworkremotely.com/categories/{category}.rss` | Public RSS | Link back to WWR (we always link to the original listing). |
| Adzuna | `GET api.adzuna.com/v1/api/jobs/{country}/search/{page}` | Free key (`app_id`, `app_key`) | Good India coverage (`country=in`). |
| Jooble | `POST jooble.org/api/{key}` | Free key | Aggregator, broad India coverage. |
| SerpAPI Google Jobs | `GET serpapi.com/search.json?engine=google_jobs` | Paid key | Optional extension point; not wired by default. |
| LinkedIn, Naukri, Indeed, Glassdoor, ZipRecruiter, Wellfound | — | Not used | No free public API, and their terms prohibit scraping and automated applications. The UI links users to them instead. |
| HiringCafe, YC Work at a Startup, Welcome to the Jungle | — | Covered indirectly | No public API; most of their listings come from company Greenhouse/Lever/Ashby boards, which we read directly via the company registry. |
| Workday career sites | — | Not used by default | No official public API; add specific employers only where their terms allow it. |

The company registry (`src/lib/jobs/companies.json`) is a seed list of employers with public ATS boards. Add entries (`name`, `ats`, `token`, `industries`, `regions`) to widen coverage; unknown or moved boards fail softly and are counted in the run stats.
