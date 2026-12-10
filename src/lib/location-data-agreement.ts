/** Owner-supplied wording for the login card's Location Data Agreement. Do not edit the text without the owner. */
export const LOCATION_AGREEMENT_TITLE = "Location Data Agreement";
export const LOCATION_AGREEMENT_ADMIN_EMAIL = "Admin@trshub.info";
export const LOCATION_AGREEMENT_SUBJECT = "Location Database Check Info";
export const LOCATION_AGREEMENT_ADMIN_HREF = `mailto:${LOCATION_AGREEMENT_ADMIN_EMAIL}?subject=${encodeURIComponent(LOCATION_AGREEMENT_SUBJECT)}`;
export const LOCATION_AGREEMENT_SUPPORT_EMAIL = "Support@trshub.info";
export const LOCATION_AGREEMENT_SUPPORT_HREF = `mailto:${LOCATION_AGREEMENT_SUPPORT_EMAIL}`;

export const LOCATION_AGREEMENT_INTRO = [
  "By logging in, you are in agreement to allow TRSHub to temporarily obtain your precise GPS location data to be used as a check against a custom database.",
  "For more information regarding the contents of that database...",
] as const;
export const LOCATION_AGREEMENT_BODY = [
  "Location data is NEVER STORED except momentarily. Only long enough for the database check to complete which immediately after deletes it from the temporary memory. In general, the only information that is stored is your IP Address which is automatically removed after 6-months.",
  "After you are past the login portal, you may turn your location data off and use the website freely. TRSHub staff thank you for your cooperation and allowing us to do this location check to ensure the safety of the community as a whole.",
] as const;
export const LOCATION_AGREEMENT_QUOTE = "\"Trust isn't assumed. It's Verified\"";
export const LOCATION_AGREEMENT_SIGN_OFF = "- The Reference Standard Team";
export const LOCATION_AGREEMENT_QUESTIONS = "Questions? Comments? Concerns? Contact:";
