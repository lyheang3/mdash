import type { AgentActionResult, AgentMode, AgentTurnResponse, Task } from '../src/types/domain';
import { type Body, type Store, latestInterruption, string } from './db';
import { addDaysYmd, todayPhnomPenh } from './time';
import { HttpError } from './vault-sync';

function action(store: Store, message: string, id: string, actions: AgentActionResult[]) {
  const today = todayPhnomPenh();
  const open = store.tasks().filter((t) => t.status !== 'done');
  const focus = id ? store.getTask(id) : open.find((t) => t.isFocus);
  function done(tool: string, t: Task, summary: string) {
    actions.push({ tool, summary, taskId: t.id });
    return summary;
  }
  const capture = /^(?:add(?: a)? task|capture|create task)\b[:\s-]+(.+)/i.exec(message);
  if (capture) {
    const t = store.createTask({ title: capture[1] });
    return done('createTask', t, 'Captured “' + t.title + '” in Inbox.');
  }
  const schedule = /^schedule\s+(?:(.+?)\s+)?(today|tomorrow|\d{4}-\d\d-\d\d)$/i.exec(message);
  if (schedule) {
    const name = schedule[1]?.toLowerCase();
    const matches =
      name && !/^(it|this|this task)$/.test(name)
        ? open.filter((t) => t.title.toLowerCase().includes(name))
        : focus
          ? [focus]
          : [];
    const target =
      matches.find((t) => t.title.toLowerCase() === name) ?? (matches.length === 1 ? matches[0] : null);
    if (!target) return 'Which task should I schedule? Give me its exact title.';
    const when = schedule[2].toLowerCase();
    const plannedDate = when === 'today' ? today : when === 'tomorrow' ? addDaysYmd(today, 1) : when;
    const t = store.scheduleTask(target.id, { plannedDate });
    return done('scheduleTask', t, 'Scheduled “' + t.title + '” for ' + plannedDate + '.');
  }
  if (/^(pick (?:1|one|a) task|what should i do|focus)\b/i.test(message)) {
    const next =
      focus ??
      open.find((t) => t.plannedDate && t.plannedDate <= today) ??
      open.find((t) => !t.plannedDate);
    if (!next) return 'Nothing queued for today. What should we capture?';
    const t = store.setFocusTask(next.id);
    return done('setFocusTask', t, 'Focus on “' + t.title + '”. ' + (t.resumeNote || t.nextStep));
  }
  if (/^resume[.!]?$/i.test(message)) {
    const next = id ? focus : (latestInterruption(open, today) ?? focus);
    if (!next) return 'Which task should we resume?';
    const t = store.resumeTask(next.id);
    return done('resumeTask', t, 'Resumed “' + t.title + '”. ' + (t.resumeNote || t.nextStep));
  }
  if (focus && /^(done|complete|mark done)[.!]?$/i.test(message))
    return done('completeTask', store.completeTask(focus.id), 'Completed “' + focus.title + '”.');
  const interrupt = /^interrupt\b[:\s-]*(.*)$/i.exec(message);
  if (focus && interrupt) {
    if (!interrupt[1]) return 'What is the first step when you return?';
    return done(
      'interruptTask',
      store.interruptTask(focus.id, interrupt[1]),
      'Paused. Resume with “' + interrupt[1] + '”.',
    );
  }
  return 'Try “capture review notes” or “pick 1 task”.';
}

function tutor(context: string, message: string) {
  const reasoning = /\b(because|since|therefore|so that|if .+ then|this means)\b/i.test(message);
  const practice = /\b(tested|tried|ran|output|result|observed)\b|=>|\{.*\}/i.test(message);
  // shortcut: keyword scores measure evidence of reasoning and practice, use a rubric for graded work
  const score =
    reasoning || practice ? { explanation: reasoning ? 4 : 1, practice: practice ? 4 : 1 } : null;
  if (score)
    return {
      score,
      reply: practice
        ? 'What change to the input would challenge your explanation?'
        : 'Try one small example. What result do you observe?',
    };
  if (/hint/i.test(message) && /user .*(predict|think|tried|because)/i.test(context)) {
    return {
      score,
      reply: 'Stay with the smallest case. Which assumption in your prediction can you check first?',
    };
  }
  const prompts = [
    [
      /FECO201|\bAI\b|search/i,
      'Predict which node breadth-first search visits next after A adds B and C to an empty queue.',
    ],
    [
      /FECO202|\bOS\b|process/i,
      'Predict what happens to a running process when it requests a disk read.',
    ],
    [/FESE207|\bSWE\b/i, 'Try writing one acceptance test for a login attempt with an empty password.'],
    [/FESE206|HCI/i, 'Predict where a first-time user would look for Undo after deleting a note.'],
    [/IELTS|interview/i, 'Try answering in two sentences. What did you learn from a recent mistake?'],
    [/linked list|FECO205|DSA/i, 'Predict the new head after deleting the only node in a linked list.'],
  ] as const;
  return {
    score,
    reply:
      prompts.find(([pattern]) => pattern.test(context + ' ' + message))?.[1] ??
      'Before a hint, try one small example. What do you predict will happen?',
  };
}

async function requestModel(url: string, headers: Record<string, string>, payload: unknown) {
  for (let attempt = 0; ; attempt++) {
    let response: Response | undefined;
    try {
      response = await fetch(url, {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(15000),
      });
    } catch (error) {
      if (attempt === 2) throw new HttpError(502, 'Model connection failed', { cause: error });
    }
    if (response?.ok) return response.json();
    if (response && (attempt === 2 || (response.status !== 429 && response.status < 500)))
      throw new HttpError(502, 'Model request failed (' + response.status + ')');
    await Bun.sleep(200 * 2 ** attempt);
  }
}

// shortcut: estimates use standard per-million text prices, refresh when provider pricing changes
const prices = {
  'gpt-4o-mini': [0.15, 0.6],
  'gpt-4o': [2.5, 10],
  'gemini-2.5-flash': [0.3, 2.5],
  'gemini-2.5-pro': [1.25, 10],
};
let reserved = 0;
async function paidTutor(store: Store, mode: AgentMode, prompt: string, complex: boolean) {
  const cost = store.getCostSummary();
  if (cost.activeProvider === 'local') return;
  const openai = cost.activeProvider === 'openai';
  const model = openai
    ? complex
      ? 'gpt-4o'
      : 'gpt-4o-mini'
    : complex
      ? 'gemini-2.5-pro'
      : 'gemini-2.5-flash';
  const [input, output] = prices[model];
  const limit = openai ? 120 : 1024;
  const maximum = ((Buffer.byteLength(prompt) + 128) * input + limit * output) / 1e6;
  if (cost.totalCostUsd + reserved + maximum > cost.budgetLimitUsd) return;
  reserved += maximum;
  try {
    const json = openai
      ? await requestModel(
          'https://api.openai.com/v1/chat/completions',
          { Authorization: 'Bearer ' + process.env.OPENAI_API_KEY },
          { model, messages: [{ role: 'user', content: prompt }], max_tokens: limit },
        )
      : await requestModel(
          'https://generativelanguage.googleapis.com/v1beta/models/' + model + ':generateContent',
          { 'x-goog-api-key': process.env.GEMINI_API_KEY! },
          {
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: {
              maxOutputTokens: limit,
              thinkingConfig: { thinkingBudget: complex ? 512 : 0 },
            },
          },
        );
    const inputTokens = openai ? json.usage?.prompt_tokens : json.usageMetadata?.promptTokenCount;
    const outputTokens = openai
      ? json.usage?.completion_tokens
      : json.usageMetadata?.totalTokenCount - inputTokens;
    const known =
      Number.isSafeInteger(inputTokens) && Number.isSafeInteger(outputTokens) && outputTokens >= 0;
    store.recordCost({
      mode,
      provider: cost.activeProvider,
      model,
      inputTokens: known ? inputTokens : 0,
      outputTokens: known ? outputTokens : 0,
      costUsd: known ? (inputTokens * input + outputTokens * output) / 1e6 : maximum,
    });
    const reply = openai
      ? json.choices?.[0]?.message?.content
      : json.candidates?.[0]?.content?.parts?.[0]?.text;
    return {
      provider: cost.activeProvider,
      model,
      reply: typeof reply === 'string' ? reply.trim() : '',
    };
  } finally {
    reserved -= maximum;
  }
}

export async function agentTurn(store: Store, b: Body): Promise<AgentTurnResponse> {
  const mode = b.mode;
  if (mode !== 'action' && mode !== 'socratic' && mode !== 'bug-triage')
    throw new HttpError(400, 'Invalid mode');
  const message = string(b.message, true, 12000);
  const context = string(b.courseCode) + ' ' + string(b.topic);
  const actions: AgentActionResult[] = [];
  let reply: string;
  let score: AgentTurnResponse['score'] = null;
  let suggestedPrompts: string[];
  let paid;
  if (mode === 'action') {
    reply = action(store, message, string(b.taskId), actions);
    suggestedPrompts = ['Pick 1 task', 'Schedule it today', 'Resume', 'Done'];
  } else if (mode === 'bug-triage') {
    reply =
      'What broke · ' +
      message.replace(/\s+/g, ' ').slice(0, 160) +
      '\nWho it affects · Confirm affected users and devices.\nEvidence · Capture expected vs actual behavior.\nNext check · Reproduce once with the smallest input.';
    suggestedPrompts = ['Check reproduction steps', 'Review evidence'];
  } else {
    if (b.history !== undefined && !Array.isArray(b.history))
      throw new HttpError(400, 'Invalid history');
    const history = (b.history ?? [])
      .slice(-6)
      .map((turn) => {
        if (!turn || !['assistant', 'user'].includes(turn.role))
          throw new HttpError(400, 'Invalid history');
        return turn.role + ' ' + string(turn.content, true, 12000);
      })
      .join('\n');
    const local = tutor(context + ' ' + history, message);
    score = local.score;
    const prompt =
      'Coach one step at a time in under 55 words. Ask exactly one question ending in ?. Ask for a prediction or attempt before giving hints. Never reveal the solution. Topic: ' +
      context +
      '\n' +
      history +
      '\nStudent: ' +
      message;
    paid = await paidTutor(
      store,
      mode,
      prompt,
      message.length > 600 || /trace.*code|code.*trace/i.test(message),
    );
    reply =
      paid && paid.reply.split(/\s+/).length < 55 && /^[^?]+\?$/.test(paid.reply)
        ? paid.reply
        : local.reply;
    suggestedPrompts = ['Let me predict', 'I tried an example', 'Give me a hint'];
  }
  const provider = paid?.provider ?? 'local';
  const model = paid?.model ?? 'local-smart';
  if (!paid) store.recordCost({ mode, provider, model, inputTokens: 0, outputTokens: 0, costUsd: 0 });
  return {
    mode,
    reply,
    actions,
    provider,
    model,
    score,
    suggestedPrompts,
    cost: store.getCostSummary(),
  };
}
