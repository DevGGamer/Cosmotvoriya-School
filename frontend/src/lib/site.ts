/**
 * School contacts and legal details — ONE place for the footer, the «Забыли пароль?» dialog
 * and the legal documents (/privacy, /consent, /offer).
 *
 * Fill these in before launch. Empty values are hidden on the site (contacts) or shown as
 * «не указано» with a "document is being prepared" notice (legal pages) — never invented.
 */
interface SiteConfig {
  brand: string;
  /** Declined forms of the brand for Russian texts: «в Космотворию», «ученики Космотвории». */
  brandAcc: string;
  brandGen: string;
  /** What a student is called inside the universe. */
  student: string;
  url: string;
  contacts: { phone: string; email: string; telegram: string };
  legal: { name: string; inn: string; ogrn: string; address: string; email: string; effectiveDate: string };
}

export const SITE: SiteConfig = {
  brand: "Космотвория",
  brandAcc: "Космотворию",
  brandGen: "Космотвории",
  student: "космотворец",
  /** Public site address, e.g. "https://космотвория.рф". */
  url: "",

  contacts: {
    phone: "", // "+7 (900) 000-00-00"
    email: "", // "hello@example.ru"
    telegram: "", // "pixelverse_school" (without @)
  },

  /** Operator of personal data and the party to the offer. */
  legal: {
    /** "ИП Иванов Иван Иванович" or "ООО «…»". */
    name: "",
    inn: "",
    /** ОГРН / ОГРНИП. */
    ogrn: "",
    address: "",
    /** Address for personal-data requests and claims. */
    email: "",
    /** Date the current wording takes effect, e.g. "1 февраля 2027 г.". */
    effectiveDate: "",
  },
};

export const hasLegalDetails = () =>
  Boolean(SITE.legal.name && SITE.legal.inn && SITE.legal.ogrn && SITE.legal.address && SITE.legal.email);

export const telegramUrl = (handle: string) => `https://t.me/${handle.replace(/^@/, "")}`;
