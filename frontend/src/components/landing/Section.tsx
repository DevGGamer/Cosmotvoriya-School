import { ReactNode } from "react";
import { motion } from "framer-motion";

/**
 * Shared landing primitives. One accent colour (primary) — no gradient text; headings in
 * the readable Unbounded face; compact rhythm on phones (the whole page targets ≤8 phone
 * screens). Animations respect `prefers-reduced-motion` via <MotionConfig> in App.tsx.
 */

/** Scroll-reveal wrapper: fade-up on first enter. */
export const Reveal = ({
  children,
  delay = 0,
  y = 24,
  className,
}: {
  children: ReactNode;
  delay?: number;
  y?: number;
  className?: string;
}) => (
  <motion.div
    initial={{ opacity: 0, y }}
    whileInView={{ opacity: 1, y: 0 }}
    viewport={{ once: true, margin: "-80px" }}
    transition={{ duration: 0.5, delay, ease: [0.22, 1, 0.36, 1] }}
    className={className}
  >
    {children}
  </motion.div>
);

/** Section shell with anchor id + consistent vertical rhythm + centered container. */
export const SectionShell = ({
  id,
  children,
  className = "",
}: {
  id?: string;
  children: ReactNode;
  className?: string;
}) => (
  <section id={id} className={`relative scroll-mt-16 py-10 md:py-24 ${className}`}>
    <div className="container mx-auto px-4 relative z-10">{children}</div>
  </section>
);

/** Small pill label above a heading (echoes the hero badge). */
export const Eyebrow = ({ children }: { children: ReactNode }) => (
  <span className="inline-flex items-center gap-2 text-sm font-bold tracking-wide text-primary uppercase">
    {children}
  </span>
);

/** Eyebrow + title (accent word in the primary colour) + subtitle. */
export const SectionHeading = ({
  eyebrow,
  title,
  accent,
  subtitle,
  align = "center",
}: {
  eyebrow?: string;
  title: string;
  accent?: string;
  subtitle?: string;
  align?: "center" | "left";
}) => (
  <Reveal className={`max-w-3xl mb-8 md:mb-12 ${align === "center" ? "mx-auto text-center" : ""}`}>
    {eyebrow && (
      <div className="mb-3">
        <Eyebrow>{eyebrow}</Eyebrow>
      </div>
    )}
    <h2 className="font-heading text-[26px] md:text-4xl lg:text-[44px] font-bold leading-[1.15]">
      <span className="text-foreground">{title}</span>
      {accent && (
        <>
          {" "}
          <span className="text-primary">{accent}</span>
        </>
      )}
    </h2>
    {subtitle && <p className="text-base md:text-lg text-muted-foreground mt-4 leading-relaxed">{subtitle}</p>}
  </Reveal>
);

/** Soft radial glow blob — decorative, behind content. */
export const GlowBlob = ({ className = "" }: { className?: string }) => (
  <div className={`absolute rounded-full blur-[130px] pointer-events-none -z-0 ${className}`} aria-hidden />
);
