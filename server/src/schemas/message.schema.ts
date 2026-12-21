import { z } from 'zod';

export const messageChannelEnum = z.enum(['EMAIL', 'TELEGRAM', 'SMS', 'CALL', 'NOTE']);

export const messageSendSchema = z.object({
  channel: messageChannelEnum.optional().default('EMAIL'),
  subject: z.string().trim().max(200).optional().or(z.literal('')),
  body: z.string().trim().min(1, 'Пустое сообщение').max(5000),
  toAddress: z.string().trim().max(200).optional().or(z.literal('')),
});

export type MessageSendInput = z.infer<typeof messageSendSchema>;
