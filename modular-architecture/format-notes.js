//loads .env file so my code can see the antrophic key
import 'dotenv/config';
//imports the SDK
import Anthropic from '@anthropic-ai/sdk';

let defaultClient;
function getClient() {
  defaultClient ??= new Anthropic();
  return defaultClient;
}

export async function formatNotes(notes, client = getClient()) {
  const res = await client.messages.create({
    model: 'claude-sonnet-5-5',
    max_tokens: 2000,
    system:
      'You turn messy notes into clean Discord-friendly Markdown: short headings, bullet points, bold key terms. Do not add information that is not in the notes.',
    messages: [{ role: 'user', content: notes }],
  });
  return res.content
    .filter((block) => block.type === 'text')
    .map((block) => block.text)
    .join('\n');
}

// Edit the "thinking..." message, then post any overflow (Discord caps messages at 2000 chars)
const sendJson = (url, method, content) =>
  fetch(url, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ content }),
  });

async function logIfFailed(res, label) {
  if (!res.ok) console.error(`${label} failed:`, res.status, await res.text());
}

// Discord caps at 2000 chars, so split into 1900-char pieces.
// The (?!...) part stops a cut from landing in the middle of an emoji.
function splitIntoChunks(text) {
  return text.match(/[\s\S]{1,1900}(?![\uDC00-\uDFFF])/g) ?? ['(empty)'];
}

// Edit the "thinking..." message, then post overflow
export async function sendResult(applicationId, token, text) {
  const base = `https://discord.com/api/v10/webhooks/${applicationId}/${token}`;
  const [first, ...rest] = splitIntoChunks(text);

  await logIfFailed(await sendJson(`${base}/messages/@original`, 'PATCH', first), 'Discord edit');

  for (const chunk of rest) {
    await logIfFailed(await sendJson(base, 'POST', chunk), 'Discord follow-up');
  }
}