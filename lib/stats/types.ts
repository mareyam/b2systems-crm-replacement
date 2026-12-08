export type DealStatus = "Funded" | "Approved" | "Pending" | "Declined" | "Open";
export const STATUSES: DealStatus[] = ["Funded", "Approved", "Pending", "Declined", "Open"];

/** One editable cell of the spreadsheet: what it says and where it is (row and column are 0-based). */
export type Field = { v: string; row: number; col: number };
export type Link = { label: string; url: string };
export type Offer = { lender: Field; approved: Field; declined: Field; status: Field; state: DealStatus; amount: number | null };

/** One merchant's block in a monthly tab. */
export type Deal = {
  id: string; tab: string; month: string; date: string; row: number;
  business: Field; owner: Field; email: Field; phone: Field;
  agent: string; status: DealStatus; offers: Offer[]; notes: string; links: Link[];
  approved: number | null; requested: number | null; monthlyRevenue: number | null;
};
/** One row of the ALL FUNDED DEALS tab: the record of what was funded. */
export type Funded = {
  id: string; row: number; tab: string; month: string; date: string; business: string; owner: string; email: string; phone: string; lender: string;
  amount: number; counted: number; consolidation: boolean; term: string; product: string; renewal: boolean; state: string; notes: string;
  commission: number | null; psf: number | null;
};
export type NotAccepted = { date: string; business: string; owner: string; agent: string; status: string; offer: string; notes: string; declineType: string; recovery: string };
export type Note = { when: string; tab: string; cell: string; business: string; text: string };

export type StatsData = {
  deals: Deal[]; funded: Funded[]; notAccepted: NotAccepted[]; notes: Note[];
  headline: Record<string, number>; // what each monthly tab's own "Total Funded" says
  issues: { duplicateFunded: string[]; fundedWithoutAmount: string[]; mergedDeals: number };
  readAt: string;
};
