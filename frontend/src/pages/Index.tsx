import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import Header from '@/components/Header';
import HeroSection from '@/components/HeroSection';
import HowItWorksSection from '@/components/HowItWorksSection';
import ProgramsSection from '@/components/ProgramsSection';
import PricingSection from '@/components/PricingSection';
import { ReviewsSection, StudentProjectsSection } from '@/components/ShowcaseSection';
import FaqSection from '@/components/FaqSection';
import EnrollmentSection from '@/components/EnrollmentSection';
import Footer from '@/components/Footer';
import ParallaxSpace from '@/components/landing/ParallaxSpace';

/**
 * Landing: six screens' worth of content, each answering one parent question —
 * what is it, how does learning work, which courses, how much, FAQ, how to sign up.
 * No made-up numbers, reviews or projects: add those only when they are real.
 */
const Index = () => {
  const { hash } = useLocation();

  // Arriving from another page via /#section (header links on the course page).
  useEffect(() => {
    if (!hash) return;
    const t = window.setTimeout(() => document.querySelector(hash)?.scrollIntoView({ behavior: 'smooth' }), 50);
    return () => window.clearTimeout(t);
  }, [hash]);

  return (
    <div className="relative isolate min-h-screen overflow-x-hidden bg-background text-foreground">
      {/* One calm glow behind the first screen — not a page-wide gradient. */}
      <div className="absolute inset-x-0 top-0 h-[720px] -z-0 bg-[radial-gradient(ellipse_80%_60%_at_70%_0%,hsl(var(--primary)/0.18),transparent_70%)] pointer-events-none" />

      <ParallaxSpace />
      <Header />
      <main className="relative">
        <HeroSection />
        <HowItWorksSection />
        <ProgramsSection />
        <StudentProjectsSection />
        <PricingSection />
        <ReviewsSection />
        <FaqSection />
        <EnrollmentSection />
      </main>
      <Footer />
    </div>
  );
};

export default Index;
