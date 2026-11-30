export function legalPagesPublished() {
  return process.env.BOND_LEGAL_PUBLISHED === "true" &&
    Boolean(process.env.BOND_OPERATOR_NAME?.trim() && process.env.BOND_OPERATOR_ADDRESS?.trim() && process.env.BOND_CONTACT_EMAIL?.trim());
}
