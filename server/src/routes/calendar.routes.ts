import { Router } from 'express';
import { asyncHandler } from '../core/asyncHandler';
import { buildIcs } from '../services/schedule.service';

// Public, unauthenticated iCal feed — the secret token in the URL is the auth.
// Subscribed by Google/Apple/Outlook Calendar via "subscribe from URL".
export const calendarRouter = Router();

calendarRouter.get(
  '/:file',
  asyncHandler(async (req, res) => {
    const token = req.params.file.replace(/\.ics$/i, '');
    const ics = await buildIcs(token);
    if (ics == null) {
      res.status(404).type('text/plain').send('Not found');
      return;
    }
    res.type('text/calendar; charset=utf-8');
    res.setHeader('Content-Disposition', 'inline; filename="kosmotvoriya.ics"');
    res.send(ics);
  }),
);
