/** Normalise to E.164. Bare local numbers are read as UAE numbers; anything ambiguous returns null. */
const AR = "٠١٢٣٤٥٦٧٨٩";
export function normalizePhone(input: string | null | undefined): string | null {
  if (!input) return null;
  let s = input.replace(/[٠-٩]/g, (d) => String(AR.indexOf(d))).replace(/[\s\-().\u200e\u200f\u202a-\u202e]/g, "");
  if (s.startsWith("00")) s = "+" + s.slice(2);
  if (/^\+971\d+$/.test(s)) s = "+971" + s.slice(4).replace(/^0/, "");
  else if (/^971\d{8,9}$/.test(s)) s = "+" + s;
  else if (/^0?5\d{8}$/.test(s)) s = "+971" + s.replace(/^0/, "");
  else if (/^0[2-9]\d{7}$/.test(s)) s = "+971" + s.slice(1);
  else if (!s.startsWith("+")) { if (/^[1-9]\d{9,14}$/.test(s)) s = "+" + s; else return null; }
  if (!/^\+[1-9]\d{7,14}$/.test(s)) return null;
  if (s.startsWith("+971") && !/^\+971(5\d{8}|[2-9]\d{7})$/.test(s)) return null;
  return s;
}
export const maskPhone = (p: string | null) => (p ? p.slice(0, 5) + "•••" + p.slice(-3) : "");
