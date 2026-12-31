// Reserved internal identifier for Better Auth. No email delivery or ownership claim.
export function farmerLogin(raw: string) {
  if (!/^[+0-9 ()-]{9,24}$/.test(raw)) return null;
  const digits = raw
    .replace(/[ ()-]/g, "")
    .replace(/^(?:[+]?996|0)(?=[0-9]{9}$)/, "");
  return /^[0-9]{9}$/.test(digits) ? "996" + digits + "@phone.invalid" : null;
}
