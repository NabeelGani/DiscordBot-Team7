//loads .env file so my code can see the antrophic key
import 'dotenv/config';
//imports the SDK
import Anthropic from '@anthropic-ai/sdk';

//creating a client that user will use to talk to claude. It finds API key in the environment
const anthropic = new Anthropic();

export async function formatNotes(notes) {
  const res = await anthropic.messages.create({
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
export async function sendResult(applicationId, token, text) {
  const base = `https://discord.com/api/v10/webhooks/${applicationId}/${token}`;
  const chunks = text.match(/[\s\S]{1,1900}/g) ?? ['(empty)'];
  const headers = { 'Content-Type': 'application/json' };

  const first = await fetch(`${base}/messages/@original`, {
    method: 'PATCH',
    headers,
    body: JSON.stringify({ content: chunks[0] }),
  });

  console.log('Discord edit status:', first.status);
  if (!first.ok) {
    console.error('Discord edit failed:', first.status, await first.text());
  }

  for (const chunk of chunks.slice(1)) {
    const more = await fetch(base, { method: 'POST', headers, body: JSON.stringify({ content: chunk }) });
    if (!more.ok) console.error('Discord follow-up failed:', more.status, await more.text());
  }
}