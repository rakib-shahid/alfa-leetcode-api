import express from 'express';
import { scrapeSubmission } from '../Controllers/scrapeController';

const router = express.Router();

router.get('/scrapeSubmission/:id', scrapeSubmission);

export default router;