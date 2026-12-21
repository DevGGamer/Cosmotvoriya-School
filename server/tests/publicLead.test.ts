import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { prisma, resetDb } from './helpers/db';
import { anonymous, call } from './helpers/http';

beforeAll(async () => {
  await resetDb();
});

afterAll(async () => {
  await prisma.$disconnect();
});

const lead = { name: 'Анна', phone: '+7 900 000-00-00', childName: 'Миша', childAge: 10 };

describe('public lead form — personal-data consent (152-ФЗ)', () => {
  it('rejects a lead without the consent checkbox and stores nothing', async () => {
    for (const body of [lead, { ...lead, consent: false }, { ...lead, consent: 'yes' }]) {
      const res = await call(await anonymous(), 'POST', '/api/public/leads', { body });
      expect(res.status).toBe(422);
    }
    expect(await prisma.lead.count()).toBe(0);
  });

  it('records when consent was given', async () => {
    const before = Date.now();
    const res = await call(await anonymous(), 'POST', '/api/public/leads', { body: { ...lead, consent: true } });
    expect(res.status).toBe(201);
    const saved = await prisma.lead.findFirstOrThrow();
    expect(saved.consentAt?.getTime()).toBeGreaterThanOrEqual(before - 1000);
  });
});
