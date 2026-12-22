import { Router } from 'express';
import { asyncHandler, badRequest } from '../http';
import { answerQuestion } from '../services/ask';

const router = Router();

/**
 * POST /api/matches/:id/ask { question } -> { answer }
 * Answers are computed from stored data first; the LLM only re-phrases. If the
 * data cannot answer the question, we refuse instead of inventing anything.
 */
router.post(
  '/:id/ask',
  asyncHandler(async (req, res) => {
    const question = String(req.body?.question ?? '').trim();
    if (!question) throw badRequest('question is required');
    if (question.length > 400) throw badRequest('question must be 400 characters or fewer');

    const result = await answerQuestion(req.params.id, question);
    res.json(result);
  }),
);

export default router;
