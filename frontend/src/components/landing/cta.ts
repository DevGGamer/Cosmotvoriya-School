/** One call to action across the whole landing — same words everywhere. */
export const CTA_LABEL = "Записаться на бесплатный урок";
export const CTA_SHORT = "Бесплатный урок";

export const scrollToSection = (selector: string) =>
  document.querySelector(selector)?.scrollIntoView({ behavior: "smooth" });

export const scrollToEnrollment = () => scrollToSection("#enrollment");
