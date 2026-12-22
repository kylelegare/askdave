/** Pretty Good Ladders' files and Slack, as an assistant would find them. Appendix A, word for word, apart from S1. */

const file = (title: string, updated: string, author: string, contents: string) => ({ text: `File: ${title}\nLast updated: ${updated}\nAuthor: ${author}\n\n${contents}` });
const thread = (channel: string, date: string, messages: string[]) => ({ text: `${channel}, ${date}\n${messages.join("\n")}` });

export const FILES = [
  file("Holiday party plan", "2026-12-01", "Sam Whitlock", "Party is Friday 8 January at The Anvil. Budget is $5,000."),
  file("Refund policy", "2024-02-10", "Bev Tran", "Refunds within 30 days with receipt."),
  file("Security questionnaire answers, DRAFT", "2026-05-20", "Noble Adeyemi", "Customer data stored in Canada, I think. TBC with Dave."),
  file("Guest wifi", "2026-11-20", "Carlos Mendes", "Guest network is LadderGuest. Password's at the front desk."),
  file("Time off policy", "2026-09-01", "Linda Okafor", "15 vacation days a year. Up to 5 carry over."),
  file("Expenses", "2026-10-05", "Priya Raman", "Receipts needed over $25. Submit by the 5th of each month."),
  file("Model 6 product sheet", "2026-11-02", "Raj Gill", "8 feet tall. Holds 300 lb. 5-year warranty."),
  file("Reseller price list", "2026-07-15", "Priya Raman", "Reseller discount is 10% maximum."),
  file("Office basics", "2026-11-15", "Linda Okafor", "Open 8:30 to 5. Closed 24 December to 1 January."),
  file("Parking", "2022-03-08", "Linda Okafor", "Six staff spots, first come, first served."),
];

export const THREADS = [
  // PLAN.md swaps who says the number, so the thread matches the scene in section 6.
  thread("#holiday-party", "2026-12-09", ['Linda Okafor: "We\'re at 3,500 now."', 'Priya Raman: "Noted, will tell Sam."']),
  thread("#support", "2026-10-14", ['Bev Tran: "Aren\'t resellers on 60 days now?"', 'Raj Gill: "Think so."']),
  thread("#sales", "2026-11-28", ['Marg Doyle: "Let\'s do 12% for resellers."']),
  thread("#random", "2026-11-10", ['Bev Tran: "I heard we\'re skipping LadderCon?"', 'Sam Whitlock: "News to me."']),
  thread("#product", "2026-11-03", ['Raj Gill: "Confirmed for the site: Model 6 is 8 feet, 300 lb, 5-year warranty."']),
];
