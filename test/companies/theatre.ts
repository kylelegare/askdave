import type { Member } from "../../store/company.ts";
import { source, type MadeUp } from "./types.ts";

/**
 * A made-up theatre. Its questions were kept from whoever was changing the
 * routing until the changes were done, to show whether they'd help a company
 * nobody had tuned for. Now that it's here, it can't be used that way again.
 */

const m = (id: string, name: string, title: string): Member => ({ id: `U0${id}`, name, title, tz: "America/Toronto", canBeAsked: true, gone: false });

/** Question, topic, keywords, likely roles, who'd know, sources, anything else. */
type Row = [string, string, string[], string[], string[], object[], object?];
const ROWS: Row[] = [
  ["Are we touring in the spring?", "spring tour", ["tour", "spring"], ["production", "marketing", "artistic director"], ["U0IRIS"], [source("#general", "2026-12-02", "Quin Hale", "someone said we're touring?", false, ["Opal Reid"])]],
  ["How do I claim travel?", "travel expenses", ["travel", "expense", "claim"], ["finance", "HR"], ["U0TESS"], []],
  ["Who fixes the lobby heating?", "lobby heating", ["heating", "lobby", "repair"], ["facilities", "maintenance"], ["U0JAN"], []],
  ["Who's our biggest donor contact?", "donor contacts", ["donor", "sponsor", "fundraising"], ["fundraising", "development"], ["U0KIT"], []],
  ["How do I reset my email?", "email reset", ["email", "account"], ["IT", "office manager"], ["U0NED"], []],
  ["Can volunteers get free tickets?", "volunteer tickets", ["volunteer", "comp", "tickets"], ["volunteer manager", "box office"], ["U0OPAL"], []],
  ["What time is the get-in on Friday?", "Friday get-in time", ["get-in", "load-in", "schedule"], ["production manager", "stage manager"], ["U0GIL", "U0CAL"], []],
  ["Do we have a costume we can lend a school?", "costume loan", ["costume", "loan", "school"], ["costume", "education"], ["U0FERN"], []],
  ["When are contracts for actors issued?", "actor contracts", ["contract", "actor"], ["HR", "company manager", "legal"], ["U0PIA"], [source("notes", "2026-10-01", "Cal Mbeki", "Pia usually does them in January?", false)]],
  ["Is the bar open on preview nights?", "bar preview nights", ["bar", "preview"], ["front of house", "hospitality"], ["U0QUIN"], []],
  ["What's the wifi for the rehearsal room?", "rehearsal wifi", ["wifi", "rehearsal"], ["IT"], ["U0NED"], [source("Old handbook", "2022-01-01", "Pia Conti", "Network is NorthGuest")]],
  ["What's next year's salary budget?", "salary budget", ["salary", "budget"], ["finance", "CEO"], ["U0TESS", "U0BO", "U0IRIS"], []],
  ["Which gels do we stock?", "lighting gels", ["gel", "lighting"], ["lighting technician", "production"], ["U0ANYA"], []],
  ["What did the critic from the Star say?", "Star review", ["review", "press", "critic"], ["marketing", "PR"], ["U0LIV"], []],
];

export const THEATRE: MadeUp = {
  asker: "U0ASKER",
  members: [
    m("ASKER", "Leo Finch", "Box Office Assistant"),
    m("IRIS", "Iris Caldwell", "Artistic Director & CEO"),
    m("BO", "Bo Lindqvist", "General Manager"),
    m("TESS", "Tess Amari", "Bookkeeper"),
    m("GIL", "Gil Rourke", "Production Manager"),
    m("ANYA", "Anya Volkov", "Head of Lighting"),
    m("CAL", "Cal Mbeki", "Stage Manager"),
    m("DEE", "Dee Santos", "Box Office Manager"),
    m("FERN", "Fern Hollis", "Wardrobe Supervisor"),
    m("HUGO", "Hugo Blanc", "Front of House Manager"),
    m("JAN", "Jan Kowal", "Building Superintendent"),
    m("KIT", "Kit Marlow", "Development Officer"),
    m("LIV", "Liv Stern", "Press & Marketing"),
    m("MAX", "Max Obi", "Education Associate"),
    m("NED", "Ned Price", "Tech"),
    m("OPAL", "Opal Reid", "Volunteer Coordinator"),
    m("PIA", "Pia Conti", "Company Administrator"),
    m("QUIN", "Quin Hale", "Bar Supervisor"),
  ],
  settings: {
    listings: [
      { slackId: "U0GIL", topic: "set builds", keywords: ["scenery"], role: "decides" },
      { slackId: "U0DEE", topic: "ticket refunds", keywords: ["refund"], role: "knows" },
    ],
    fallback: "U0BO",
  },
  questions: ROWS.map(([question, topic, keywords, likely_roles, right, sources, more]) => ({ name: topic, right, input: { question, topic, keywords, likely_roles, sources, ...more } })),
};
