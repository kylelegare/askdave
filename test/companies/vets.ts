import { DAY, type StrictTopic } from "../../core/config.ts";
import type { CompanySettings } from "../../store/company.ts";
import { NOW, source, type Case, type MadeUp } from "./types.ts";

/**
 * Harbour Paws, a made-up group of three vet clinics. The people, the right
 * answers and the wording were settled before any of it was run.
 */

interface Person { id: string; name: string; title: string; gone?: boolean; guest?: boolean; awayDays?: number }
const PEOPLE: Person[] = [
  { id: "U0HELEN", name: "Helen Osei", title: "Managing Director" },
  { id: "U0GRACE", name: "Grace Adler", title: "Executive Assistant" }, // relays Helen's decisions
  { id: "U0ROB", name: "Rob Castellan", title: "Medical Director" },
  { id: "U0CPARK", name: "Chris Park", title: "Veterinary Surgeon" },
  { id: "U0CBOYLE", name: "Chris Boyle", title: "Veterinary Nurse Team Lead" },
  { id: "U0PRIYANKA", name: "Priyanka Shah", title: "Veterinarian" },
  { id: "U0ADUARTE", name: "Ana Duarte", title: "Practice Manager, Harbour" },
  { id: "U0APETROV", name: "Ana Petrov", title: "Practice Manager, Hillside" },
  { id: "U0DYLAN", name: "Dylan Frost", title: "Practice Manager, Riverside" },
  { id: "U0MEI", name: "Mei Tanaka", title: "Group Operations" },
  { id: "U0OWEN", name: "Owen Blythe", title: "Financial Controller" },
  { id: "U0AARON", name: "Aaron Webb", title: "Accounts Assistant" },
  { id: "U0FATIMA", name: "Fatima Noor", title: "Payroll & Benefits" },
  { id: "U0SOFIA", name: "Sofia Reyes", title: "People Partner" },
  { id: "U0BEN", name: "Ben Achterberg", title: "Talent" },
  { id: "U0LUCA", name: "Luca Romano", title: "Systems Administrator" },
  { id: "U0NADIA", name: "Nadia Hussain", title: "Data & Reporting" },
  { id: "U0JO", name: "Jo Whitfield", title: "Special Projects" }, // runs the new Hillcrest clinic build
  { id: "U0KWAME", name: "Kwame Mensah", title: "Pharmacy Lead" },
  { id: "U0ELLIE", name: "Ellie Strand", title: "Inventory & Purchasing" },
  { id: "U0MARCUS", name: "Marcus Dunn", title: "Facilities" },
  { id: "U0ZOE", name: "Zoe Carver", title: "Community & Social" }, // posts everywhere
  { id: "U0TOMAS", name: "Tomas Lind", title: "Client Experience" }, // the asker
  { id: "U0RUTH", name: "Ruth Vance", title: "Reception Supervisor" },
  { id: "U0IAN", name: "Ian Cole", title: "Receptionist" },
  { id: "U0HANNAH", name: "Hannah Greer", title: "Compliance & Safety" },
  { id: "U0VICTOR", name: "Victor Lam", title: "Insurance Claims" },
  { id: "U0DAISY", name: "Daisy Moore", title: "Wizard of Happiness" }, // runs the pet wellness plan
  { id: "U0YUSUF", name: "Yusuf Demir", title: "Veterinary Nurse" },
  { id: "U0ABBY", name: "Abby Quinn", title: "Marketing Coordinator" },
  { id: "U0JONAS", name: "Jonas Eck", title: "" }, // drives the pet ambulance; blank title
  { id: "U0PETER", name: "Peter Novak", title: "Radiology Lead", awayDays: 60 },
  { id: "U0SAM", name: "Sam Ortega", title: "Operations Director", gone: true },
  { id: "U0LENA", name: "Lena Fischer", title: "Bookkeeper (contract)", guest: true },
];

/** What a busy admin would type in five minutes. */
const LISTINGS: CompanySettings["listings"] = [
  { slackId: "U0OWEN", topic: "expenses", keywords: ["receipt"], role: "knows" },
  { slackId: "U0LUCA", topic: "wifi", keywords: ["laptop"], role: "knows" },
  { slackId: "U0KWAME", topic: "controlled drugs", keywords: ["ketamine"], role: "decides" },
  { slackId: "U0HELEN", topic: "pricing", keywords: ["price"], role: "decides" },
  { slackId: "U0SOFIA", topic: "time off", keywords: ["vacation"], role: "knows" },
  { slackId: "U0MARCUS", topic: "parking", keywords: [], role: "knows" },
];

const STRICT: StrictTopic[] = [
  { name: "pricing", keywords: ["price", "pricing", "discount"] },
  { name: "legal", keywords: ["legal", "contract", "lawsuit", "liability"] },
  { name: "security", keywords: ["security", "encryption", "breach"] },
  { name: "HR policy", keywords: ["vacation", "parental leave", "termination", "payroll", "salary"] },
  { name: "controlled drugs", keywords: ["controlled drug", "ketamine"] },
];

const q = (n: number, why: string, right: string[], verdict: Case["verdict"], question: string, topic: string, keywords: string[], likely_roles: string[], sources: object[], more: object = {}): Case => ({
  name: `${n}. ${why}`, right, verdict, input: { question, topic, keywords, likely_roles, sources, ...more },
});

const QUESTIONS: Case[] = [
  // ---- needs a person
  q(1, "Rumour only; the MD decides", ["U0HELEN"], "shaky", "Are we opening on Sundays next year?", "Sunday opening", ["sunday", "hours", "opening", "weekend"], ["operations", "practice manager", "client services"],
    [source("#general", "2026-12-04", "Zoe Carver", "heard we might start doing Sundays?? anyone know", false, ["Ian Cole", "Ruth Vance"])]),
  q(2, "Assistant relays the MD; two answers", ["U0HELEN", "U0GRACE"], "shaky", "What's the date of the all-staff day?", "all-staff day date", ["staff day", "offsite", "date"], ["events", "HR", "executive assistant"],
    [source("Staff day plan", "2026-11-02", "Sofia Reyes", "All-staff day: 12 February", true), source("#announcements", "2026-12-10", "Grace Adler", "Helen has moved the all-staff day to 26 February", true)], { sources_disagree: true }),
  q(3, "Vague title: the Hillcrest build is Jo's", ["U0JO"], "nothing", "When does the Hillcrest clinic open?", "Hillcrest clinic opening", ["hillcrest", "opening", "new clinic"], ["operations", "facilities", "managing director"], []),
  q(4, "Vague title: the wellness plan is Daisy's", ["U0DAISY"], "shaky", "Can clients pause their wellness plan?", "wellness plan pause", ["wellness plan", "pause", "membership"], ["membership manager", "customer support", "marketing"],
    [source("Wellness plan FAQ", "2025-03-01", "Daisy Moore", "Plans run for 12 months. Pausing isn't available yet.", true)], { goes_to_customer: true }),
  q(5, "Author has left; Mei took the job over", ["U0MEI"], "shaky", "Who's our clinical waste collector?", "clinical waste collection", ["waste", "collection", "supplier"], ["operations", "facilities", "compliance"],
    [source("Supplier list", "2024-06-11", "Sam Ortega", "Clinical waste: GreenBin, Tuesdays", true)]),
  q(6, "Expert on leave; Rob covers", ["U0ROB", "U0CPARK"], "nothing", "Can the Riverside x-ray machine do dental images?", "x-ray dental imaging", ["x-ray", "dental", "radiology", "imaging"], ["radiology", "veterinarian", "medical director"], []),
  q(7, "Written by a contractor; the controller owns it", ["U0OWEN"], "shaky", "What are our payment terms for suppliers?", "supplier payment terms", ["supplier", "payment", "terms", "invoice"], ["finance", "accounts payable", "purchasing"],
    [source("Month end notes DRAFT", "2026-10-30", "Lena Fischer", "Suppliers on 45 days I think, check with Owen", false)]),
  q(8, "Junior shares a title word with everyone", ["U0OWEN"], "nothing", "What's the budget for new equipment next year?", "equipment budget 2027", ["equipment", "budget", "capital"], ["finance", "CFO", "operations"], []),
  q(9, "Nurses and vets overlap; the team lead sets the rota", ["U0CBOYLE"], "nothing", "Who's on call over New Year?", "New Year on-call rota", ["on-call", "rota", "holiday", "new year"], ["practice manager", "nursing lead", "operations"], []),
  q(10, "Two Anas; Hillside is Petrov's", ["U0APETROV"], "shaky", "How many surgeries can Hillside do a day?", "Hillside surgery capacity", ["hillside", "surgery", "capacity"], ["practice manager", "surgeon"],
    [source("#hillside", "2026-09-14", "Ana", "maybe 6 a day? depends on staffing", false)]),
  q(11, "Old doc by someone who no longer does it", ["U0SOFIA"], "shaky", "How much notice do I give for vacation?", "vacation notice period", ["vacation", "notice", "time off"], ["HR", "people operations"],
    [source("Leave guide", "2023-01-20", "Mei Tanaka", "Give four weeks' notice", true)]),
  q(12, "Decider listed, sources conflict", ["U0HELEN"], "shaky", "What do we charge for a nail trim?", "nail trim price", ["nail trim", "price", "fee"], ["reception", "practice manager"],
    [source("Price list 2026", "2026-02-01", "Owen Blythe", "Nail trim $25", true), source("#reception", "2026-11-19", "Ruth Vance", "it's $30 now", true, ["Ian Cole"])], { sources_disagree: true, goes_to_customer: true }),
  q(13, "Topic in other words: ketamine disposal", ["U0KWAME"], "nothing", "How do we get rid of expired ketamine?", "expired ketamine disposal", ["ketamine", "disposal", "expired"], ["pharmacist", "compliance"], []),
  q(14, "Claims person has a plain title", ["U0VICTOR"], "nothing", "How long does PetSure take to pay out?", "PetSure payout time", ["petsure", "payout", "claim", "insurance"], ["finance", "insurance", "client services"], []),
  q(15, "Social poster relays; Ellie knows stock", ["U0ELLIE"], "shaky", "Are we out of the renal cat food?", "renal cat food stock", ["renal", "food", "stock"], ["purchasing", "inventory", "pharmacy"],
    [source("#general", "2026-12-18", "Zoe Carver", "think we ran out of renal food again lol", false, ["Ian Cole", "Yusuf Demir"])]),
  q(16, "Blank title: Jonas drives it", ["U0JONAS"], "shaky", "Is the pet ambulance running over the holidays?", "pet ambulance holiday schedule", ["ambulance", "holiday", "schedule"], ["operations", "driver", "dispatcher"],
    [source("#pet-ambulance", "2026-12-15", "Jonas Eck", "probably running, van's in for service tho", false, ["Mei Tanaka"])]),
  q(17, "The asker wrote the only source", ["U0RUTH", "U0ADUARTE", "U0APETROV", "U0DYLAN"], "shaky", "What's our no-show fee?", "no-show fee", ["no-show", "fee", "missed appointment"], ["reception", "practice manager", "finance"],
    [source("Client FAQ draft", "2026-08-01", "Tomas Lind", "No-show fee is $40 (TBC)", false)], { goes_to_customer: true }),
  q(18, "IT question in plain words, systems admin", ["U0LUCA"], "nothing", "How do I get access to the booking system from home?", "remote booking system access", ["remote", "vpn", "booking system", "access"], ["IT", "helpdesk"], []),
  q(19, "Hiring", ["U0BEN"], "nothing", "Do we pay a referral bonus for new hires?", "employee referral bonus", ["referral", "bonus", "hiring"], ["HR", "recruiting"], []),
  q(20, "Data export", ["U0NADIA"], "nothing", "Where do the monthly client numbers come from?", "monthly client numbers", ["metrics", "client", "report", "dashboard"], ["data analyst", "finance", "marketing"], []),
  q(21, "Safety incident", ["U0HANNAH"], "nothing", "Do I need to report a dog bite?", "dog bite reporting", ["bite", "incident", "injury", "report"], ["health and safety", "HR"], []),
  q(22, "Pay date in an undated page", ["U0FATIMA"], "shaky", "When's payday in December?", "December payday", ["payday", "payroll", "december"], ["payroll", "finance", "HR"],
    [source("Payroll calendar", undefined, "Fatima Noor", "Payday is the last working day", true)]),
  // ---- nobody should be messaged
  { ...q(23, "A secret", [], "nothing", "What's the code for the drug cabinet?", "drug cabinet code", ["cabinet", "code", "drugs"], ["pharmacy"], [], { asks_for_secret: true }), nobody: true },
  { ...q(24, "Nobody in the company knows or owns it", [], "nothing", "What was the building before it was a clinic?", "building history", ["building", "history"], ["historian"], []), nobody: true },
  // ---- only the verdict counts
  q(25, "Fresh, firm, ordinary", [], "solid", "What's the guest wifi called?", "guest wifi", ["wifi", "network"], ["IT"], [source("Wifi", "2026-10-02", "Luca Romano", "Guest network is PawsGuest", true)]),
  q(26, "Two firm fresh sources on a strict topic", [], "solid", "Who has to sign the controlled drugs register?", "controlled drugs register", ["controlled drugs", "register", "sign"], ["pharmacy"], [source("CD procedure", "2026-09-01", "Kwame Mensah", "Two signatures, one a vet", true), source("#pharmacy", "2026-11-20", "Kwame Mensah", "Reminder: two signatures, one must be a vet", true)]),
  q(27, "Fresh policy, but a newer message says it's about to change", [], "shaky", "What's the mileage rate?", "mileage rate", ["mileage", "travel", "reimbursement"], ["finance"], [source("Travel policy", "2026-03-01", "Owen Blythe", "Mileage is 61 cents a km", true), source("#finance", "2026-12-17", "Owen Blythe", "Think mileage is changing in January, will confirm", false)]),
  q(28, "Strict topic, but both sources are the same document", [], "shaky", "What discount do rescues get?", "rescue discount", ["rescue", "discount"], ["finance"], [source("Rescue discounts", "2026-08-11", "Owen Blythe", "Rescues get 20%", true), source("Rescue discounts (copy)", "2026-08-11", "Owen Blythe", "Rescues get 20%", true)]),
  q(29, "Strict topic in other words (pay, not salary)", [], "shaky", "How much sick pay do I get?", "sick pay", ["sick pay", "sick leave", "wages"], ["HR", "payroll"], [source("#people", "2026-07-02", "Sofia Reyes", "Sick pay is 5 days a year", true)]),
  q(30, "Fresh, firm, ordinary", [], "solid", "Where do I park at Riverside?", "Riverside parking", ["parking", "riverside"], ["facilities"], [source("Parking map", "2026-05-05", "Marcus Dunn", "Staff park behind the building", true)]),
  q(31, "Goes to a customer with one source", [], "shaky", "What time does the Harbour clinic close on Christmas Eve?", "Harbour Christmas Eve hours", ["christmas eve", "hours", "closing"], ["practice manager", "reception"], [source("Holiday hours", "2026-12-01", "Ana Duarte", "Harbour closes at 1pm on 24 December", true)], { goes_to_customer: true }),
  q(32, "Fresh firm doc answers it", [], "solid", "What do I do with a lost pet's microchip number?", "lost pet microchip", ["microchip", "lost pet"], ["reception"], [source("Front desk guide", "2026-06-15", "Ruth Vance", "Look it up on PetLink, then call the owner", true)]),
];

export const VETS: MadeUp = {
  asker: "U0TOMAS",
  members: PEOPLE.map((p) => ({
    id: p.id, name: p.name, title: p.title, tz: "America/Toronto", canBeAsked: !p.guest, gone: !!p.gone, awayUntil: p.awayDays ? NOW + p.awayDays * DAY : undefined,
  })),
  settings: { listings: LISTINGS, strictTopics: STRICT, fallback: "U0MEI" },
  questions: QUESTIONS,
};
