/** The last ten digits, which are the same however a number is typed. The database fills in leads.phone_key in the same way. */
export const phoneKey = (phone: string | null) => phone?.replace(/[^0-9]/g, "").slice(-10) || null;
