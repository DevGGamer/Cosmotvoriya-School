// Self-contained seed (run via `tsx prisma/seed.ts`). Idempotent: upserts by
// unique keys, safe to run on every boot. Does NOT import src/ so it works in
// the runtime image (which only ships dist/ + prisma/).
import { randomBytes } from 'node:crypto';
import path from 'node:path';
import { PrismaClient, type Role, type AchievementTrigger } from '@prisma/client';
import { Algorithm, hash as argonHash, verify as argonVerify } from '@node-rs/argon2';
import bcrypt from 'bcryptjs';
import dotenv from 'dotenv';

// Standalone script: load env explicitly (in Docker these are already injected).
dotenv.config({ path: path.resolve(__dirname, '../../.env') });
dotenv.config({ path: path.resolve(__dirname, '../.env') });

const prisma = new PrismaClient();

const ADMIN_LOGIN = process.env.ADMIN_LOGIN ?? 'admin';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD ?? 'admin12345';
// Same parsing as src/config/env.ts (boolFromString): only 'true' / '1' turn it on.
const SEED_DEMO = process.env.SEED_DEMO === undefined ? true : ['true', '1'].includes(process.env.SEED_DEMO);
const DEMO_PASSWORD = 'demo12345';

// Same settings as src/utils/password.ts (argon2id, OWASP baseline); kept here because the
// seed does not import src/.
const hash = (plain: string) =>
  argonHash(plain, { algorithm: Algorithm.Argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 });
/** Does the stored hash (argon2id, or bcrypt from before the switch) match this password? */
const matches = async (plain: string, stored: string) => {
  if (/^\$2[aby]\$/.test(stored)) return bcrypt.compare(plain, stored);
  try {
    return await argonVerify(stored, plain);
  } catch {
    return false;
  }
};

const ACHIEVEMENTS: Array<{
  code: string;
  name: string;
  description: string;
  icon: string;
  triggerType: AchievementTrigger;
  threshold: number;
  coinsReward: number;
  order: number;
  planetSkin?: string;
}> = [
  { code: 'first-lesson', name: 'Первый шаг', description: 'Завершён первый урок', icon: '👣', triggerType: 'LESSONS_COMPLETED', threshold: 1, coinsReward: 0, order: 1 },
  { code: 'lessons-10', name: 'Десятка', description: 'Пройдено 10 уроков', icon: '⚡', triggerType: 'LESSONS_COMPLETED', threshold: 10, coinsReward: 20, order: 2, planetSkin: 'star-blue' },
  { code: 'first-course', name: 'Покоритель курса', description: 'Завершён первый курс', icon: '🏆', triggerType: 'COURSES_COMPLETED', threshold: 1, coinsReward: 50, order: 3, planetSkin: 'crystal' },
  { code: 'hw-5', name: 'Прилежный', description: 'Сдано 5 домашних заданий', icon: '📚', triggerType: 'ASSIGNMENTS_SUBMITTED', threshold: 5, coinsReward: 10, order: 4 },
  { code: 'perfect-3', name: 'Отличник', description: '3 работы на 100 баллов', icon: '💯', triggerType: 'PERFECT_SCORES', threshold: 3, coinsReward: 30, order: 5, planetSkin: 'bg-galaxy' },
  { code: 'streak-7', name: 'Неделя в строю', description: '7 дней активности подряд', icon: '🔥', triggerType: 'STREAK_DAYS', threshold: 7, coinsReward: 25, order: 6, planetSkin: 'moon' },
  { code: 'first-project', name: 'Создатель', description: 'Загружен первый проект', icon: '🎨', triggerType: 'PROJECTS_UPLOADED', threshold: 1, coinsReward: 15, order: 7 },
];

const DEMO_USERS: Array<{ login: string; role: Role; name: string; surname: string }> = [
  { login: 'methodist', role: 'METHODOLOGIST', name: 'Мария', surname: 'Методист' },
  { login: 'manager', role: 'MANAGER', name: 'Максим', surname: 'Менеджер' },
  { login: 'teacher', role: 'TEACHER', name: 'Тимур', surname: 'Учитель' },
  { login: 'student', role: 'STUDENT', name: 'Стёпа', surname: 'Ученик' },
  { login: 'parent', role: 'PARENT', name: 'Полина', surname: 'Родитель' },
];

async function main() {
  // Achievements
  for (const a of ACHIEVEMENTS) {
    await prisma.achievement.upsert({
      where: { code: a.code },
      update: {
        name: a.name,
        description: a.description,
        icon: a.icon,
        triggerType: a.triggerType,
        threshold: a.threshold,
        coinsReward: a.coinsReward,
        order: a.order,
        planetSkin: a.planetSkin ?? null,
      },
      create: a,
    });
  }

  // Admin. The password from ADMIN_PASSWORD is set on creation and never overwritten later (the admin
  // may have changed it in the cabinet) — except when the stored one is still the public default
  // admin12345 (e.g. the very first boot ran without ADMIN_PASSWORD): then ADMIN_PASSWORD replaces it.
  const existingAdmin = await prisma.user.findUnique({ where: { login: ADMIN_LOGIN }, select: { passwordHash: true } });
  const stillDefault =
    !!existingAdmin && ADMIN_PASSWORD !== 'admin12345' && (await matches('admin12345', existingAdmin.passwordHash));
  await prisma.user.upsert({
    where: { login: ADMIN_LOGIN },
    update: {
      role: 'ADMIN',
      ...(stillDefault ? { passwordHash: await hash(ADMIN_PASSWORD), tokenVersion: { increment: 1 } } : {}),
    },
    create: {
      login: ADMIN_LOGIN,
      passwordHash: await hash(ADMIN_PASSWORD),
      name: 'Админ',
      surname: 'Космотвория',
      email: 'admin@pixelverse.local',
      role: 'ADMIN',
    },
  });

  // ── Landing CMS content (editable site blocks) ──
  // create-only (update: {}) so admin edits are never clobbered on reseed/restart.
  const LANDING: Array<{ key: string; order: number; content: unknown }> = [
    {
      key: 'brand',
      order: 0,
      content: { name: 'Космотвория', tagline: 'Онлайн-школа программирования для детей 8–17 лет' },
    },
    {
      key: 'hero',
      order: 1,
      content: {
        badge: 'Онлайн-школа программирования и дизайна для детей 8–17 лет',
        titleTop: 'Открой вселенную',
        titleAccent: 'программирования',
        subtitle:
          'Занятия с преподавателем онлайн, уроки-миссии и домашние задания в личном кабинете. Первую игру ребёнок соберёт уже на бесплатном уроке.',
      },
    },
  ];
  for (const s of LANDING) {
    await prisma.landingSection.upsert({
      where: { key: s.key },
      update: {},
      create: { key: s.key, content: s.content as object, order: s.order, visible: true },
    });
  }

  // Demo accounts left over in a production database (e.g. the server once ran with SEED_DEMO on):
  // their password demo12345 is public, so it is replaced by a random one and their sessions end.
  // Nothing is deleted — the admin decides what to do with these accounts.
  if (!SEED_DEMO && process.env.DEPLOY_ENV === 'production') {
    for (const u of DEMO_USERS) {
      const found = await prisma.user.findUnique({ where: { login: u.login }, select: { id: true, passwordHash: true } });
      if (found && (await matches(DEMO_PASSWORD, found.passwordHash))) {
        await prisma.user.update({
          where: { id: found.id },
          data: { passwordHash: await hash(randomBytes(24).toString('hex')), tokenVersion: { increment: 1 } },
        });
        console.warn(`⚠ demo account "${u.login}" had the public demo password — locked with a random one`);
      }
    }
  }

  if (SEED_DEMO) {
    for (const u of DEMO_USERS) {
      await prisma.user.upsert({
        where: { login: u.login },
        update: { role: u.role },
        create: {
          login: u.login,
          passwordHash: await hash(DEMO_PASSWORD),
          name: u.name,
          surname: u.surname,
          email: `${u.login}@pixelverse.local`,
          role: u.role,
        },
      });
    }

    const course = await prisma.course.upsert({
      where: { slug: 'python-game-dev' },
      update: {},
      create: {
        slug: 'python-game-dev',
        status: 'PUBLISHED',
        title: 'Python: первые игры',
        description: 'Учимся программировать, создавая собственные игры на Python и Pygame.',
        ageRange: '10–14 лет',
        difficulty: 'С нуля',
        durationText: '16 занятий по 60 мин',
        icon: '🐍',
        colorFrom: '#7c3aed',
        colorTo: '#4f46e5',
        isFeatured: true,
        skills: ['Python', 'Алгоритмы', 'Pygame'],
        price: 6900,
      },
    });

    const moduleCount = await prisma.module.count({ where: { courseId: course.id } });
    if (moduleCount === 0) {
      const module = await prisma.module.create({
        data: {
          courseId: course.id,
          title: 'Модуль 1. Введение в Python',
          order: 0,
          skills: ['Переменные', 'Циклы'],
        },
      });
      await prisma.lesson.createMany({
        data: [
          {
            moduleId: module.id,
            title: 'Урок 1. Знакомство с Python',
            order: 0,
            type: 'VIDEO',
            storyNote:
              'Корабль космотворцев садится на неизвестную планету. Бортовой компьютер молчит — оживить его можно только на языке Python.',
            teachingNote:
              'Устанавливаем Python, открываем редактор и пишем первую программу: компьютер здоровается с тобой командой print().',
          },
          {
            moduleId: module.id,
            title: 'Урок 2. Переменные и типы',
            order: 1,
            type: 'VIDEO',
            storyNote:
              'Компьютер ожил, но всё забыл. Чтобы он запомнил имя капитана и запас топлива, ему нужны «ячейки памяти».',
            teachingNote:
              'Узнаём, что такое переменные, и разбираемся с типами: числа, строки и True/False. Считаем топливо и выводим результат на экран.',
          },
        ],
      });
    }

    // Demo student: some looks already open (planet types, stars, backdrops), the rest stays
    // locked so the shop and achievements still have something to give.
    const demoStudent = await prisma.user.findUnique({ where: { login: 'student' }, select: { id: true } });
    if (demoStudent) {
      await prisma.userPlanetSkin.createMany({
        data: ['lava', 'cube', 'star-red', 'star-blue', 'bg-nebula', 'bg-galaxy'].map((skin) => ({
          userId: demoStudent.id,
          skin,
          source: 'GRANT' as const,
        })),
        skipDuplicates: true,
      });
    }
  }

  // ── Coin shop demo items (idempotent: only when empty) ──
  if ((await prisma.shopItem.count()) === 0) {
    await prisma.shopItem.createMany({
      data: [
        { name: 'Космический стикерпак', description: 'Набор наклеек Космотвории', icon: '🪐', cost: 50, order: 0 },
        { name: 'Аватар-рамка «Галактика»', description: 'Рамка профиля на месяц', icon: '🖼️', cost: 100, order: 1 },
        { name: 'Сертификат-бейдж', description: 'Именной бейдж за старания', icon: '🏅', cost: 150, order: 2 },
        { name: 'Доп. проектное ревью', description: 'Разбор твоего проекта с преподавателем', icon: '🚀', cost: 300, order: 3 },
        { name: 'Мерч Космотвории', description: 'Футболка/кружка (выдаёт менеджер)', icon: '👕', cost: 500, stock: 20, order: 4 },
      ],
    });
    console.log('🛍️  Shop items seeded');
  }

  // ── Planet looks for sale (idempotent per look) ──
  const PLANET_ITEMS = [
    { planetSkin: 'moon', name: 'Планета со спутником', description: 'Вид планеты для твоих проектов: рядом летает луна', cost: 120, order: 10 },
    { planetSkin: 'lava', name: 'Лавовая планета', description: 'Вид планеты: тёмные скалы и светящиеся трещины', cost: 150, order: 11 },
    { planetSkin: 'cube', name: 'Планета-куб', description: 'Вид планеты: настоящий кубический мир', cost: 200, order: 12 },
    { planetSkin: 'star-red', name: 'Красный гигант', description: 'Звезда в центре твоей системы: огромная и тёплая', cost: 150, order: 13 },
    { planetSkin: 'star-violet', name: 'Фиолетовая звезда', description: 'Звезда для твоей системы: редкая и загадочная', cost: 250, order: 14 },
    { planetSkin: 'star-white', name: 'Белый карлик', description: 'Звезда для твоей системы: маленькая и яркая', cost: 120, order: 15 },
    { planetSkin: 'bg-nebula', name: 'Фон «Туманность»', description: 'Фон твоей системы: розово-фиолетовые облака', cost: 180, order: 16 },
    { planetSkin: 'bg-aurora', name: 'Фон «Северное сияние»', description: 'Фон твоей системы: зелёные и голубые сполохи', cost: 220, order: 17 },
    { planetSkin: 'bg-deep', name: 'Фон «Глубокий космос»', description: 'Фон твоей системы: тысячи далёких звёзд', cost: 160, order: 18 },
  ];
  for (const it of PLANET_ITEMS) {
    if (!(await prisma.shopItem.findFirst({ where: { planetSkin: it.planetSkin }, select: { id: true } }))) {
      await prisma.shopItem.create({ data: { ...it, icon: '🪐' } });
    }
  }

  console.log('✅ Seed complete');
}

main()
  .then(() => prisma.$disconnect())
  .catch(async (err) => {
    console.error('❌ Seed failed:', err);
    await prisma.$disconnect();
    process.exit(1);
  });
