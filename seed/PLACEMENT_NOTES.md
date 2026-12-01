# Placement notes for topics.json

Generated 2026-11-30 from the 222 topics in `owners.csv`. 213 topics are placed in 25 tabs and 9 are unplaced. 33 topics appear in more than one tab.

## Sources

- **Metabase (Uplevel DB) worked.** I ran aggregate queries only: the live-class sessions of the last ~185 days, linked to topic, cohort and program through the multi-cohort table. No learner data was read. I did not run question 600 itself, because it returns learner names and emails.
- **Confluence KYPs (space CUR):**
  - Applied Agentic AI for Software Engineers: current (3419897890) and archived (3283910665).
  - Applied Agentic AI for Engineering Managers (3289710597) and for PMs (3292463105).
  - FDE Course (3173679106), Fast-track FDE (3462397966) and FDE Accelerator US (3366715432).
  - Advanced ML (3283156997), v2 AI Data Science Program (3156574229) and Data Science Interview Prep (3288334456).
  - Transformative GenAI: SWE Pro Code (3147923489) and India EM (3559391405).
- The SWE agentic topic names in owners.csv match the **archived** SWE KYP. The one exception is "Multi-Agent Systems & Graph Engineering", which is week 5 of the current KYP.

## US and India use the same topic names (check this first)

- India runs its own sessions, but under the same names as the US, for these topics:
  - DSA: Sorting Algorithms, Recursion & Backtracking, Trees and its Variants, Graphs and its Variants, Dynamic Programming.
  - System design: Scalable Systems.
  - Careers: Behavioral Interviews, Offer Negotiation and Strategy, Resume, LinkedIn, & Secure Your Interviews.
  - PM, TPM and EM domain classes.
- A topic can appear only once per tab, so these names sit in the **US** section. The DSA and Careers **India** sections are empty. To send India learners to an India owner, the extension needs the cohort or program as well as the topic.
- The India Transformative GenAI tracks reuse many US agentic names, for example Agentic Fundamentals (Reflex → Reasoning), RAG Knowledge Agents, Multi-Agent Orchestration, RAG Powered Knowledge Agents, Fine-Tuning & Domain Adaptation and the agentic interview-prep topics. Following your rule, these stay in the US agentic tabs. The "India - Transformative GenAI" tab holds only names that India alone uses (plus the shared ones listed below).

## Topics in more than one tab, and why

- **Agentic Pro-code + FDE** (FDE cohorts attend the SWE sessions; FDE Program India attends the India SWE sessions):
  - Agentic AI Foundations and Reflex Agents
  - RAG Powered Knowledge Agents
  - Multi Agent System
  - Conversational & Multimodal Agent - SWE
  - Agent Communication Protocols - SWE
  - Hybrid Search and Retreival
  - Safe, Evaluated and Cost Optimized Agents
  - Fine-Tuning & Domain Adaptation - SWE
  - Fine-Tuning & Domain Adaptation
  - Capstone Enterprise Multi-Agent System - 1 and - 2
- **Agentic Interview Prep + FDE:** the four SWE/EM interview-prep cases. FDE LevelUp cohorts attend them.
- **Agentic Low-code + No-code:** Agentic Fundamentals (Reflex → Reasoning), RAG Knowledge Agents, Multi-Agent Orchestration, Conversational & Multimodal Agents, Specialized Domain Agents, Evaluating and Optimizing Agents, Technical Fine-Tuning & Integration. Each has EM-only sessions, PM/TPM-only sessions and joint sessions. Conversational & Multimodal Agents is also in **FDE**, because FDE India attends it.
- **India Transformative + FDE:** Safe, Evaluated & Cost-Optimized Agents (FDE India attends).
- **India Transformative + SwitchUp:** Multi-Agent Systems (Flagship ML), Build Your Advanced Agent and Conversational Audio Bot Project (Advanced ML), Capstone Project (generic name, also used by FDE India and PwC).
- **No-code + SwitchUp:** Agentic AI Workshop and Evaluation & Optimizing AI Agents. PM/TPM cohorts have sessions, and both are Advanced ML / AI Data Science modules.
- **IP Domain - ML + SwitchUp:** Unsupervised Learning (the known clash).
- **IP Domain - Cloud + SRE:** Cloud Computing & AWS Services, Linux and Networking. The sessions are shared by the Cloud SA and SRE interview-prep programs.
- **IP Domain - Data Engineering + Data Science + Data Analytics:** SQL Programming. It is in all three interview-prep curricula, and Data Science has its own sessions.

## Low-confidence placements (please check)

- **AI-Powered Interview Prep with Claude → DSA (US).** It is the week-1 class before the DSA block in every interview-prep program. It could belong in Careers instead.
- **Systems Design → System Design (India).** Mostly the India Management and PM programs; 2 of its sessions are US PM/TPM interview prep. Question 600's rule treats it as Domain, so it could belong in IP Domain - PM or TPM instead.
- **Specialized Domain Agents, Technical Fine-Tuning & Integration, Agentic AI Workshop, Evaluation & Optimizing AI Agents in No-code.** None of these is in the PM KYP. They are placed on session data only.
- **DL and Time Series Analysis (Data Science IP) and MLOps - Monitoring & Continuous Training (Advanced ML).** Each matches a KYP module exactly, but I found no session rows for them.
- **SwitchUp "AI Data Science" section.** I added this section, which your tab list did not include, for the AI Data Science SwitchUp topics. Most topics in "Advanced ML" are also attended by AI Data Science SwitchUp cohorts.
- **Listed in one tab only, though other cohorts also attend some sessions:**
  - Python Fundamentals 1–3: SwitchUp "Shared" only. SWE, FDE and PM/TPM cohorts are attached to the same sessions.
  - Capstone Project EM - 1: Low-code only. PM/TPM cohorts are on about half of its sessions.
  - Javascript Language and Libraries: Frontend only. Pathway Fullstack cohorts are attached to some sessions.
  - Cloud Security: Security only. One session also has an AWS Cloud SA cohort.
- **Unplaced (9):**
  - Welcome to Interview Kickstart and India Program Orientation: orientation sessions for many programs.
  - Training Session and Immigration Event: events, not curriculum classes.
  - Essentials of Probability: no data found.
  - Four PwC x IK Agentic AI Accelerator topics: that program has no tab.
- **EdgeUP** has no tab. Its cohorts appear on some ML and agentic sessions, and those topics are placed by their main program.

## Update of 2026-12-01: latest agentic and India KYPs

The agentic tabs and **India - Transformative GenAI** now list the latest KYP module names, and **FDE** gains the FDE-only classes Uplevel scheduled from December 2026. Sources:

- **US:**
  - Applied Agentic AI for Software Engineers, "From Sept 2026" (3419897890). The Data Engineers KYP (3292463190) has the same modules.
  - Engineering Managers (3289710597).
  - PMs (3292463105), TPMs (3291840519) and Generic (3291840600). All three share one curriculum.
- **India:** the 18 "Transformative GenAI & Agentic AI + Interview Lab India : 2026 KYP-<role>" pages of 30 Nov 2026. Every page in a track (Pro, Low or No code) has the same agentic modules.
- **Uplevel topic names** (Metabase, aggregate queries only), cohort by cohort:
  - Only the US SWE cohorts of Early-Nov, 2nd Mid-Nov and Early-Dec 2026 have Uplevel's new week 5–10 topics.
  - All other cohorts still use the old names, India and FDE included. So do US SWE cohorts from 2nd Mid-Dec 2026 on.
  - Weeks 1–4 and the capstone keep their old Uplevel names even on the new curriculum.
  - Week 3, "Advanced RAG & Context Engineering", is filed under "RAG Powered Knowledge Agents".

How the old names are kept:
- `alsoMatches` lists the Uplevel names each KYP topic is still filed under. They go in the sheet's **Also matches** column, so those ratings reach the KYP topic's row.
- Old modules with no place in the new KYP are `retired`. They sit in **Older curriculum** with the people they had.
- Weeks the new KYPs merged go to one row. For example, "Multi-Agent Systems & Graph Engineering", "Production Deployment" and "Multi Agent System" all match "Multi-Agent Systems, Graph Engineering & Production Deployment".

Decisions worth checking:
- **India now lists its full curriculum.** Before, it listed only India-only names. India SWE, EM and PM/TPM classes still use the US Uplevel names, so those names now point to two tabs.
  - If the India and US Senders are the same person, nothing changes.
  - If they differ, each learner goes to the Sender of their own program, from the Cohorts tab (India cohorts → India, US cohorts → Agentic). Sessions it can't settle wait for a pick on the Decisions page.
- **India Low-code and No-code** have the same names for their first five modules. They are different classes, so each section lists all five (see the update of 2026-12-01.2 below). The old sections were renamed with their Sender and CC: SWE (Pro-code) → Pro-code, EM → Low-code, Tech Professionals → No-code.
- **India No-code interview prep:** its four weeks are matched to the US PM/TPM topics in **Agentic Interview Prep**, through Also matches. Uplevel files them under the US names.
- **No Uplevel topic yet:**
  - US floaters: "AI-Assisted Coding & Software Engineering" and "Agentic System Design: Architecture & Trade-offs".
  - "Orchestration Patterns & Deployment" and "Multi-Agent Orchestration II".
  - When Uplevel creates them under other names, those names show up under Topics not in any tab. Add them to Also matches.

## Update of 2026-12-01.2: India Low-code and No-code split

The first five India Low-code and No-code modules have the same names but different content and different classes. The first update put them in one shared "Low-code & No-code" section. Now each of the Low-code and No-code sections lists all five:
- Agentic Fundamentals (Reflex → Reasoning)
- RAG Knowledge Agents
- Multi-Agent Orchestration I
- Multi-Agent Orchestration II
- Conversational & Multimodal Agents

What Uplevel shows (Metabase, ratings since June 2026, counts only): both tracks file these classes under the same topic names. Only the class name differs, by instructor, e.g. "RAG Knowledge Agents Live Class with <instructor>". So the sheet can't tell them apart from the topic alone:
- If the Low-code and No-code rows have the same Sender, nothing is asked.
- If they differ, the session waits for a pick on the Decisions page ("India - Transformative GenAI › Low-code" or "› No-code"), unless the learner's cohort is listed in the Cohorts tab with one of the two sections.

Updating the sheet copies each row of the shared section into both sections, with the Sender and CC it reached before, the section's own included. Then the shared section is removed. Nobody's ratings change hands until the team edits a row.

Two India Pro-code topics are also linked to the Low-code and No-code names that Uplevel files them under:
- "Agentic AI Foundations & Reflex Agents" also matches "Agentic Fundamentals (Reflex → Reasoning)". For example, a "Live Agentic AI Foundations and Reflex Agents Class with <instructor>" is filed under that topic.
- "Multimodal Conversational System" also matches "Conversational & Multimodal Agents".
