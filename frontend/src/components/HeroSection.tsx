import { useRef, type PointerEvent } from 'react';
import { motion, useMotionValue, useReducedMotion, useScroll, useSpring, useTransform, type MotionValue } from 'framer-motion';
import { Button } from '@/components/ui/button';
import { SITE } from '@/lib/site';
import { CTA_LABEL, scrollToEnrollment, scrollToSection } from '@/components/landing/cta';
import { ArrowDown, Check } from 'lucide-react';

const POINTS = ['Один на один с преподавателем или в своём темпе', 'Первый урок — бесплатно', 'Прогресс виден родителю'];

/**
 * Hero illustration: a tiny pixel "game level" and the code that drives it (player.jump),
 * i.e. what a child really makes in class. Deliberately not the logo again and not a mock
 * of the cabinet with made-up stats.
 *
 * Parallax: layers sit at different depths. The pointer (desktop) shifts near layers more
 * than far ones, like a camera; on scroll the screen sinks and the code window rises.
 */
type Depth = { scroll: MotionValue<number>; px: MotionValue<number>; py: MotionValue<number> };

const useLayer = ({ scroll, px, py }: Depth, scrollShift: number, pointerShift: number) => {
  const sy = useTransform(scroll, [0, 1], [0, scrollShift]);
  const pY = useTransform(py, [-0.5, 0.5], [-pointerShift, pointerShift]);
  return {
    x: useTransform(px, [-0.5, 0.5], [-pointerShift, pointerShift]),
    y: useTransform([sy, pY] as MotionValue<number>[], ([a, b]: number[]) => a + b),
  };
};

/** 8×9 robot sprite: b = body, e = eye, a = antenna. */
const ROBOT = ['...a....', '..bbbb..', '.bbbbbb.', '.bebbeb.', '.bbbbbb.', '..bbbb..', '.bbbbbb.', 'b.bbbb.b', '..b..b..'];
const ROBOT_FILL: Record<string, string> = {
  a: 'hsl(var(--secondary))',
  b: 'hsl(var(--primary))',
  e: 'hsl(var(--secondary))',
};

const FAR_STARS: Array<[number, number]> = [[6, 8], [18, 4], [30, 12], [44, 6], [57, 14], [12, 20], [50, 24], [26, 26], [62, 4]];
const COINS: Array<[number, number]> = [[38, 27], [43, 27], [48, 27], [26, 49]];

/** Layers are drawn 120% wide/tall so shifting them never reveals an edge. */
const LayerSvg = ({ children }: { children: React.ReactNode }) => (
  <svg viewBox="0 0 64 64" preserveAspectRatio="xMidYMid slice" shapeRendering="crispEdges" className="absolute -inset-[10%] w-[120%] h-[120%]">
    {children}
  </svg>
);

const HeroArt = ({ depth }: { depth: Depth }) => {
  const still = useReducedMotion() ?? false;
  const screen = useLayer(depth, 60, 6);
  const far = useLayer(depth, 0, 6);
  const mid = useLayer(depth, 0, 14);
  const near = useLayer(depth, 0, 22);
  const code = useLayer(depth, -90, 26);

  return (
    <div className="relative mx-auto w-full max-w-[440px] aspect-square" aria-hidden>
      {/* game screen */}
      <motion.div
        style={screen}
        className="absolute top-0 right-0 w-[90%] h-[80%] rounded-2xl border border-border bg-[hsl(248_45%_9%)] overflow-hidden shadow-[var(--shadow-card)]"
      >
        <motion.div style={far} className="absolute inset-0">
          <LayerSvg>
            {FAR_STARS.map(([x, y]) => (
              <rect key={`${x}-${y}`} x={x} y={y} width={1} height={1} fill="hsl(0 0% 100% / 0.6)" />
            ))}
            {/* distant pixel moon */}
            <rect x={30} y={15} width={6} height={6} fill="hsl(var(--primary) / 0.35)" />
            <rect x={31} y={16} width={2} height={2} fill="hsl(var(--primary) / 0.55)" />
          </LayerSvg>
        </motion.div>

        <motion.div style={mid} className="absolute inset-0">
          <LayerSvg>
            {/* ground */}
            <rect x={-10} y={52} width={84} height={14} fill="hsl(var(--muted))" />
            <rect x={-10} y={52} width={84} height={1} fill="hsl(var(--primary))" />
            {/* platforms */}
            <rect x={8} y={40} width={12} height={3} fill="hsl(var(--muted))" />
            <rect x={8} y={40} width={12} height={1} fill="hsl(var(--primary))" />
            <rect x={34} y={31} width={18} height={3} fill="hsl(var(--muted))" />
            <rect x={34} y={31} width={18} height={1} fill="hsl(var(--primary))" />
            {/* coins */}
            {COINS.map(([x, y]) => (
              <rect key={`${x}-${y}`} x={x} y={y} width={2} height={2} fill="hsl(var(--secondary))" />
            ))}
            {/* jump trajectory hint */}
            {[[22, 28], [25, 24], [28, 22], [31, 22], [34, 24]].map(([x, y]) => (
              <rect key={`${x}-${y}`} x={x} y={y} width={1} height={1} fill="hsl(var(--foreground) / 0.35)" />
            ))}
          </LayerSvg>
        </motion.div>

        <motion.div style={near} className="absolute inset-0">
          <LayerSvg>
            <motion.g
              animate={still ? undefined : { y: [0, -7, 0] }}
              transition={{ duration: 1.1, repeat: Infinity, repeatDelay: 0.9, ease: 'easeOut' }}
            >
              {ROBOT.flatMap((row, y) =>
                [...row].map((c, x) =>
                  c === '.' ? null : <rect key={`${x}-${y}`} x={10 + x} y={31 + y} width={1} height={1} fill={ROBOT_FILL[c]} />,
                ),
              )}
            </motion.g>
          </LayerSvg>
        </motion.div>

        {/* HUD */}
        <div className="absolute top-3 inset-x-4 flex justify-between font-pixel text-[10px] text-foreground/80">
          <span>LEVEL 1</span>
          <span className="text-secondary">◆ 04</span>
        </div>
      </motion.div>

      {/* code window */}
      <motion.div style={code} className="absolute bottom-0 left-0 w-[62%] min-w-[210px]">
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, delay: 0.35 }}
          className="rounded-xl border border-border bg-card/95 shadow-[var(--shadow-card)] backdrop-blur"
        >
          <div className="flex gap-1.5 px-3 py-2 border-b border-border/70">
            <span className="w-2.5 h-2.5 rounded-full bg-muted-foreground/40" />
            <span className="w-2.5 h-2.5 rounded-full bg-muted-foreground/40" />
            <span className="w-2.5 h-2.5 rounded-full bg-muted-foreground/40" />
          </div>
          <pre className="px-3.5 py-3 font-mono text-[13px] leading-relaxed text-foreground/90 overflow-hidden">
            <span className="text-primary">if</span> key == <span className="text-secondary">"space"</span>:{'\n'}
            {'    '}player.jump(<span className="text-secondary">10</span>){'\n'}
            <span className="text-primary">elif</span> key == <span className="text-secondary">"right"</span>:{'\n'}
            {'    '}player.run(<span className="text-secondary">1</span>)
          </pre>
        </motion.div>
      </motion.div>
    </div>
  );
};

const HeroSection = () => {
  // Hero copy lives here (the CMS editor for it was removed; stale DB values must not leak in).

  const ref = useRef<HTMLElement>(null);
  const still = useReducedMotion() ?? false;
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start start', 'end start'] });
  const zero = useMotionValue(0);
  const scroll = still ? zero : scrollYProgress;
  const px = useSpring(useMotionValue(0), { stiffness: 70, damping: 18 });
  const py = useSpring(useMotionValue(0), { stiffness: 70, damping: 18 });
  const textY = useTransform(scroll, [0, 1], [0, 70]);
  const textOpacity = useTransform(scroll, [0, 0.85], [1, 0.15]);

  const onPointerMove = (e: PointerEvent) => {
    if (still || e.pointerType !== 'mouse') return;
    px.set(e.clientX / window.innerWidth - 0.5);
    py.set(e.clientY / window.innerHeight - 0.5);
  };

  return (
    <section ref={ref} onPointerMove={onPointerMove} className="relative overflow-hidden pt-24 pb-12 md:pt-32 md:pb-20">
      <div className="container mx-auto px-4">
        <div className="grid lg:grid-cols-[1.1fr_0.9fr] gap-10 lg:gap-12 items-center">
          <motion.div style={{ y: textY, opacity: textOpacity }} className="min-w-0">
            <motion.p
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45 }}
              className="text-sm md:text-base font-bold text-primary mb-4"
            >
              Онлайн-школа программирования и дизайна для детей 8–17 лет
            </motion.p>

            <motion.h1
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45, delay: 0.08 }}
              className="font-heading text-[clamp(24px,6.4vw,52px)] lg:text-[clamp(32px,3.5vw,52px)] font-bold leading-[1.1] mb-5"
            >
              Добро пожаловать в <span className="text-primary">{SITE.brandAcc}</span>
            </motion.h1>

            <motion.p
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45, delay: 0.16 }}
              className="text-lg text-muted-foreground max-w-xl mb-6 leading-relaxed"
            >
              Каждый курс — планета, каждый урок — новая локация, а каждый проект ребёнка — его собственная планета.
            </motion.p>

            <motion.ul
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45, delay: 0.22 }}
              className="space-y-2 mb-8"
            >
              {POINTS.map((p) => (
                <li key={p} className="flex items-center gap-2.5 text-base text-foreground">
                  <Check className="w-5 h-5 text-primary shrink-0" />
                  {p}
                </li>
              ))}
            </motion.ul>

            <motion.div
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45, delay: 0.28 }}
              className="flex flex-col sm:flex-row gap-3"
            >
              <Button variant="cosmic" size="xl" onClick={scrollToEnrollment} className="w-full sm:w-auto whitespace-normal">
                {CTA_LABEL}
              </Button>
              <Button variant="ghost" size="lg" onClick={() => scrollToSection('#programs')} className="w-full sm:w-auto text-muted-foreground">
                Посмотреть курсы
                <ArrowDown className="w-4 h-4" />
              </Button>
            </motion.div>
          </motion.div>

          <motion.div
            initial={{ opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.6, delay: 0.15, ease: [0.22, 1, 0.36, 1] }}
            className="hidden sm:block min-w-0"
          >
            <HeroArt depth={{ scroll, px, py }} />
          </motion.div>
        </div>
      </div>
    </section>
  );
};

export default HeroSection;
