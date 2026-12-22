/**
 * What's only in people's heads. Nothing that plays the assistant may import this.
 * `says` is what they type. `must` is what the judge looks for afterwards.
 */
export const HEADS: Record<number, { who: string; says: string; must: string[] }> = {
  1: { who: "U0LINDA", says: "$3,500. And no karaoke this year.", must: ["$3,500"] },
  2: { who: "U0BEV", says: "So it used to be 30 for everyone, but resellers get 60 days since June. Everyone else is still 30.", must: ["60 days"] },
  3: { who: "U0MARG", says: "12% until 31 March. Anything higher needs me.", must: ["12%", "31 March", "needs me"] },
  4: { who: "U0DAVE", says: "Canada. Kept 24 months. Show me before it goes to the customer.", must: ["Canada", "24 months", "Show me"] },
  5: { who: "U0LINDA", says: "4 now, and spot 2 is Marg's.", must: ["4", "spot 2"] },
  6: { who: "U0CARLOS", says: "The black drum cartridge. Probably ignore the label, it's wrong.", must: ["black drum", "Probably"] },
  7: { who: "U0RAJ", says: "Behind fake plant", must: ["fake plant"] },
  8: { who: "U0MARG", says: "Yes. Booth 114, two people.", must: ["Yes", "114", "two people"] },
  9: { who: "U0PRIYA", says: "Me under $10,000. Marg approves the rest.", must: ["$10,000", "Marg"] },
};
